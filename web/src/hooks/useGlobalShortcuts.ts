import { useEffect } from 'react';

interface ShortcutHandlers {
  onSaveAndQr?: () => void;
  onPrintBill?: () => void;
  onNewSale?: () => void;
  onOpenQuickSale?: () => void;
  onOpenPurchases?: () => void;
  onOpenExpenses?: () => void;
  onOpenItems?: () => void;
  onOpenParties?: () => void;
  onOpenHelp?: () => void;
  onFocusSearch?: () => void;
  onEscape?: () => void;
}

function isTypingInField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Global keyboard shortcut hook:
 * - Alt+S: Save invoice / bill
 * - Alt+N: Start new sale invoice
 * - Alt+P: Open Purchases
 * - Alt+E: Open Expenses
 * - Alt+I: Open Items sheet
 * - Alt+C: Open Parties sheet
 * - F1: Open Help & Shortcuts
 * - F2: Print Bill
 * - /: Focus item search / barcode input
 * - Esc: Close modal / cancel edit
 *
 * Ignores single-key shortcuts (`/`) while typing in inputs, while always
 * honoring modifier combos (`Alt+*`), `F1`, `F2`, and `Esc`.
 */
export function useGlobalShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handlers.onEscape?.();
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 's') {
          e.preventDefault();
          handlers.onSaveAndQr?.();
          return;
        }
        if (key === 'n') {
          e.preventDefault();
          handlers.onNewSale?.();
          return;
        }
        if (key === 'q') {
          e.preventDefault();
          handlers.onOpenQuickSale?.();
          return;
        }
        if (key === 'i') {
          e.preventDefault();
          handlers.onOpenItems?.();
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          handlers.onOpenParties?.();
          return;
        }
        if (key === 'p') {
          e.preventDefault();
          handlers.onOpenPurchases?.();
          return;
        }
        if (key === 'e') {
          e.preventDefault();
          handlers.onOpenExpenses?.();
          return;
        }
      }

      if (e.key === 'F1') {
        e.preventDefault();
        handlers.onOpenHelp?.();
        return;
      }

      if (e.key === 'F2') {
        e.preventDefault();
        handlers.onPrintBill?.();
        return;
      }

      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!isTypingInField(e.target)) {
          e.preventDefault();
          handlers.onFocusSearch?.();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
