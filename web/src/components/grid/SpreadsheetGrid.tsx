import {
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
  inputType?: 'text' | 'number' | 'select' | 'boolean';
  options?: { label: string; value: string }[];
  getEditValue?: (row: T) => string;
  parseEditValue?: (raw: string, row: T) => Partial<T> | null;
}

export interface SpreadsheetGridProps<T extends { _id: string }> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  onCommitCell: (row: T, columnId: string, patch: Partial<T>) => Promise<void> | void;
  onPasteTsv?: (rows: string[][]) => Promise<void> | void;
  rowClassName?: (row: T) => string;
  renderRowActions?: (row: T) => ReactNode;
  emptyMessage?: string;
}

export function SpreadsheetGrid<T extends { _id: string }>({
  data,
  columns,
  onCommitCell,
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
  }, [rows.length, activeCell.row, activeCell.col]);

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      if (inputRef.current instanceof HTMLInputElement) {
        inputRef.current.select();
      }
    }
  }, [editingCell]);

  const startEditing = (rowIndex: number, colIndex: number) => {
    const rowModel = rows[rowIndex];
    const col = leafColumns[colIndex];
    if (!rowModel || !col) return;
    const meta = col.columnDef.meta as SpreadsheetColumnMeta<T> | undefined;
    if (!meta?.editable) return;

    const initial = meta.getEditValue
      ? meta.getEditValue(rowModel.original)
      : String(rowModel.getValue(col.id) ?? '');

    if (meta.inputType === 'boolean') {
      const nextBool = initial !== 'true';
      const patch = meta.parseEditValue?.(String(nextBool), rowModel.original);
      if (patch) void onCommitCell(rowModel.original, col.id, patch);
      return;
    }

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

    const maxRow = rows.length - 1;
    const maxCol = leafColumns.length - 1;

    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault();
        setActiveCell((p) => ({ row: Math.max(0, p.row - 1), col: p.col }));
        break;
      case 'ArrowDown':
        e.preventDefault();
        setActiveCell((p) => ({ row: Math.min(maxRow, p.row + 1), col: p.col }));
        break;
      case 'ArrowLeft':
        e.preventDefault();
        setActiveCell((p) => ({ row: p.row, col: Math.max(0, p.col - 1) }));
        break;
      case 'ArrowRight':
        e.preventDefault();
        setActiveCell((p) => ({ row: p.row, col: Math.min(maxCol, p.col + 1) }));
        break;
      case 'Tab':
        e.preventDefault();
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

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleGridKeyDown}
      onPaste={handlePaste}
      className="relative max-h-[68vh] overflow-auto rounded-xl border border-red-200 bg-white shadow-sm outline-none focus:border-red-500"
    >
      <table className="w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-red-600 text-white shadow-sm">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              <th className="w-10 border border-red-500 bg-red-700 px-2 py-2.5 text-center font-mono text-[11px] font-bold">
                #
              </th>
              {hg.headers.map((header) => {
                const meta = header.column.columnDef.meta as
                  | SpreadsheetColumnMeta<T>
                  | undefined;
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
                    {flexRender(header.column.columnDef.header, header.getContext())}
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

                  return (
                    <td
                      key={cell.id}
                      onClick={() => {
                        setActiveCell({ row: rIdx, col: cIdx });
                        if (editingCell && (editingCell.row !== rIdx || editingCell.col !== cIdx)) {
                          void commitEditing();
                        }
                      }}
                      onDoubleClick={() => startEditing(rIdx, cIdx)}
                      className={`relative border border-neutral-200 px-2.5 py-1.5 whitespace-nowrap cursor-cell tabular-nums ${
                        meta?.align === 'right'
                          ? 'text-right'
                          : meta?.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      } ${
                        isActive
                          ? 'ring-2 ring-inset ring-red-600 bg-red-50/70'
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
  );
}
