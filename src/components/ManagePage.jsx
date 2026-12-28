/**
 * ManagePage.jsx
 * ---------------
 * The "/manage" route, laid out like a file manager: categories are the
 * folders. Phones show the category list, and tapping one opens it with
 * a back button; wider screens show both side by side.
 *
 *  - Tap a word to edit it (WordEditorSheet, owned by App.jsx).
 *  - Select (or press and hold a word) to move, tag or delete many.
 *  - An open category has its own Add / Rename / Delete buttons.
 *  - Search looks through every category.
 *  - With a mouse, words can be dragged onto a category on the left (the
 *    whole selection comes along), and a category onto another to merge
 *    them (useCategoryMergeDrag, shared with the Sidebar).
 *
 * Deleting asks first, and so does moving words out of several
 * categories (they can't be told apart afterwards). Every change also
 * offers Undo, from App.jsx.
 */
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  CheckSquare,
  Folder,
  FolderInput,
  Layers,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import MergeConfirmModal from "./MergeConfirmModal";
import DeleteCategoryModal from "./DeleteCategoryModal";
import { useConfirm } from "./ui/Confirm";
import { CheckMark, MoveSheet, RenameSheet, TagSheet } from "./BulkSheets";
import { useCategoryMergeDrag } from "../hooks/useCategoryMergeDrag";
import { useDismiss } from "../hooks/useDismiss";
import {
  getCategoryList,
  getCardsForCategory,
  filterByTag,
  ALL_WORDS_CATEGORY,
} from "../utils/categoryTree";

// Long lists render in steps so opening one with thousands of words stays quick.
const PAGE_SIZE = 100;
const LONG_PRESS_MS = 450;

const TAG_DOTS = {
  difficult: "bg-accent",
  easy: "bg-teal",
  favorite: "bg-brass",
  done: "bg-sage",
};

const plural = (n) => `${n} word${n === 1 ? "" : "s"}`;
// On touch screens a long press would start a drag instead of selecting.
const canDrag = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const isWide = () => window.matchMedia("(min-width: 768px)").matches;

