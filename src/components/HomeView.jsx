/**
 * HomeView.jsx
 * -------------
 * The "/" route's content: category/tag Sidebar on the side, the
 * active Flashcard + DeckControls in the middle. All data state and
 * handlers are owned by App.jsx and passed in as props.
 *
 * Study-view UX on top of the card itself:
 *  - A deck bar above the card names the deck you're in
 *    ("First Category › Unread"). On mobile it's also the button that
 *    opens the deck drawer, so switching decks is one obvious tap.
 *  - Quick toggles for Shuffle and Reverse right there, instead of only
 *    inside Settings.
 *  - Swiping drags the card with your finger, then pages on release.
 *  - When you wrap past the last card, a toast says the deck is done
 *    and offers to study what's still unread.
 */

import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, Shuffle, Repeat, X, PartyPopper } from "lucide-react";
import Sidebar from "./Sidebar";
import Flashcard from "./Flashcard";
import DeckControls from "./DeckControls";
import { useSwipeGesture } from "../hooks/useSwipeGesture";
import { tagLabel, UNREAD_TAG_ID } from "../utils/categoryTree";

export default function HomeView({
  isSidebarOpen,
  onOpenSidebar,
  onRequestCloseSidebar,
  categories,
  activeCategory,
  activeTag,
  onSelectCategory,
  getCounts,
  tags,
  onMergeCategory,
  onAddTag,
  onRenameTag,
  onDeleteTag,
  currentCard,
  isRevealed,
  onToggleReveal,
  onToggleTag,
  currentIndex,
  deckLength,
  direction,
  lapCount,
  onPrevious,
  onNext,
  onRestart,
  reverseMode,
  shuffleMode,
  onUpdateSetting,
  canSpeak,
  onSpeak,
}) {
  const [dragOffset, setDragOffset] = useState(0);
  const onDrag = useCallback((dx) => setDragOffset(dx), []);

  // Swipe left (finger moves right-to-left) -> next word, swipe right ->
  // previous word. Attached to <main> so a swipe anywhere over the card
  // area counts, not just on the card itself.
  const swipeRef = useSwipeGesture({ onSwipeLeft: onNext, onSwipeRight: onPrevious, onDrag });

  // "Deck complete" toast, shown each time the learner laps the deck.
  const [showLapToast, setShowLapToast] = useState(false);
  useEffect(() => {
    if (lapCount === 0) return undefined;
    setShowLapToast(true);
    const timer = setTimeout(() => setShowLapToast(false), 5000);
    return () => clearTimeout(timer);
  }, [lapCount]);
  useEffect(() => setShowLapToast(false), [activeCategory, activeTag]);

  const activeTagName =
    activeTag === "all"
      ? tagLabel("all")
      : activeTag === UNREAD_TAG_ID
      ? tagLabel(UNREAD_TAG_ID)
      : tags.find((t) => t.id === activeTag)?.label || activeTag;

  const unreadCount = getCounts(activeCategory)[UNREAD_TAG_ID] ?? 0;
  const canOfferUnread = activeTag !== UNREAD_TAG_ID && unreadCount > 0;

  return (
    <div className="relative flex flex-1 min-h-0 flex-col md:flex-row md:overflow-hidden">
      {isSidebarOpen && (
        <button
          type="button"
          aria-label="Close deck list"
          onClick={onRequestCloseSidebar}
          className="fixed inset-0 z-30 bg-ink/25 backdrop-blur-[1px] md:hidden"
        />
      )}
      <Sidebar
        categories={categories}
        activeCategory={activeCategory}
        activeTag={activeTag}
        onSelect={onSelectCategory}
        getCounts={getCounts}
        tags={tags}
        onMergeCategory={onMergeCategory}
        onAddTag={onAddTag}
        onRenameTag={onRenameTag}
        onDeleteTag={onDeleteTag}
        isMobileOpen={isSidebarOpen}
        onRequestClose={onRequestCloseSidebar}
      />

      <main
        ref={swipeRef}
        className="flex-1 min-h-0 flex flex-col items-center px-4 sm:px-6 py-5 sm:py-8 md:overflow-y-auto"
        style={{ touchAction: "pan-y" }}
      >
        <div className="w-full max-w-lg my-auto">
          {/* Deck bar: where am I + quick study toggles */}
          <div className="flex items-center justify-between gap-2 mb-5">
            <button
              type="button"
              onClick={onOpenSidebar}
              className="group flex items-center gap-1.5 min-w-0 px-2.5 py-1.5 -ml-2.5 rounded-sm text-left hover:bg-ink/[0.04] md:pointer-events-none md:hover:bg-transparent"
              aria-label={`Current deck: ${activeCategory}, ${activeTagName}. Change deck`}
            >
              <span className="font-display font-semibold text-ink truncate">{activeCategory}</span>
              <span className="text-ink/30">›</span>
              <span className="font-body text-sm text-accent truncate">{activeTagName}</span>
              <ChevronDown size={15} className="flex-shrink-0 text-ink/40 md:hidden" />
            </button>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <ToggleChip
                Icon={Shuffle}
                label="Shuffle"
                active={shuffleMode}
                onClick={() => onUpdateSetting("shuffleMode", !shuffleMode)}
              />
              <ToggleChip
                Icon={Repeat}
                label="Reverse"
                title="Show the meaning first, guess the word"
                active={reverseMode}
                onClick={() => onUpdateSetting("reverseFlashcardMode", !reverseMode)}
              />
            </div>
          </div>

          <Flashcard
            card={currentCard}
            tags={tags}
            isRevealed={isRevealed}
            onToggleReveal={onToggleReveal}
            onToggleTag={onToggleTag}
            reverseMode={reverseMode}
            direction={direction}
            dragOffset={dragOffset}
            canSpeak={canSpeak}
            onSpeak={onSpeak}
            showShortcutHints
            emptyAction={
              activeTag !== "all" && (
                <button
                  type="button"
                  onClick={() => onSelectCategory(activeCategory, "all")}
                  className="mt-3 px-3 py-1.5 rounded-sm border border-rule text-sm text-ink/75 hover:border-ink/40"
                >
                  Show all cards in {activeCategory}
                </button>
              )
            }
          />
          {deckLength > 0 && (
            <DeckControls
              currentIndex={currentIndex}
              deckLength={deckLength}
              onPrevious={onPrevious}
              onNext={onNext}
            />
          )}
          <p className="hidden lg:block text-center font-mono text-[11px] text-ink/35 mt-4">
            <Kbd>Space</Kbd> flip &middot; <Kbd>←</Kbd> <Kbd>→</Kbd> move &middot;{" "}
            <Kbd>1</Kbd>–<Kbd>{Math.min(tags.length, 9)}</Kbd> tag
            {canSpeak && (
              <>
                {" "}&middot; <Kbd>P</Kbd> listen
              </>
            )}
          </p>
          <p className="md:hidden text-center font-mono text-[10px] uppercase tracking-widest text-ink/30 mt-4">
            Swipe to move &middot; tap card to flip
          </p>
        </div>
      </main>

      {showLapToast && (
        <div
          role="status"
          className="toast-in fixed left-1/2 bottom-20 md:bottom-6 z-[25] -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm bg-ink text-paper rounded-sm shadow-lg px-4 py-3 flex items-center gap-3"
        >
          <PartyPopper size={18} className="flex-shrink-0 text-brass" />
          <div className="flex-1 min-w-0 text-sm">
            <p className="font-medium">Deck complete!</p>
            <p className="text-paper/60 text-xs">
              {canOfferUnread ? `${unreadCount} still not marked Done.` : "Starting again from the top."}
            </p>
          </div>
          {canOfferUnread && (
            <button
              type="button"
              onClick={() => {
                onSelectCategory(activeCategory, UNREAD_TAG_ID);
                setShowLapToast(false);
              }}
              className="flex-shrink-0 px-2.5 py-1 rounded-sm bg-paper text-ink text-xs font-medium hover:bg-paper/90"
            >
              Study unread
            </button>
          )}
          {!canOfferUnread && onRestart && (
            <button
              type="button"
              onClick={() => {
                onRestart();
                setShowLapToast(false);
              }}
              className="flex-shrink-0 px-2.5 py-1 rounded-sm bg-paper text-ink text-xs font-medium hover:bg-paper/90"
            >
              Restart
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowLapToast(false)}
            aria-label="Dismiss"
            className="flex-shrink-0 p-1 text-paper/50 hover:text-paper"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function ToggleChip({ Icon, label, title, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={title || label}
      className={`flex items-center gap-1.5 h-8 px-2.5 rounded-sm border text-xs font-body transition-colors ${
        active
          ? "bg-accent/10 border-accent/50 text-accent"
          : "border-rule text-ink/55 hover:border-ink/40 hover:text-ink/75"
      }`}
    >
      <Icon size={14} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function Kbd({ children }) {
  return (
    <kbd className="inline-block font-mono text-[10px] leading-none px-1 py-0.5 border border-rule rounded-[2px] text-ink/50 bg-paper">
      {children}
    </kbd>
  );
}
