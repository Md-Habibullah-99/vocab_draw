/**
 * Confirm.jsx
 * ------------
 * Asks before anything that deletes or overwrites the learner's work.
 *
 *   const confirm = useConfirm();
 *   if (await confirm({ title: "Delete 3 words?", message: "…", confirmLabel: "Delete" })) …
 *
 * Resolves to false on Cancel, a tap outside, Escape, or Android back.
 */
import React, { createContext, useCallback, useContext, useState } from "react";
import { ConfirmSheet } from "./Sheet";

const ConfirmContext = createContext(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const confirm = useCallback(
    (options) => new Promise((resolve) => setRequest({ ...options, resolve })),
    [],
  );
  const answer = (value) => {
    request.resolve(value);
    setRequest(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <ConfirmSheet
        isOpen={!!request}
        onClose={() => answer(false)}
        onConfirm={() => answer(true)}
        title={request?.title}
        confirmLabel={request?.confirmLabel}
      >
        {request?.message}
      </ConfirmSheet>
    </ConfirmContext.Provider>
  );
}
