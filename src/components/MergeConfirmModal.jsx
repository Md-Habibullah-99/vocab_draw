/**
 * MergeConfirmModal.jsx
 * ----------------------
 * "Merge A into B?", asked after a category is dropped onto another one
 * (see useCategoryMergeDrag). Used by the Sidebar and ManagePage.
 *
 *  - pendingMerge: { from, to } | null (null hides it)
 */
import React from "react";
import { ConfirmSheet } from "./ui/Sheet";

export default function MergeConfirmModal({ pendingMerge, onConfirm, onCancel }) {
  return (
    <ConfirmSheet
      isOpen={!!pendingMerge}
      onClose={onCancel}
      onConfirm={onConfirm}
      title="Merge categories?"
      confirmLabel="Merge"
    >
      Every word in <strong className="font-semibold text-ink">{pendingMerge?.from}</strong> will move to{" "}
      <strong className="font-semibold text-ink">{pendingMerge?.to}</strong>, and the{" "}
      {pendingMerge?.from} category will be removed.
    </ConfirmSheet>
  );
}
