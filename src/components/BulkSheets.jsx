/**
 * BulkSheets.jsx
 * ---------------
 * The small dialogs ManagePage opens: move words to a category, tag
 * them, or rename a category.
 */
import React, { useState } from "react";
import { Check, Folder, Minus } from "lucide-react";
import Sheet from "./ui/Sheet";

const FORM_ID = "category-name";
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Pick an existing category, or type a new one. */
export function MoveSheet({ count, categories, onMove, onClose }) {
  const [name, setName] = useState("");
  const create = (e) => {
    e.preventDefault();
    if (name.trim()) onMove(categories.find((c) => sameName(c, name)) || name.trim());
  };

  return (
    <Sheet isOpen onClose={onClose} title={`Move ${count} word${count === 1 ? "" : "s"} to`}>
      <form onSubmit={create} className="flex gap-2 mb-3">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category name"
          aria-label="New category name"
          className="field flex-1 min-w-0"
        />
        <button type="submit" disabled={!name.trim()} className="btn btn-primary">
          Create
        </button>
      </form>
      <ul className="panel divide-y divide-rule/70 overflow-hidden">
        {categories.map((category) => (
          <li key={category}>
            <button
              type="button"
              onClick={() => onMove(category)}
              className="w-full flex items-center gap-3 min-h-[48px] px-4 text-left text-[15px] text-ink hover:bg-ink/[0.04] active:bg-ink/[0.07]"
            >
              <Folder size={16} className="flex-shrink-0 text-ink/60" />
              <span className="min-w-0 truncate">{category}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** Tap a tag to put it on all the words, or take it off if they all have it. */
export function TagSheet({ cards, tags, onToggle, onClose }) {
  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={`Tag ${cards.length} word${cards.length === 1 ? "" : "s"}`}
      footer={
        <button type="button" onClick={onClose} className="btn btn-primary flex-1">
          Done
        </button>
      }
    >
      <ul className="panel divide-y divide-rule/70 overflow-hidden">
        {tags.map((tag) => {
          const having = cards.filter((c) => c.statuses?.includes(tag.id)).length;
          const all = having === cards.length;
          return (
            <li key={tag.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={all ? true : having ? "mixed" : false}
                onClick={() => onToggle(tag.id, !all)}
                className="w-full flex items-center gap-3 min-h-[48px] px-4 text-left text-[15px] text-ink hover:bg-ink/[0.04] active:bg-ink/[0.07]"
              >
                <CheckMark on={all} partial={having > 0} />
                <span className="flex-1 min-w-0 truncate">{tag.label}</span>
                {having > 0 && !all && (
                  <span className="text-xs text-ink/60">
                    {having} of {cards.length}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

/** Renaming to a name that's taken merges the two, so say so first. */
export function RenameSheet({ category, categories, onRename, onClose }) {
  const [name, setName] = useState(category);
  const trimmed = name.trim();
  const existing = categories.find((c) => c !== category && sameName(c, trimmed));

  return (
    <Sheet
      isOpen
      onClose={onClose}
      title="Rename category"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-outline flex-1">
            Cancel
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={!trimmed || trimmed === category}
            className="btn btn-primary flex-1"
          >
            {existing ? "Merge" : "Rename"}
          </button>
        </>
      }
    >
      <form
        id={FORM_ID}
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed && trimmed !== category) onRename(existing || trimmed);
        }}
      >
        <input
          autoFocus
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Category name"
          className="field"
        />
        {existing && (
          <p className="mt-2 text-sm text-brass">
            You already have “{existing}”. The words from both will be put together there.
          </p>
        )}
      </form>
    </Sheet>
  );
}

export function CheckMark({ on, partial = false }) {
  return (
    <span
      aria-hidden="true"
      className={`flex-shrink-0 flex items-center justify-center w-[22px] h-[22px] rounded-[7px] border-2 transition-colors ${
        on ? "bg-accent border-accent text-paper" : partial ? "border-accent text-accent" : "border-ink/35"
      }`}
    >
      {on ? <Check size={14} strokeWidth={3.5} /> : partial ? <Minus size={14} strokeWidth={3.5} /> : null}
    </span>
  );
}
