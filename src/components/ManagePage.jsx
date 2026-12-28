/**
 * ManagePage.jsx
 * ---------------
 * The "/manage" route: every word, grouped by category.
 *
 *  - Tap a word to edit, move, duplicate or delete it (WordEditorSheet,
 *    owned by App.jsx).
 *  - Tap a category to open or close it; its menu adds a word to it,
 *    renames it, or deletes it. Renaming to an existing category's name
 *    merges the two (see categoryTree.js).
 *  - With a mouse, words can be dragged between categories, and a
 *    category header can be dropped onto another to merge them
 *    (useCategoryMergeDrag, shared with the Sidebar). Both kinds of drag
 *    end on the same section elements; a card drag in progress
 *    (`draggingCardId`) takes priority when deciding what a drop means.
 *  - While searching, matching sections are forced open.
 */
import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, MoreVertical, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import MergeConfirmModal from "./MergeConfirmModal";
import DeleteCategoryModal from "./DeleteCategoryModal";
import { useCategoryMergeDrag } from "../hooks/useCategoryMergeDrag";
import { useDismiss } from "../hooks/useDismiss";
import { getCategoryList, getCardsForCategory, ALL_WORDS_CATEGORY } from "../utils/categoryTree";

// Long categories render in steps so opening one with thousands of words stays quick.
const PAGE_SIZE = 100;

const TAG_DOTS = {
  difficult: "bg-accent",
  easy: "bg-teal",
  favorite: "bg-brass",
  done: "bg-sage",
};

