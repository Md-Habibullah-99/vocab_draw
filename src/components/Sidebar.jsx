/**
 * Sidebar.jsx
 * ------------
 * The "card-catalog drawer" navigation. Top level = categories (with
 * "All Words" pinned first), each expandable to show its tag sub-views:
 * Unread, Difficult, Easy, Favorite, Done, plus any custom tags — each
 * with a live count. The category's name itself opens all of its words.
 *
 * "Unread" is a DERIVED sub-view (see UNREAD_TAG_ID in categoryTree.js):
 * it's every card that doesn't have "done" yet, computed on the fly.
 * It's listed first, but has no rename/delete controls and
 * never appears as a button on the flashcard — there's nothing to
 * toggle, so it can never drift out of sync with the real tags.
 *
 * Renaming and deleting categories is on the Manage page. Here one can
 * only be dragged onto another to merge them.
 *
 * Tag management: each expanded category's tag list ends with an
 * "+ New tag" control; custom tags additionally show rename/delete
 * controls. Built-in tags (Difficult/Easy/Favorite/Done) can be
 * renamed but not deleted, since the marking engine relies on their ids.
 *
 * Props:
 *  - categories: string[] — from getCategoryList()
 *  - activeCategory, activeTag: the current selection
 *  - onSelect: (category, tagId) => void
 *  - getCounts: (category) => { all, unread, [tagId]: count, ... }
 *  - tags: the full active REAL tag list, each { id, label, builtIn } (unread is not in here)
 *  - onMergeCategory: (fromCategory, toCategory) => void
 *  - onAddTag: (label) => void
 *  - onRenameTag: (tagId, newLabel) => void
 *  - onDeleteTag: (tagId) => void
 */

import React, { useState, useEffect } from "react";
import { ChevronRight, Plus, Pencil, Trash2, Check, X } from "lucide-react";
import { tagLabel, ALL_WORDS_CATEGORY, UNREAD_TAG_ID } from "../utils/categoryTree";
import { useCategoryMergeDrag } from "../hooks/useCategoryMergeDrag";
import { useDismiss } from "../hooks/useDismiss";
import { ConfirmSheet } from "./ui/Sheet";
import MergeConfirmModal from "./MergeConfirmModal";

