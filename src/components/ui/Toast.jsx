/**
 * Toast.jsx
 * ----------
 * Short confirmations with an optional action (usually Undo). One at a
 * time: a new toast replaces the old one. On phones they leave the top
 * right corner free, where Settings and the close buttons are.
 *
 *   const toast = useToast();
 * `yields: true` is for messages that mustn't push out an Undo.
 *
 *   toast({ message: "Word deleted", action: { label: "Undo", onClick } });
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { X } from "lucide-react";

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const show = useCallback((next) =>
      setToast((current) =>
        next.yields && current?.action ? current : { ...next, key: Date.now() + Math.random() },
      ), []);
  const dismiss = () => setToast(null);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(dismiss, toast.duration ?? (toast.action ? 5000 : 2500));
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        className="fixed top-0 inset-x-0 z-[70] flex justify-center pl-3 pr-[60px] md:px-4 pointer-events-none font-body"
      >
        {toast && (
          <div
            key={toast.key}
            className="toast-in pointer-events-auto mt-1 flex items-center gap-1 w-full max-w-sm min-h-[48px] pl-4 pr-1 py-1 rounded-card bg-ink text-paper shadow-pop"
          >
            <div className="flex-1 min-w-0 text-sm">
              <p className="truncate">{toast.message}</p>
              {toast.detail && <p className="text-xs text-paper/70">{toast.detail}</p>}
            </div>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  dismiss();
                  toast.action.onClick();
                }}
                className="flex-shrink-0 min-h-[40px] px-3 rounded-sm text-sm font-semibold underline underline-offset-4 decoration-paper/40 hover:bg-paper/10"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss"
              className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-full text-paper/70 hover:text-paper"
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
