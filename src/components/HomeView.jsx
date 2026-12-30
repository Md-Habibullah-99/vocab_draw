/**
 * HomeView.jsx
 * -------------
 * The study page ("/"): deck list on the side (a drawer on phones), the
 * active card and its controls in the middle. All data and handlers are
 * owned by App.jsx.
 *
 *  - The deck bar names the deck and how much of it is learned. On
 *    phones it's also the button that opens the deck list.
 *  - Swiping drags the card with your finger, then pages on release.
 *  - Finishing a lap offers whatever isn't learned yet.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Layers, PartyPopper, Repeat, Shuffle } from "lucide-react";
import Sidebar from "./Sidebar";
import Flashcard from "./Flashcard";
import DeckControls from "./DeckControls";
import { useToast } from "./ui/Toast";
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
  onMark,
  onEditCard,
  currentIndex,
  deckLength,
  direction,
  lapCount,
  onPrevious,
  onNext,
  reverseMode,
  shuffleMode,
  onUpdateSetting,
  canSpeak,
  onSpeak,
}) {
  const toast = useToast();
  const [dragOffset, setDragOffset] = useState(0);
  const onDrag = useCallback((dx) => setDragOffset(dx), []);

  // Attached to <main> so a swipe anywhere around the card counts.
  const swipeRef = useSwipeGesture({ onSwipeLeft: onNext, onSwipeRight: onPrevious, onDrag });

  const counts = getCounts(activeCategory);
  const unreadCount = counts[UNREAD_TAG_ID];
  const learnedCount = counts.all - unreadCount;

  // lapCount survives leaving this page, so only react when it changes.
  const seenLap = useRef(lapCount);
  useEffect(() => {
    if (lapCount === seenLap.current) return;
    seenLap.current = lapCount;
    const offerUnread = activeTag !== UNREAD_TAG_ID && unreadCount > 0;
    toast({
      message: "End of the deck",
      detail: offerUnread ? `${unreadCount} still to learn` : "Starting again from the top",
      action: offerUnread
        ? { label: "Study those", onClick: () => onSelectCategory(activeCategory, UNREAD_TAG_ID) }
        : undefined,
      duration: 5000,
      yields: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lapCount]);

  const activeTagName = tagLabel(activeTag, tags);

  return (
    <div className="relative flex flex-1 min-h-0">
      {isSidebarOpen && (
        <div
          aria-hidden="true"
          onClick={onRequestCloseSidebar}
          className="fade-in fixed inset-0 z-30 bg-black/50 md:hidden"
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
        className="flex-1 min-w-0 flex flex-col items-center px-4 sm:px-6 py-3 sm:py-6 overflow-y-auto overflow-x-hidden"
        style={{ touchAction: "pan-y" }}
        onClick={(e) => {
          // After a mouse click, Space should flip the card again, not
          // press the clicked button a second time.
          if (e.detail > 0) e.target.closest("button")?.blur();
        }}
      >
        {/* Fills the page so the card can take whatever height is left
            over, which keeps the buttons on screen on any phone. */}
        <div className="w-full max-w-lg min-h-full flex flex-col justify-center">
          {/* Deck bar */}
          <div className="flex items-center justify-between gap-2 mb-2 sm:mb-4">
            <button
              type="button"
              data-tour="deck"
              onClick={onOpenSidebar}
              className="min-w-0 px-2.5 py-1.5 -ml-2.5 rounded-sm text-left hover:bg-ink/[0.05] md:pointer-events-none"
              aria-label={`Current deck: ${activeCategory}, ${activeTagName}. Change deck`}
            >
              <span className="flex items-center gap-1.5">
                <span className="font-display font-semibold text-lg leading-tight text-ink truncate">
                  {activeCategory}
                </span>
                <ChevronDown size={17} className="flex-shrink-0 text-ink/60 md:hidden" />
              </span>
              <span className="block text-xs text-ink/65 truncate">
                {activeTag !== "all" && <span className="text-ink/80 font-medium">{activeTagName} · </span>}
                {learnedCount} of {counts.all} learned
              </span>
            </button>

            <div className="flex items-center gap-1.5 flex-shrink-0" data-tour="modes">
              <ToggleChip
                Icon={Shuffle}
                label="Shuffle"
                active={shuffleMode}
                onClick={() => {
                  onUpdateSetting("shuffleMode", !shuffleMode);
                  toast({ message: shuffleMode ? "Shuffle off" : "Shuffle on" });
                }}
              />
              <ToggleChip
                Icon={Repeat}
                label="Reverse"
                active={reverseMode}
                onClick={() => {
                  onUpdateSetting("reverseFlashcardMode", !reverseMode);
                  toast({ message: reverseMode ? "Showing the word first" : "Showing the meaning first" });
                }}
              />
            </div>
          </div>

          <Flashcard
            card={currentCard}
            tags={tags}
            position={`${currentIndex + 1} / ${deckLength}`}
            isRevealed={isRevealed}
            onToggleReveal={onToggleReveal}
            onToggleTag={onToggleTag}
            reverseMode={reverseMode}
            direction={direction}
            dragOffset={dragOffset}
            canSpeak={canSpeak}
            onSpeak={onSpeak}
            onEdit={onEditCard}
            emptyState={
              <EmptyDeck
                category={activeCategory}
                isUnread={activeTag === UNREAD_TAG_ID}
                tagName={activeTagName}
                onShowAll={() => onSelectCategory(activeCategory, "all")}
              />
            }
          />
          {currentCard && (
            <DeckControls
              card={currentCard}
              tags={tags}
              deckLength={deckLength}
              onMark={onMark}
              onPrevious={onPrevious}
              onNext={onNext}
            />
          )}
          {currentCard && (
            <p className="hidden lg:block text-center text-xs text-ink/60 mt-5">
              <Kbd>Space</Kbd> flip &nbsp; <Kbd>←</Kbd> <Kbd>→</Kbd> move &nbsp; <Kbd>L</Kbd>{" "}
              {tagLabel("difficult", tags)} &nbsp; <Kbd>G</Kbd> {tagLabel("done", tags)}
              {canSpeak && (
                <>
                  {" "}
                  &nbsp; <Kbd>P</Kbd> listen
                </>
              )}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

/** Nothing in this view: either everything is learned, or the tag is unused. */
function EmptyDeck({ category, isUnread, tagName, onShowAll }) {
  const Icon = isUnread ? PartyPopper : Layers;
  return (
    <div className="flex flex-col items-center justify-center flex-1 min-h-[16rem] max-h-[27rem] rounded-card border-2 border-dashed border-rule px-6 text-center">
      <span
        className={`flex items-center justify-center w-14 h-14 rounded-full mb-3 ${
          isUnread ? "bg-sage/15 text-sage" : "bg-ink/[0.06] text-ink/65"
        }`}
      >
        <Icon size={26} />
      </span>
      <p className="font-display font-semibold text-xl text-ink">
        {isUnread ? "All learned!" : `No ${tagName} cards yet`}
      </p>
      <p className="text-sm text-ink/65 mt-1 mb-4">
        {isUnread
          ? `You've marked every card in ${category} as done.`
          : `Tap “${tagName}” under a card and it will show up here.`}
      </p>
      <button type="button" onClick={onShowAll} className="btn btn-outline">
        {isUnread ? "Review them again" : `Show all of ${category}`}
      </button>
    </div>
  );
}

function ToggleChip({ Icon, label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`flex items-center justify-center gap-1.5 h-10 min-w-[40px] sm:px-3 rounded-full text-xs font-medium transition-colors ${
        active
          ? "bg-ink/10 text-ink"
          : "text-ink/70 hover:bg-ink/[0.05] hover:text-ink"
      }`}
    >
      <Icon size={15} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function Kbd({ children }) {
  return (
    <kbd className="inline-block font-mono text-[11px] leading-none px-1.5 py-1 border border-rule/70 rounded-[5px] text-ink/70">
      {children}
    </kbd>
  );
}