export default function Sidebar({
  categories,
  activeCategory,
  activeTag,
  onSelect,
  getCounts,
  tags,
  onMergeCategory,
  onAddTag,
  onRenameTag,
  onDeleteTag,
  isMobileOpen,
  onRequestClose,
}) {
  // Accordion: only ONE category is expanded at a time. Opening another
  // one closes the previous (both animate, see the grid wrapper below).
  // Starts on the deck being studied, so a restored position shows its tags.
  const [expandedCategory, setExpandedCategory] = useState(() => activeCategory || ALL_WORDS_CATEGORY);
  const [addingTagFor, setAddingTagFor] = useState(null); // category currently adding a new tag (any category triggers global add)
  const [newTagLabel, setNewTagLabel] = useState("");
  const [renamingTagId, setRenamingTagId] = useState(null);
  const [renameTagValue, setRenameTagValue] = useState("");

  // ---- Drag-and-drop category merging ---------------------------------
  // Dragging category A onto category B asks "merge A into B?" via a
  // confirmation modal rather than merging immediately on drop — a drop
  // is easy to trigger by accident, and this action deletes a category.
  // Shared with ManagePage.jsx via useCategoryMergeDrag so both places
  // that support this interaction stay in lockstep.
  const {
    draggingCategory,
    dragOverCategory,
    pendingDropMerge,
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    confirmDropMerge,
    cancelDropMerge,
  } = useCategoryMergeDrag(onMergeCategory);

  useDismiss(!!isMobileOpen, onRequestClose);

  const [tagToDelete, setTagToDelete] = useState(null);

  // Clicking a category's name opens its "All" deck right away (and
  // expands it so its tags are visible) — one tap to start studying it.
  const openCategory = (category) => {
    setExpandedCategory(category);
    handleSelect(category, "all");
  };

  const toggleExpanded = (category) => {
    setExpandedCategory((prev) => (prev === category ? null : category));
  };

  const startAddTag = (category) => {
    setAddingTagFor(category);
    setNewTagLabel("");
  };

  const confirmAddTag = () => {
    if (newTagLabel.trim()) onAddTag(newTagLabel.trim());
    setAddingTagFor(null);
    setNewTagLabel("");
  };

  const startRenameTag = (tag) => {
    setRenamingTagId(tag.id);
    setRenameTagValue(tag.label);
  };

  const confirmRenameTag = () => {
    if (renamingTagId && renameTagValue.trim()) {
      onRenameTag(renamingTagId, renameTagValue.trim());
    }
    setRenamingTagId(null);
    setRenameTagValue("");
  };

  const handleSelect = (category, tagId) => {
    onSelect(category, tagId);
    onRequestClose?.();
  };

  return (
    <nav
      aria-label="Flashcard categories"
      className={`fixed inset-y-0 left-0 z-40 w-80 max-w-[85vw] flex-shrink-0 border-r border-rule bg-paper md:static md:z-auto md:w-72 md:max-w-none md:h-full overflow-y-auto shadow-pop md:shadow-none transition-[transform,visibility] duration-200 ease-out ${
        isMobileOpen ? "translate-x-0" : "invisible -translate-x-full md:visible md:translate-x-0"
      }`}
    >
      <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-rule md:border-b-0 md:pb-0 md:pt-4">
        <h2 className="font-display font-semibold text-lg text-ink px-1">Decks</h2>
        <button
          type="button"
          onClick={onRequestClose}
          aria-label="Close deck list"
          className="md:hidden icon-btn"
        >
          <X size={16} />
        </button>
      </div>

      <ul className="py-2">
        {categories.map((category) => {
          const isOpen = expandedCategory === category;
          const isCategoryActive = activeCategory === category;
          const counts = getCounts(category);
          const learned = counts.all - counts[UNREAD_TAG_ID];
          const canManageCategory = category !== ALL_WORDS_CATEGORY;
          // "All Words" is a pseudo-category (every card): it can't be
          // dragged away (there's nothing to merge it into) and can't be
          // a drop target either (mergeCategories already no-ops on it,
          // but skipping drag-over here avoids a misleading highlight).
          const isDraggable = canManageCategory;
          const isDropTarget = canManageCategory;
          const isBeingDragged = draggingCategory === category;
          const isDragOverTarget = isDropTarget && dragOverCategory === category;

          return (
            <li key={category} className="px-2">
              <div
                className={`flex items-center gap-1 rounded-sm transition-colors ${
                  isDragOverTarget
                    ? "bg-accent/10 ring-1 ring-accent/50"
                    : isCategoryActive && activeTag === "all"
                      ? "bg-ink/[0.08]"
                      : ""
                } ${isBeingDragged ? "opacity-40" : ""}`}
                draggable={isDraggable}
                onDragStart={isDraggable ? (e) => handleDragStart(e, category) : undefined}
                onDragEnd={isDraggable ? handleDragEnd : undefined}
                onDragOver={isDropTarget ? (e) => handleDragOver(e, category) : undefined}
                onDragLeave={isDropTarget ? () => handleDragLeave(category) : undefined}
                onDrop={isDropTarget ? (e) => handleDrop(e, category) : undefined}
              >
                <button
                  type="button"
                  onClick={() => toggleExpanded(category)}
                  aria-label={`${isOpen ? "Collapse" : "Expand"} ${category}`}
                  aria-expanded={isOpen}
                  className="p-2.5 -mr-1 rounded-sm text-ink/65 hover:text-ink/75 hover:bg-ink/[0.04] flex-shrink-0"
                >
                  <ChevronRight
                    size={14}
                    className={`transition-transform duration-300 ease-out ${isOpen ? "rotate-90" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => openCategory(category)}
                  className={`flex-1 flex flex-col gap-1.5 px-1.5 py-2.5 rounded-sm text-left font-body text-sm transition-colors min-w-0 ${
                    isCategoryActive ? "text-ink font-semibold" : "text-ink/85"
                  } hover:bg-ink/[0.04] ${isDraggable ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  <span className="w-full flex items-center justify-between gap-2">
                    <span className={`truncate ${category === ALL_WORDS_CATEGORY ? "font-semibold" : ""}`}>
                      {category}
                    </span>
                    <span className="font-mono text-xs text-ink/60 flex-shrink-0">
                      {learned}/{counts.all}
                    </span>
                  </span>
                  <span
                    className="block w-full h-[3px] rounded-full bg-rule/50 overflow-hidden"
                    role="img"
                    aria-label={`${learned} of ${counts.all} learned`}
                  >
                    <span
                      className="block h-full rounded-full bg-sage/50 transition-[width] duration-300"
                      style={{ width: `${counts.all ? (learned / counts.all) * 100 : 0}%` }}
                    />
                  </span>
                </button>
              </div>

              {/* Animated open/close: a grid row going 0fr <-> 1fr animates
                  to the list's real height, whatever it is. Closed lists
                  stay mounted but `inert`, so Tab skips their buttons. */}
              <div
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                  isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                }`}
                inert={isOpen ? undefined : ""}
                aria-hidden={!isOpen}
              >
                <div className="overflow-hidden min-h-0">
                  <ul className="ml-5 mb-1 border-l border-rule pl-2">
                    {/* Derived "Unread" row — every card without the "done" tag.
                      No rename/delete here: it isn't a real tag, just a
                      standing filter, so it can never get out of sync. */}
                    <li>
                      <button
                        type="button"
                        onClick={() => handleSelect(category, UNREAD_TAG_ID)}
                        className={`w-full flex items-center justify-between px-2.5 min-h-[38px] rounded-sm font-body text-[13px] transition-colors ${
                          isCategoryActive && activeTag === UNREAD_TAG_ID
                            ? "bg-ink/[0.08] text-ink font-medium"
                            : "text-ink/65 hover:bg-ink/[0.04]"
                        }`}
                      >
                        <span>{tagLabel(UNREAD_TAG_ID)}</span>
                        <span className="font-mono text-[11px] text-ink/65">
                          {counts[UNREAD_TAG_ID] ?? 0}
                        </span>
                      </button>
                    </li>

                    {tags.map((tag) => {
                      const isActive = isCategoryActive && activeTag === tag.id;
                      const isRenamingThis = renamingTagId === tag.id;

                      if (isRenamingThis) {
                        return (
                          <li key={tag.id} className="flex items-center gap-1.5 px-1 py-1">
                            <input
                              autoFocus
                              type="text"
                              value={renameTagValue}
                              onChange={(e) => setRenameTagValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") confirmRenameTag();
                                if (e.key === "Escape") setRenamingTagId(null);
                              }}
                              className="flex-1 min-w-0 bg-surface border border-rule rounded-sm px-2.5 min-h-[38px] text-base sm:text-[13px] text-ink focus:outline-none focus:border-accent"
                            />
                            <button
                              type="button"
                              onClick={confirmRenameTag}
                              aria-label="Confirm rename"
                              className="p-2.5 rounded-sm text-sage hover:bg-sage/10"
                            >
                              <Check size={13} />
                            </button>
                          </li>
                        );
                      }

                      return (
                        <li key={tag.id} className="group flex items-center">
                          <button
                            type="button"
                            onClick={() => handleSelect(category, tag.id)}
                            className={`flex-1 min-w-0 flex items-center justify-between px-2.5 min-h-[38px] rounded-sm font-body text-[13px] transition-colors ${
                              isActive
                                ? "bg-ink/[0.08] text-ink font-medium"
                                : "text-ink/65 hover:bg-ink/[0.04]"
                            }`}
                          >
                            <span className="truncate">{tag.label}</span>
                            <span className="font-mono text-[11px] text-ink/65 flex-shrink-0 ml-2">
                              {counts[tag.id] ?? 0}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startRenameTag(tag)}
                            aria-label={`Rename ${tag.label}`}
                            className="md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 p-2.5 text-ink/65 hover:text-ink/60 flex-shrink-0"
                          >
                            <Pencil size={12} />
                          </button>
                          {!tag.builtIn && (
                            <button
                              type="button"
                              onClick={() => setTagToDelete(tag)}
                              aria-label={`Delete ${tag.label}`}
                              className="md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 p-2.5 text-ink/65 hover:text-accent flex-shrink-0"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </li>
                      );
                    })}

                    {addingTagFor === category ? (
                      <li className="flex items-center gap-1.5 px-1 py-1">
                        <input
                          autoFocus
                          type="text"
                          value={newTagLabel}
                          onChange={(e) => setNewTagLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") confirmAddTag();
                            if (e.key === "Escape") setAddingTagFor(null);
                          }}
                          placeholder="New tag name"
                          className="flex-1 min-w-0 bg-surface border border-rule rounded-sm px-2.5 min-h-[38px] text-base sm:text-[13px] text-ink focus:outline-none focus:border-accent"
                        />
                        <button
                          type="button"
                          onClick={confirmAddTag}
                          aria-label="Confirm new tag"
                          className="p-2.5 rounded-sm text-sage hover:bg-sage/10"
                        >
                          <Check size={13} />
                        </button>
                      </li>
                    ) : (
                      <li>
                        <button
                          type="button"
                          onClick={() => startAddTag(category)}
                          className="w-full flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-sm font-body text-[13px] text-ink/65 hover:text-ink/70 hover:bg-ink/[0.04]"
                        >
                          <Plus size={12} />
                          New tag
                        </button>
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmSheet
        isOpen={!!tagToDelete}
        onClose={() => setTagToDelete(null)}
        onConfirm={() => {
          onDeleteTag(tagToDelete.id);
          setTagToDelete(null);
        }}
        title={`Delete the tag “${tagToDelete?.label}”?`}
        confirmLabel="Delete tag"
      >
        It will be removed from every card. The cards themselves are kept.
      </ConfirmSheet>
      <MergeConfirmModal
        pendingMerge={pendingDropMerge}
        onConfirm={confirmDropMerge}
        onCancel={cancelDropMerge}
      />
    </nav>
  );
}
