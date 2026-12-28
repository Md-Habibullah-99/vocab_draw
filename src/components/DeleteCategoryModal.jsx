/**
 * DeleteCategoryModal.jsx
 * ------------------------
 * Deleting a category means deciding what happens to its words: keep
 * them under "General", or delete them for good.
 *
 *  - pendingDelete: { category, wordCount } | null (null hides it)
 */
import React from "react";
import { FolderInput, Trash2 } from "lucide-react";
import Sheet from "./ui/Sheet";

const DEFAULT_CATEGORY = "General";

export default function DeleteCategoryModal({
  pendingDelete,
  onMergeIntoDefault,
  onDeleteWords,
  onCancel,
}) {
  const { category, wordCount = 0 } = pendingDelete || {};
  const words = `${wordCount} word${wordCount === 1 ? "" : "s"}`;

  return (
    <Sheet isOpen={!!pendingDelete} onClose={onCancel} title={`Delete “${category}”?`}>
      <p className="text-sm text-ink/75 mb-4">
        It has {words}. What should happen to {wordCount === 1 ? "it" : "them"}?
      </p>
      <div className="flex flex-col gap-2">
        {/* "General" can't be merged into itself, so there it's delete or nothing. */}
        {category !== DEFAULT_CATEGORY && (
          <button type="button" onClick={onMergeIntoDefault} className="btn btn-outline justify-start py-2.5">
            <FolderInput size={16} className="text-ink/60" />
            Keep the words in “{DEFAULT_CATEGORY}”
          </button>
        )}
        <button
          type="button"
          onClick={onDeleteWords}
          className="btn justify-start py-2.5 border border-accent/40 text-accent hover:bg-accent/10"
        >
          <Trash2 size={16} />
          Delete {words} permanently
        </button>
      </div>
    </Sheet>
  );
}