export default function ManagePage({
  cards,
  tags,
  onAddWord,
  onEditCard,
  onMoveCards,
  onTagCards,
  onDeleteCards,
  onMergeCategory,
}) {
  // null: the category list on phones, All Words on wider screens.
  const [openCategory, setOpenCategory] = useState(null);
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [sheet, setSheet] = useState(null); // "move" | "tag" | "rename" | "delete" | null
  const [draggingIds, setDraggingIds] = useState(null);
  const [wordsOver, setWordsOver] = useState(null);
  const listRef = useRef(null);
  const confirm = useConfirm();

  const categories = useMemo(() => getCategoryList(cards), [cards]);
  const realCategories = categories.filter((c) => c !== ALL_WORDS_CATEGORY);
  const isOpen = openCategory !== null && categories.includes(openCategory);
  const category = isOpen ? openCategory : ALL_WORDS_CATEGORY;
  const isRealCategory = category !== ALL_WORDS_CATEGORY;

  const search = useDeferredValue(query.trim().toLowerCase());
  const shownCards = useMemo(() => {
    if (!search) return getCardsForCategory(cards, category);
    return cards.filter((card) =>
      [card.word, card.meaning, card.example, card.exampleMeaning, card.category].some((field) =>
        field?.toLowerCase().includes(search),
      ),
    );
  }, [cards, category, search]);

  // Words that were deleted or filtered away don't stay selected unseen.
  const selected = useMemo(() => shownCards.filter((c) => selectedIds.has(c.id)), [shownCards, selectedIds]);
  const allSelected = shownCards.length > 0 && selected.length === shownCards.length;

  const stopSelecting = () => {
    setIsSelecting(false);
    setSelectedIds(new Set());
  };
  const goTo = (next) => {
    setOpenCategory(next);
    setQuery("");
    stopSelecting();
  };

  useEffect(() => {
    setVisible(PAGE_SIZE);
    listRef.current?.scrollTo(0, 0);
  }, [category, search]);

  // Back (or Escape) leaves the selection first, then the search, then the category.
  useDismiss(isOpen, () => {
    if (!isWide()) goTo(null);
  });
  useDismiss(!!query, () => setQuery(""));
  useDismiss(isSelecting, stopSelecting);

  const mergeInto = (from, to) => {
    onMergeCategory(from, to);
    if (openCategory === from) setOpenCategory(to);
  };
  const categoryMerge = useCategoryMergeDrag(mergeInto);

  const toggleSelected = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const moveWords = async (ids, target) => {
    const moving = cards.filter((c) => ids.includes(c.id) && c.category !== target);
    const from = new Set(moving.map((c) => c.category));
    if (from.size > 1) {
      const ok = await confirm({
        title: `Move ${plural(moving.length)}?`,
        message: `They come from ${from.size} different categories and will all go to “${target}”. You won't be able to see which category each one was in.`,
        confirmLabel: "Move",
      });
      if (!ok) return;
    }
    onMoveCards(ids, target);
    setSheet(null);
    stopSelecting();
  };

  const deleteSelected = async () => {
    const names = selected.slice(0, 3).map((c) => `“${c.word}”`);
    const more = selected.length - names.length;
    const ok = await confirm({
      title: `Delete ${plural(selected.length)}?`,
      message: `${names.join(", ")}${more ? ` and ${more} more` : ""} will be deleted, along with your progress on ${
        selected.length === 1 ? "it" : "them"
      }.`,
      confirmLabel: `Delete ${plural(selected.length)}`,
    });
    if (!ok) return;
    onDeleteCards(selected.map((c) => c.id));
    stopSelecting();
  };

  const startDraggingWord = (e, card) => {
    const ids = selectedIds.has(card.id) ? selected.map((c) => c.id) : [card.id];
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", card.word);
    setDraggingIds(ids);
  };
  const stopDraggingWords = () => {
    setDraggingIds(null);
    setWordsOver(null);
  };

  /** Drop targets take either a category (merge) or words (move). */
  const dropProps = (target) => {
    if (target === ALL_WORDS_CATEGORY) return {};
    if (!draggingIds) {
      return {
        onDragOver: (e) => categoryMerge.handleDragOver(e, target),
        onDragLeave: () => categoryMerge.handleDragLeave(target),
        onDrop: (e) => categoryMerge.handleDrop(e, target),
      };
    }
    return {
      onDragOver: (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setWordsOver(target);
      },
      onDragLeave: () => setWordsOver((prev) => (prev === target ? null : prev)),
      onDrop: (e) => {
        e.preventDefault();
        moveWords(draggingIds, target);
        stopDraggingWords();
      },
    };
  };

  if (cards.length === 0) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5">
        <div className="panel max-w-xl mx-auto px-6 py-12 text-center">
          <p className="font-display font-semibold text-lg text-ink">No words yet</p>
          <p className="text-sm text-ink/65 mt-1 mb-4">Add one here, or paste a whole list under Add words.</p>
          <button type="button" onClick={() => onAddWord("")} className="btn btn-primary">
            <Plus size={17} />
            Add word
          </button>
        </div>
      </div>
    );
  }

  // On phones, search results take over from whichever list was showing.
  const showsWords = isOpen || !!search;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Search, always at hand */}
      <div className="flex-shrink-0 border-b border-rule bg-paper py-2.5">
        <div className="max-w-5xl mx-auto px-4 md:px-6 flex items-center gap-2">
          <div className="relative flex-1 min-w-0" data-tour="search">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/65 pointer-events-none"
            />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (isSelecting) stopSelecting();
              }}
              placeholder="Search"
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
          <button
            type="button"
            data-tour="add-word"
            onClick={() => onAddWord(isRealCategory && !search ? category : "")}
            className="btn btn-primary flex-shrink-0"
          >
            <Plus size={17} />
            Add word
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 w-full max-w-5xl mx-auto flex md:px-6 md:gap-6">
        {/* Categories */}
        <nav
          aria-label="Categories"
          className={`${showsWords ? "hidden" : "block"} md:block w-full md:w-72 flex-shrink-0 overflow-y-auto px-4 py-3 md:px-0 md:py-4`}
        >
          <ul className="panel divide-y divide-rule/70 overflow-hidden" data-tour="categories">
            {categories.map((name) => {
              const own = getCardsForCategory(cards, name);
              const learned = filterByTag(own, "done").length;
              const isCurrent = !search && category === name;
              const isTarget = wordsOver === name || categoryMerge.dragOverCategory === name;
              const Icon = name === ALL_WORDS_CATEGORY ? Layers : Folder;
              return (
                <li
                  key={name}
                  draggable={name !== ALL_WORDS_CATEGORY && canDrag()}
                  onDragStart={(e) => categoryMerge.handleDragStart(e, name)}
                  onDragEnd={categoryMerge.handleDragEnd}
                  {...dropProps(name)}
                  className={`${isTarget ? "bg-accent/15" : ""} ${
                    categoryMerge.draggingCategory === name ? "opacity-40" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => goTo(name)}
                    aria-current={isCurrent || undefined}
                    className={`w-full flex items-center gap-3 min-h-[58px] px-4 py-2 text-left transition-colors hover:bg-ink/[0.03] active:bg-ink/[0.06] ${
                      isCurrent ? "md:bg-accent/10" : ""
                    }`}
                  >
                    <Icon size={18} className={`flex-shrink-0 ${isCurrent ? "md:text-accent" : ""} text-ink/60`} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium leading-snug text-ink line-clamp-2 break-words">
                        {name}
                      </span>
                      <span className="block text-xs text-ink/65">
                        {plural(own.length)} · {learned} learned
                      </span>
                    </span>
                    <ChevronRight size={17} className="flex-shrink-0 text-ink/50 md:hidden" />
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Words */}
        <section
          aria-label={search ? "Search results" : category}
          className={`${showsWords ? "flex" : "hidden"} md:flex flex-1 min-w-0 flex-col`}
        >
          <div className="flex-shrink-0 px-4 md:px-0 pt-3 md:pt-4 pb-2.5">
            <div className="flex items-center gap-1.5 min-h-[44px]">
              {!search && (
                <button
                  type="button"
                  onClick={() => goTo(null)}
                  aria-label="Back to categories"
                  className="icon-btn md:hidden -ml-2.5"
                >
                  <ArrowLeft size={20} />
                </button>
              )}
              <div className="flex-1 min-w-0">
                <h1 className="font-display font-semibold text-lg leading-tight text-ink line-clamp-2 break-words">
                  {search ? `Results for “${query.trim()}”` : category}
                </h1>
                <p className="text-xs text-ink/65">{plural(shownCards.length)}</p>
              </div>
              {shownCards.length > 0 && !isSelecting && (
                <button
                  type="button"
                  data-tour="select"
                  onClick={() => setIsSelecting(true)}
                  className="btn btn-outline px-3 flex-shrink-0"
                >
                  <CheckSquare size={16} />
                  Select
                </button>
              )}
              {isSelecting && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(allSelected ? [] : shownCards.map((c) => c.id)))}
                  className="btn btn-ghost px-3 flex-shrink-0"
                >
                  {allSelected ? "Select none" : "Select all"}
                </button>
              )}
            </div>
            {/* Stays put while selecting: the list mustn't jump under a long press. */}
            {isRealCategory && !search && (
              <div className="flex gap-2 mt-2">
                <button type="button" onClick={() => setSheet("rename")} disabled={isSelecting} className="btn btn-outline flex-1 md:flex-none">
                  <Pencil size={15} />
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => setSheet("delete")}
                  disabled={isSelecting}
                  aria-label="Delete category"
                  className="btn btn-outline flex-1 md:flex-none text-accent"
                >
                  <Trash2 size={15} />
                  Delete
                </button>
              </div>
            )}
          </div>

          <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-4 md:px-0 pb-4">
            {shownCards.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink/65">Nothing matches “{query.trim()}”.</p>
            ) : (
              <ul className="panel divide-y divide-rule/70 overflow-hidden">
                {shownCards.slice(0, visible).map((card) => (
                  <WordRow
                    key={card.id}
                    card={card}
                    tags={tags}
                    showCategory={!!search || !isRealCategory}
                    isSelecting={isSelecting}
                    isSelected={selectedIds.has(card.id)}
                    isDragging={!!draggingIds?.includes(card.id)}
                    onOpen={() => (isSelecting ? toggleSelected(card.id) : onEditCard(card))}
                    onLongPress={() => {
                      setIsSelecting(true);
                      if (!selectedIds.has(card.id)) toggleSelected(card.id);
                    }}
                    onDragStart={(e) => startDraggingWord(e, card)}
                    onDragEnd={stopDraggingWords}
                  />
                ))}
                {shownCards.length > visible && (
                  <li>
                    <button
                      type="button"
                      onClick={() => setVisible(visible + PAGE_SIZE)}
                      className="btn btn-ghost w-full"
                    >
                      Show more ({shownCards.length - visible} left)
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>

          {isSelecting && (
            <div
              role="toolbar"
              aria-label="Selected words"
              className="flex-shrink-0 border-t border-rule bg-surface md:border md:rounded-card md:mb-4 px-2 py-1.5"
            >
              <div className="flex items-stretch">
                <BulkButton Icon={X} onClick={stopSelecting}>
                  Cancel
                </BulkButton>
                <BulkButton Icon={FolderInput} disabled={!selected.length} onClick={() => setSheet("move")}>
                  Move
                </BulkButton>
                <BulkButton Icon={Tag} disabled={!selected.length} onClick={() => setSheet("tag")}>
                  Tag
                </BulkButton>
                <BulkButton
                  Icon={Trash2}
                  danger
                  disabled={!selected.length}
                  onClick={deleteSelected}
                >
                  Delete{selected.length > 0 && ` ${selected.length}`}
                </BulkButton>
              </div>
            </div>
          )}
        </section>
      </div>

      {sheet === "move" && (
        <MoveSheet
          count={selected.length}
          categories={realCategories.filter((c) => c !== category || search)}
          onMove={(target) => moveWords(selected.map((c) => c.id), target)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "tag" && (
        <TagSheet
          cards={selected}
          tags={tags}
          onToggle={(tagId, on) => onTagCards(selected.map((c) => c.id), tagId, on)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "rename" && isRealCategory && (
        <RenameSheet
          category={category}
          categories={realCategories}
          onRename={(name) => {
            mergeInto(category, name);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      <DeleteCategoryModal
        pendingDelete={
          sheet === "delete" && isRealCategory ? { category, wordCount: shownCards.length } : null
        }
        onMergeIntoDefault={() => {
          mergeInto(category, "General");
          setSheet(null);
        }}
        onDeleteWords={() => {
          onDeleteCards(shownCards.map((c) => c.id));
          setSheet(null);
          goTo(null);
        }}
        onCancel={() => setSheet(null)}
      />
      <MergeConfirmModal
        pendingMerge={categoryMerge.pendingDropMerge}
        onConfirm={categoryMerge.confirmDropMerge}
        onCancel={categoryMerge.cancelDropMerge}
      />
    </div>
  );
}

function WordRow({
  card,
  tags,
  showCategory,
  isSelecting,
  isSelected,
  isDragging,
  onOpen,
  onLongPress,
  onDragStart,
  onDragEnd,
}) {
  const cardTags = tags.filter((tag) => card.statuses?.includes(tag.id));

  // Press and hold. The click that follows the release is swallowed.
  const timer = useRef(null);
  const wasLongPress = useRef(false);
  const cancelPress = () => clearTimeout(timer.current);
  useEffect(() => cancelPress, []);
  const startPress = (e) => {
    wasLongPress.current = false;
    if (e.pointerType === "mouse" || isSelecting) return;
    timer.current = setTimeout(() => {
      wasLongPress.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  };

  return (
    <li
      draggable={canDrag()}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={isDragging ? "opacity-40" : ""}
    >
      <button
        type="button"
        role={isSelecting ? "checkbox" : undefined}
        aria-checked={isSelecting ? isSelected : undefined}
        onPointerDown={startPress}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onPointerLeave={cancelPress}
        onContextMenu={(e) => {
          if (wasLongPress.current) e.preventDefault();
        }}
        onClick={() => {
          if (!wasLongPress.current) onOpen();
          wasLongPress.current = false;
        }}
        className={`w-full flex items-center gap-3 min-h-[58px] px-4 py-2 text-left select-none transition-colors ${
          isSelected ? "bg-accent/10" : "hover:bg-ink/[0.03] active:bg-ink/[0.06]"
        }`}
      >
        {isSelecting && <CheckMark on={isSelected} />}
        <span className="flex-1 min-w-0">
          <span className="block font-display font-medium text-base text-ink truncate">{card.word}</span>
          <span className="block text-sm text-ink/65 truncate">{card.meaning}</span>
          {showCategory && <span className="block text-xs text-ink/60 truncate">{card.category}</span>}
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
        {!isSelecting && <Pencil size={14} className="flex-shrink-0 text-ink/60" />}
      </button>
    </li>
  );
}

function BulkButton({ Icon, danger, children, ...button }) {
  return (
    <button
      type="button"
      className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[50px] rounded-sm text-xs font-medium hover:bg-ink/[0.05] disabled:opacity-40 ${
        danger ? "text-accent" : "text-ink/80"
      }`}
      {...button}
    >
      <Icon size={19} />
      {children}
    </button>
  );
}