export default function ManagePage({
  cards,
  tags,
  onAddWord,
  onEditCard,
  onMoveCardToCategory,
  onMergeCategory,
  onDeleteCategoryCards,
}) {
  const [query, setQuery] = useState("");
  const [draggingCardId, setDraggingCardId] = useState(null);
  const [cardDragOverCategory, setCardDragOverCategory] = useState(null);
  const [expandedCategories, setExpandedCategories] = useState({});
  const [visibleCounts, setVisibleCounts] = useState({});
  const [menuOpenFor, setMenuOpenFor] = useState(null);
  const [renamingCategory, setRenamingCategory] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null); // { category, wordCount } | null

  const categories = useMemo(
    () => getCategoryList(cards).filter((c) => c !== ALL_WORDS_CATEGORY),
    [cards]
  );
  const categoryMerge = useCategoryMergeDrag(onMergeCategory);

  const search = useDeferredValue(query.trim().toLowerCase());
  const matches = useMemo(() => {
    if (!search) return cards;
    return cards.filter((card) =>
      [card.word, card.meaning, card.example, card.exampleMeaning, card.category].some((field) =>
        field?.toLowerCase().includes(search)
      )
    );
  }, [cards, search]);

  useDismiss(!!menuOpenFor, () => setMenuOpenFor(null));
  useEffect(() => {
    if (!menuOpenFor) return undefined;
    const close = (event) => {
      if (!event.target.closest?.("[data-category-menu]")) setMenuOpenFor(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpenFor]);

  // A lone category has nothing to be told apart from, so it starts open.
  const isExpanded = (category) => expandedCategories[category] ?? categories.length === 1;

  const confirmRename = () => {
    const name = renameValue.trim();
    if (name && name !== renamingCategory) {
      onMergeCategory(renamingCategory, name);
      setExpandedCategories((prev) => ({ ...prev, [name]: isExpanded(renamingCategory) }));
    }
    setRenamingCategory(null);
  };

  const handleDragOver = (e, category) => {
    if (!draggingCardId) return categoryMerge.handleDragOver(e, category);
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setCardDragOverCategory(category);
  };

  const handleDragLeave = (category) => {
    if (!draggingCardId) return categoryMerge.handleDragLeave(category);
    setCardDragOverCategory((prev) => (prev === category ? null : prev));
  };

  const handleDrop = (e, category) => {
    if (!draggingCardId) return categoryMerge.handleDrop(e, category);
    e.preventDefault();
    const card = cards.find((c) => c.id === draggingCardId);
    if (card && card.category !== category) onMoveCardToCategory(card.id, category);
    endCardDrag();
  };

  const endCardDrag = () => {
    setDraggingCardId(null);
    setCardDragOverCategory(null);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="font-display font-semibold text-ink text-2xl leading-tight">Your words</h1>
            <p className="text-sm text-ink/65">
              {cards.length} word{cards.length === 1 ? "" : "s"} in {categories.length} categor
              {categories.length === 1 ? "y" : "ies"}
            </p>
          </div>
          <button type="button" onClick={() => onAddWord("")} className="btn btn-primary">
            <Plus size={17} />
            Add word
          </button>
        </div>

        {cards.length === 0 ? (
          <div className="panel px-6 py-12 text-center">
            <p className="font-display font-semibold text-lg text-ink">No words yet</p>
            <p className="text-sm text-ink/65 mt-1">
              Add one here, or paste a whole list under Add words.
            </p>
          </div>
        ) : (
          <>
            <div className="sticky -top-5 z-10 -mx-1 px-1 py-2 mb-1 bg-paper">
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/65 pointer-events-none"
                />
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search your words"
                  aria-label="Search words"
                  className="field pl-10 pr-11"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="icon-btn absolute right-0.5 top-1/2 -translate-y-1/2"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            {matches.length === 0 && (
              <p className="py-10 text-center text-sm text-ink/65">Nothing matches “{query.trim()}”.</p>
            )}

            <div className="flex flex-col gap-3">
              {categories.map((category) => {
                const sectionCards = getCardsForCategory(matches, category);
                if (sectionCards.length === 0) return null;

                const isOpen = !!search || isExpanded(category);
                const isRenaming = renamingCategory === category;
                const isDropTarget =
                  categoryMerge.dragOverCategory === category || cardDragOverCategory === category;
                const visible = visibleCounts[category] || PAGE_SIZE;

                return (
                  <section
                    key={category}
                    onDragOver={(e) => handleDragOver(e, category)}
                    onDragLeave={() => handleDragLeave(category)}
                    onDrop={(e) => handleDrop(e, category)}
                    className={`panel ${isDropTarget ? "border-accent ring-2 ring-accent/20" : ""}`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          confirmRename();
                        }}
                        className="flex items-center gap-1 p-2"
                      >
                        <input
                          autoFocus
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setRenamingCategory(null);
                          }}
                          aria-label="Category name"
                          className="field"
                        />
                        <button type="submit" aria-label="Save category name" className="icon-btn text-sage">
                          <Check size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingCategory(null)}
                          aria-label="Cancel rename"
                          className="icon-btn"
                        >
                          <X size={18} />
                        </button>
                      </form>
                    ) : (
                      <div
                        draggable
                        onDragStart={(e) => categoryMerge.handleDragStart(e, category)}
                        onDragEnd={categoryMerge.handleDragEnd}
                        className={`flex items-center pr-1.5 ${
                          categoryMerge.draggingCategory === category ? "opacity-40" : ""
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCategories((prev) => ({ ...prev, [category]: !isExpanded(category) }))
                          }
                          aria-expanded={isOpen}
                          className="flex-1 min-w-0 flex items-center gap-2.5 min-h-[52px] pl-3.5 text-left"
                        >
                          <ChevronRight
                            size={17}
                            className={`flex-shrink-0 text-ink/65 transition-transform duration-150 ${
                              isOpen ? "rotate-90" : ""
                            }`}
                          />
                          <h2 className="font-body text-[15px] font-medium text-ink truncate">{category}</h2>
                          <span className="font-mono text-xs text-ink/60 ml-auto pr-1">{sectionCards.length}</span>
                        </button>

                        <div className="relative flex-shrink-0" data-category-menu>
                          <button
                            type="button"
                            onClick={() => setMenuOpenFor((prev) => (prev === category ? null : category))}
                            aria-label={`Options for ${category}`}
                            aria-haspopup="true"
                            aria-expanded={menuOpenFor === category}
                            className="icon-btn"
                          >
                            <MoreVertical size={17} />
                          </button>
                          {menuOpenFor === category && (
                            <div className="absolute right-0 top-full z-20 bg-surface border border-rule rounded-sm shadow-pop py-1 w-48">
                              <MenuItem
                                Icon={Plus}
                                onClick={() => {
                                  setMenuOpenFor(null);
                                  onAddWord(category);
                                }}
                              >
                                Add a word here
                              </MenuItem>
                              <MenuItem
                                Icon={Pencil}
                                onClick={() => {
                                  setMenuOpenFor(null);
                                  setRenamingCategory(category);
                                  setRenameValue(category);
                                }}
                              >
                                Rename or merge
                              </MenuItem>
                              <MenuItem
                                Icon={Trash2}
                                danger
                                onClick={() => {
                                  setMenuOpenFor(null);
                                  setPendingDelete({
                                    category,
                                    wordCount: getCardsForCategory(cards, category).length,
                                  });
                                }}
                              >
                                Delete
                              </MenuItem>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {isOpen && (
                      <ul className="border-t border-rule divide-y divide-rule/70">
                        {sectionCards.slice(0, visible).map((card) => (
                          <WordRow
                            key={card.id}
                            card={card}
                            tags={tags}
                            onEdit={onEditCard}
                            isDragging={draggingCardId === card.id}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", card.id);
                              setDraggingCardId(card.id);
                            }}
                            onDragEnd={endCardDrag}
                          />
                        ))}
                        {sectionCards.length > visible && (
                          <li>
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleCounts((prev) => ({ ...prev, [category]: visible + PAGE_SIZE }))
                              }
                              className="btn btn-ghost w-full"
                            >
                              Show more ({sectionCards.length - visible} left)
                            </button>
                          </li>
                        )}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>

      <MergeConfirmModal
        pendingMerge={categoryMerge.pendingDropMerge}
        onConfirm={categoryMerge.confirmDropMerge}
        onCancel={categoryMerge.cancelDropMerge}
      />
      <DeleteCategoryModal
        pendingDelete={pendingDelete}
        onMergeIntoDefault={() => {
          onMergeCategory(pendingDelete.category, "General");
          setPendingDelete(null);
        }}
        onDeleteWords={() => {
          onDeleteCategoryCards(pendingDelete.category);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

function WordRow({ card, tags, onEdit, isDragging, onDragStart, onDragEnd }) {
  const cardTags = tags.filter((tag) => card.statuses?.includes(tag.id));
  return (
    <li draggable onDragStart={onDragStart} onDragEnd={onDragEnd} className={isDragging ? "opacity-40" : ""}>
      <button
        type="button"
        onClick={() => onEdit(card)}
        className="w-full flex items-center gap-3 min-h-[56px] px-4 py-2 text-left hover:bg-ink/[0.03] active:bg-ink/[0.06]"
      >
        <span className="flex-1 min-w-0">
          <span className="block font-display font-medium text-base text-ink truncate">{card.word}</span>
          <span className="block text-sm text-ink/65 truncate">{card.meaning}</span>
        </span>
        {cardTags.length > 0 && (
          <span className="flex gap-1" role="img" aria-label={cardTags.map((t) => t.label).join(", ")}>
            {cardTags.map((tag) => (
              <span
                key={tag.id}
                title={tag.label}
                className={`w-2 h-2 rounded-full ${TAG_DOTS[tag.id] || "bg-ink/60"}`}
              />
            ))}
          </span>
        )}
        <Pencil size={14} className="flex-shrink-0 text-ink/65" />
      </button>
    </li>
  );
}

function MenuItem({ Icon, danger, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 min-h-[44px] px-3.5 text-left text-sm hover:bg-ink/[0.05] ${
        danger ? "text-accent" : "text-ink/85"
      }`}
    >
      <Icon size={15} />
      {children}
    </button>
  );
}
