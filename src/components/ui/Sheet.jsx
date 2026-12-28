/**
 * Sheet.jsx
 * ----------
 * The app's one dialog: a bottom sheet on phones, a centered dialog on
 * larger screens. Portaled to <body> because a transformed or scrolling
 * ancestor (like the deck drawer) would otherwise become the containing
 * block for `position: fixed`.
 *
 * Closes on backdrop tap, Escape, and Android back; keeps Tab inside
 * while open and returns focus to the opener afterwards.
 */
import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useDismiss } from "../../hooks/useDismiss";

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), textarea, select, a[href], [tabindex]:not([tabindex="-1"])';

export default function Sheet({ isOpen, ...props }) {
  return isOpen ? createPortal(<SheetBody {...props} />, document.body) : null;
}

function SheetBody({ onClose, title, children, footer }) {
  const panelRef = useRef(null);
  useDismiss(true, onClose);

  useEffect(() => {
    const opener = document.activeElement;
    const panel = panelRef.current;
    if (!panel.contains(document.activeElement)) panel.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  const trapFocus = (e) => {
    if (e.key !== "Tab") return;
    const items = [...panelRef.current.querySelectorAll(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 font-body">
      <div aria-hidden="true" onClick={onClose} className="fade-in absolute inset-0 bg-black/50" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={trapFocus}
        className="sheet-in relative flex flex-col w-full sm:max-w-md max-h-[90%] bg-paper border border-rule rounded-t-[22px] sm:rounded-card shadow-pop outline-none"
      >
        <div className="flex items-center justify-between gap-3 pl-5 pr-2.5 pt-3 pb-1">
          <h2 className="font-display font-semibold text-lg text-ink truncate">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-1 pb-4">{children}</div>
        <div className={`pb-safe ${footer ? "border-t border-rule" : ""}`}>
          {footer && <div className="flex items-center gap-2 px-5 py-3">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/** A yes/no question before something that can't be undone. */
export function ConfirmSheet({ isOpen, onClose, onConfirm, title, confirmLabel, children }) {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-outline flex-1">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="btn btn-primary flex-1">
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-ink/75">{children}</div>
    </Sheet>
  );
}
