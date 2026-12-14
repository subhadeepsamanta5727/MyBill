import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';

export interface SpreadsheetColumnMeta<T> {
  align?: 'left' | 'right' | 'center';
  editable?: boolean;
  allowBulkEdit?: boolean;
  inputType?: 'text' | 'number' | 'select' | 'boolean';
  options?: { label: string; value: string }[];
  getEditValue?: (row: T) => string;
  parseEditValue?: (raw: string, row: T) => Partial<T> | null;
}

export interface SpreadsheetGridProps<T extends { _id: string }> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  onCommitCell: (row: T, columnId: string, patch: Partial<T>) => Promise<void> | void;
  onCommitBatch?: (
    updates: Array<{ row: T; columnId: string; patch: Partial<T> }>
  ) => Promise<void> | void;
  onPasteTsv?: (rows: string[][]) => Promise<void> | void;
  rowClassName?: (row: T) => string;
  renderRowActions?: (row: T) => ReactNode;
  emptyMessage?: string;
}

interface ColumnSelection {
  col: number;
  startRow: number;
  endRow: number;
}

interface FillDragState {
  col: number;
  sourceRow: number;
  targetRow: number;
  sourceValue: string;
}

export function SpreadsheetGrid<T extends { _id: string }>({
  data,
  columns,
  onCommitCell,
  onCommitBatch,
  onPasteTsv,
  rowClassName,
  renderRowActions,
  emptyMessage = 'No rows found.',
}: SpreadsheetGridProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | HTMLSelectElement | null>(null);

  const [activeCell, setActiveCell] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const [editingCell, setEditingCell] = useState<{ row: number; col: number } | null>(null);
  const [draftValue, setDraftValue] = useState<string>('');
  const [savingCell, setSavingCell] = useState(false);
  const [selectedRange, setSelectedRange] = useState<ColumnSelection | null>(null);
  const [bulkDraft, setBulkDraft] = useState<string>('');
  const [fillDrag, setFillDrag] = useState<FillDragState | null>(null);
  const fillDragRef = useRef<FillDragState | null>(null);
  fillDragRef.current = fillDrag;

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const leafColumns = useMemo(() => table.getAllLeafColumns(), [table]);
  const rows = table.getRowModel().rows;

  useEffect(() => {
    if (rows.length > 0 && activeCell.row >= rows.length) {
      setActiveCell({ row: rows.length - 1, col: activeCell.col });
    }
    setSelectedRange(null);
  }, [rows.length, activeCell.col, activeCell.row]);

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      if (inputRef.current instanceof HTMLInputElement) {
        inputRef.current.select();
      }
    }
  }, [editingCell]);

  const getCellEditString = useCallback(
    (rowIndex: number, colIndex: number): string => {
      const rowModel = rows[rowIndex];
      const col = leafColumns[colIndex];
      if (!rowModel || !col) return '';
      const meta = col.columnDef.meta as SpreadsheetColumnMeta<T> | undefined;
      return meta?.getEditValue
        ? meta.getEditValue(rowModel.original)
        : String(rowModel.getValue(col.id) ?? '');
    },
    [rows, leafColumns]
  );

  const commitBatchUpdates = useCallback(
    async (
      colIndex: number,
      startRow: number,
      endRow: number,
      rawValue: string,
      skipRow?: number
    ) => {
      const col = leafColumns[colIndex];
      const meta = col?.columnDef.meta as SpreadsheetColumnMeta<T> | undefined;
      if (!col || !meta?.editable || !meta.parseEditValue) return;

      const lo = Math.max(0, Math.min(startRow, endRow));
      const hi = Math.min(rows.length - 1, Math.max(startRow, endRow));
      const updates: Array<{ row: T; columnId: string; patch: Partial<T> }> = [];

      for (let r = lo; r <= hi; r += 1) {
        if (skipRow !== undefined && r === skipRow) continue;
        const rowModel = rows[r];
        if (!rowModel) continue;
        const patch = meta.parseEditValue(rawValue, rowModel.original);
        if (patch) {
          updates.push({ row: rowModel.original, columnId: col.id, patch });
        }
      }

      if (updates.length === 0) return;

      setSavingCell(true);
      try {
        if (onCommitBatch) {
          await onCommitBatch(updates);
        } else {
          for (const u of updates) {
            await onCommitCell(u.row, u.columnId, u.patch);
          }
        }
      } finally {
        setSavingCell(false);
      }
    },
    [leafColumns, rows, onCommitBatch, onCommitCell]
  );

  useEffect(() => {
    if (!fillDrag) return;
    const handleMouseUp = () => {
      const drag = fillDragRef.current;
      setFillDrag(null);
      if (!drag || drag.targetRow === drag.sourceRow) return;
      void commitBatchUpdates(
        drag.col,
        drag.sourceRow,
        drag.targetRow,
        drag.sourceValue,
        drag.sourceRow
      );
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, [fillDrag !== null, commitBatchUpdates]);

  const startEditing = (rowIndex: number, colIndex: number) => {
    const rowModel = rows[rowIndex];
    const col = leafColumns[colIndex];
    if (!rowModel || !col) return;
    const meta = col.columnDef.meta as SpreadsheetColumnMeta<T> | undefined;
    if (!meta?.editable) return;

    const initial = getCellEditString(rowIndex, colIndex);

    if (meta.inputType === 'boolean') {
      const nextBool = initial !== 'true';
      const patch = meta.parseEditValue?.(String(nextBool), rowModel.original);
      if (patch) void onCommitCell(rowModel.original, col.id, patch);
      return;
    }

    setSelectedRange(null);
    setDraftValue(initial);
    setEditingCell({ row: rowIndex, col: colIndex });
  };

  const commitEditing = async (moveAfter?: 'down' | 'right') => {
    if (!editingCell || savingCell) return;
    const rowModel = rows[editingCell.row];
    const col = leafColumns[editingCell.col];
    if (!rowModel || !col) {
      setEditingCell(null);
      return;
    }
    const meta = col.columnDef.meta as SpreadsheetColumnMeta<T> | undefined;
    const patch = meta?.parseEditValue?.(draftValue, rowModel.original);

    setEditingCell(null);
    if (patch) {
      setSavingCell(true);
      try {
        await onCommitCell(rowModel.original, col.id, patch);
      } finally {
        setSavingCell(false);
      }
    }

    if (moveAfter === 'down') {
      setActiveCell((prev) => ({
        row: Math.min(rows.length - 1, prev.row + 1),
        col: prev.col,
      }));
    } else if (moveAfter === 'right') {
      setActiveCell((prev) => ({
        row: prev.row,
        col: Math.min(leafColumns.length - 1, prev.col + 1),
      }));
    }
    containerRef.current?.focus();
  };

  const cancelEditing = () => {
    setEditingCell(null);
    containerRef.current?.focus();
  };

  const handleGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editingCell) return;
    if (rows.length === 0) return;

    if (e.key === 'Escape' && selectedRange) {
      e.preventDefault();
      setSelectedRange(null);
      return;
    }

    const maxRow = rows.length - 1;
    const maxCol = leafColumns.length - 1;

    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault();
        setSelectedRange(null);
        setActiveCell((p) => ({ row: Math.max(0, p.row - 1), col: p.col }));
        break;
      case 'ArrowDown':
        e.preventDefault();
        setSelectedRange(null);
        setActiveCell((p) => ({ row: Math.min(maxRow, p.row + 1), col: p.col }));
        break;
      case 'ArrowLeft':
        e.preventDefault();
        setSelectedRange(null);
        setActiveCell((p) => ({ row: p.row, col: Math.max(0, p.col - 1) }));
        break;
      case 'ArrowRight':
        e.preventDefault();
        setSelectedRange(null);
        setActiveCell((p) => ({ row: p.row, col: Math.min(maxCol, p.col + 1) }));
        break;
      case 'Tab':
        e.preventDefault();
        setSelectedRange(null);
        setActiveCell((p) => {
          if (e.shiftKey) {
            if (p.col > 0) return { row: p.row, col: p.col - 1 };
            if (p.row > 0) return { row: p.row - 1, col: maxCol };
            return p;
          }
          if (p.col < maxCol) return { row: p.row, col: p.col + 1 };
          if (p.row < maxRow) return { row: p.row + 1, col: 0 };
          return p;
        });
        break;
      case 'Enter':
        e.preventDefault();
        startEditing(activeCell.row, activeCell.col);
        break;
      default:
        break;
    }
  };

  const handlePaste = async (e: ClipboardEvent<HTMLDivElement>) => {
    if (editingCell || !onPasteTsv) return;
    const raw = e.clipboardData.getData('text/plain');
    if (!raw || (!raw.includes('\t') && !raw.includes('\n'))) return;
    e.preventDefault();
    const parsedRows = raw
      .split(/\r?\n/)
      .map((line) => line.split('\t').map((cell) => cell.trim()))
      .filter((cells) => cells.some((c) => c.length > 0));
    if (parsedRows.length > 0) {
      await onPasteTsv(parsedRows);
    }
  };

  const selectedCol = selectedRange ? leafColumns[selectedRange.col] : null;
  const selectedMeta = selectedCol?.columnDef.meta as
    | SpreadsheetColumnMeta<T>
    | undefined;
  const selectedCount = selectedRange
    ? Math.abs(selectedRange.endRow - selectedRange.startRow) + 1
    : 0;

  return (
    <div className="space-y-2">
      {fillDrag && fillDrag.targetRow !== fillDrag.sourceRow && (
        <div className="pointer-events-none fixed bottom-5 right-6 z-50 rounded-xl border border-red-300 bg-red-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          Fill <span className="font-mono font-bold">"{fillDrag.sourceValue}"</span> across{' '}
          {Math.abs(fillDrag.targetRow - fillDrag.sourceRow) + 1} rows — release mouse to apply
        </div>
      )}

      {selectedRange && selectedCol && selectedMeta?.allowBulkEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50/90 px-3.5 py-2.5 text-xs shadow-sm">
          <div className="flex items-center gap-2 font-semibold text-red-900">
            <span className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
              {selectedCount} row{selectedCount === 1 ? '' : 's'} selected
            </span>
            <span>
              Column:{' '}
              <strong>
                {typeof selectedCol.columnDef.header === 'string'
                  ? selectedCol.columnDef.header
                  : selectedCol.id}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedMeta.inputType === 'select' ? (
              <select
                value={bulkDraft}
                onChange={(e) => setBulkDraft(e.target.value)}
                aria-label="Bulk update value"
                className="rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-red-600"
              >
                {selectedMeta.options?.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={selectedMeta.inputType === 'number' ? 'number' : 'text'}
                step={selectedMeta.inputType === 'number' ? 'any' : undefined}
                value={bulkDraft}
                onChange={(e) => setBulkDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitBatchUpdates(
                      selectedRange.col,
                      selectedRange.startRow,
                      selectedRange.endRow,
                      bulkDraft
                    ).then(() => setSelectedRange(null));
                  }
                }}
                placeholder="Enter value..."
                aria-label="Bulk update value"
                className="w-28 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-right text-xs font-bold outline-none focus:border-red-600"
              />
            )}

            <button
              type="button"
              disabled={savingCell}
              onClick={() => {
                void commitBatchUpdates(
                  selectedRange.col,
                  selectedRange.startRow,
                  selectedRange.endRow,
                  bulkDraft
                ).then(() => setSelectedRange(null));
              }}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
            >
              {savingCell ? 'Updating...' : `Apply to All (${selectedCount})`}
            </button>
            <button
              type="button"
              onClick={() => setSelectedRange(null)}
              className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-red-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
        onPaste={handlePaste}
        className={`relative max-h-[68vh] overflow-auto rounded-xl border border-red-200 bg-white shadow-sm outline-none focus:border-red-500 ${
          fillDrag ? 'select-none cursor-crosshair' : ''
        }`}
      >
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-red-600 text-white shadow-sm">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                <th className="w-10 border border-red-500 bg-red-700 px-2 py-2.5 text-center font-mono text-[11px] font-bold">
                  #
                </th>
                {hg.headers.map((header, hIdx) => {
                  const meta = header.column.columnDef.meta as
                    | SpreadsheetColumnMeta<T>
                    | undefined;
                  const canBulk = Boolean(meta?.editable && meta?.allowBulkEdit && rows.length > 0);
                  const isColSelected =
                    selectedRange?.col === hIdx &&
                    selectedRange.startRow === 0 &&
                    selectedRange.endRow === rows.length - 1;

                  return (
                    <th
                      key={header.id}
                      className={`border border-red-500 px-2.5 py-2.5 font-semibold tracking-tight whitespace-nowrap ${
                        meta?.align === 'right'
                          ? 'text-right'
                          : meta?.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      }`}
                    >
                      <div
                        className={`inline-flex items-center gap-1.5 ${
                          meta?.align === 'right'
                            ? 'justify-end'
                            : meta?.align === 'center'
                              ? 'justify-center'
                              : 'justify-start'
                        }`}
                      >
                        <span>
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </span>
                        {canBulk && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isColSelected) {
                                setSelectedRange(null);
                                return;
                              }
                              const firstVal = getCellEditString(0, hIdx);
                              setBulkDraft(firstVal);
                              setActiveCell({ row: 0, col: hIdx });
                              setSelectedRange({
                                col: hIdx,
                                startRow: 0,
                                endRow: rows.length - 1,
                              });
                            }}
                            title="Select all visible rows in this column to update once"
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                              isColSelected
                                ? 'bg-white text-red-700'
                                : 'bg-red-500/80 text-white hover:bg-white hover:text-red-700'
                            }`}
                          >
                            All
                          </button>
                        )}
                      </div>
                    </th>
                  );
                })}
                {renderRowActions && (
                  <th className="border border-red-500 px-2.5 py-2.5 text-center font-semibold">
                    Actions
                  </th>
                )}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={leafColumns.length + (renderRowActions ? 2 : 1)}
                  className="py-12 text-center text-sm text-neutral-500"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row, rIdx) => (
                <tr
                  key={row.id}
                  onMouseEnter={() => {
                    if (fillDragRef.current && fillDragRef.current.targetRow !== rIdx) {
                      setFillDrag((prev) =>
                        prev && prev.targetRow !== rIdx ? { ...prev, targetRow: rIdx } : prev
                      );
                    }
                  }}
                  className={`transition-colors hover:bg-red-50/40 ${
                    rowClassName ? rowClassName(row.original) : ''
                  }`}
                >
                  <td className="border border-neutral-200 bg-red-50/50 px-2 py-1.5 text-center font-mono text-[11px] font-semibold text-red-700 tabular-nums">
                    {rIdx + 1}
                  </td>
                  {row.getVisibleCells().map((cell, cIdx) => {
                    const meta = cell.column.columnDef.meta as
                      | SpreadsheetColumnMeta<T>
                      | undefined;
                    const isActive = activeCell.row === rIdx && activeCell.col === cIdx;
                    const isEditing =
                      editingCell?.row === rIdx && editingCell?.col === cIdx;

                    const inRange = Boolean(
                      selectedRange &&
                        selectedRange.col === cIdx &&
                        rIdx >= Math.min(selectedRange.startRow, selectedRange.endRow) &&
                        rIdx <= Math.max(selectedRange.startRow, selectedRange.endRow)
                    );

                    const inDragFill = Boolean(
                      fillDrag &&
                        fillDrag.col === cIdx &&
                        rIdx >= Math.min(fillDrag.sourceRow, fillDrag.targetRow) &&
                        rIdx <= Math.max(fillDrag.sourceRow, fillDrag.targetRow)
                    );

                    const showHandle = Boolean(
                      isActive && !isEditing && meta?.editable && meta?.allowBulkEdit
                    );

                    return (
                      <td
                        key={cell.id}
                        onClick={(e) => {
                          if (editingCell && (editingCell.row !== rIdx || editingCell.col !== cIdx)) {
                            void commitEditing();
                          }
                          if (e.shiftKey && meta?.editable && meta?.allowBulkEdit) {
                            const start = activeCell.col === cIdx ? activeCell.row : rIdx;
                            const end = rIdx;
                            setBulkDraft(getCellEditString(start, cIdx));
                            setSelectedRange({
                              col: cIdx,
                              startRow: Math.min(start, end),
                              endRow: Math.max(start, end),
                            });
                            return;
                          }
                          setSelectedRange(null);
                          setActiveCell({ row: rIdx, col: cIdx });
                        }}
                        onDoubleClick={() => startEditing(rIdx, cIdx)}
                        className={`relative border border-neutral-200 px-2.5 py-1.5 whitespace-nowrap cursor-cell tabular-nums ${
                          meta?.align === 'right'
                            ? 'text-right'
                            : meta?.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        } ${
                          inDragFill
                            ? 'bg-red-100/80 ring-1 ring-inset ring-red-600'
                            : isActive
                              ? 'ring-2 ring-inset ring-red-600 bg-red-50/70'
                              : inRange
                                ? 'bg-red-50/90 ring-1 ring-inset ring-red-400'
                                : ''
                        }`}
                      >
                        {isEditing ? (
                          meta?.inputType === 'select' ? (
                            <select
                              ref={(el) => {
                                inputRef.current = el;
                              }}
                              value={draftValue}
                              onChange={(e) => setDraftValue(e.target.value)}
                              onBlur={() => void commitEditing()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void commitEditing('down');
                                } else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  void commitEditing('right');
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEditing();
                                }
                              }}
                              className="w-full min-w-[90px] rounded border border-red-500 bg-white px-1.5 py-0.5 text-xs outline-none"
                            >
                              {meta.options?.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              ref={(el) => {
                                inputRef.current = el;
                              }}
                              type={meta?.inputType === 'number' ? 'number' : 'text'}
                              step={meta?.inputType === 'number' ? 'any' : undefined}
                              value={draftValue}
                              onChange={(e) => setDraftValue(e.target.value)}
                              onBlur={() => void commitEditing()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void commitEditing('down');
                                } else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  void commitEditing('right');
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEditing();
                                }
                              }}
                              className={`w-full min-w-[80px] rounded border border-red-500 bg-white px-1.5 py-0.5 text-xs outline-none ${
                                meta?.align === 'right' ? 'text-right' : 'text-left'
                              }`}
                            />
                          )
                        ) : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}

                        {showHandle && (
                          <div
                            title="Drag corner down to fill column (double-click to fill to bottom)"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const val = getCellEditString(rIdx, cIdx);
                              setSelectedRange(null);
                              setFillDrag({
                                col: cIdx,
                                sourceRow: rIdx,
                                targetRow: rIdx,
                                sourceValue: val,
                              });
                            }}
                            onDoubleClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const val = getCellEditString(rIdx, cIdx);
                              void commitBatchUpdates(
                                cIdx,
                                rIdx,
                                rows.length - 1,
                                val,
                                rIdx
                              );
                            }}
                            className="absolute -bottom-1 -right-1 z-20 h-2.5 w-2.5 cursor-crosshair rounded-[1px] border border-white bg-red-600 shadow-sm hover:scale-125"
                          />
                        )}
                      </td>
                    );
                  })}
                  {renderRowActions && (
                    <td className="border border-neutral-200 px-2 py-1 text-center whitespace-nowrap">
                      {renderRowActions(row.original)}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
