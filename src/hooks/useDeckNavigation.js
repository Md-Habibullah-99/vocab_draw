/**
 * useDeckNavigation.js
 * ---------------------
 * Manages navigation through the *currently active deck* (the filtered
 * list of cards for the selected category + status). This is kept
 * separate from useFlashcards because it's view-state (which card am I
 * looking at) rather than data-state (what are the cards), and it needs
 * to reset/reshuffle whenever the active deck itself changes.
 *
 * Responsibilities:
 *  - Tracks the current index within the deck.
 *  - Tracks whether the current card's meaning is revealed.
 *  - Applies shuffle mode (Fisher-Yates) when settings.shuffleMode is on,
 *    re-shuffling whenever the underlying deck identity changes.
 *  - Resets the reveal state on navigation when
 *    settings.resetMeaningOnNavigation is enabled; otherwise carries the
 *    reveal state forward as the brief specifies.
 */

import { useState, useEffect, useMemo, useRef, useCallback } from "react";

function shuffleArray(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * @param {Array} deckCards - the filtered cards for the active category/status
 * @param {string} deckKey - a string identifying the active deck (e.g. "All Words::difficult")
 *                           used to detect when the user switched views, so we can
 *                           reset position and reshuffle.
 * @param {boolean} shuffleMode
 * @param {boolean} resetMeaningOnNavigation
 * @param {string|null} [initialCardId] - card to open on first load (restored
 *   position from the URL or localStorage). Used once; if that card isn't in
 *   the deck any more, the deck simply starts at its first card.
 */
export function useDeckNavigation(
  deckCards,
  deckKey,
  shuffleMode,
  resetMeaningOnNavigation,
  initialCardId = null
) {
  const [orderedIds, setOrderedIds] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isRevealed, setIsRevealed] = useState(false);
  // Which way the last move went ("next" | "previous"), so the card can
  // slide in from the matching side, plus a counter that bumps every
  // time the learner wraps from the last card back to the first — the
  // study view uses it to say "deck complete" instead of looping silently.
  const [direction, setDirection] = useState("next");
  const [lapCount, setLapCount] = useState(0);
  const previousDeckKey = useRef(null);
  const pendingInitialCardId = useRef(initialCardId);

  // Mirrors of the latest order/index, readable inside the effect below
  // without making it re-run on every navigation.
  const orderedIdsRef = useRef([]);
  const currentIdRef = useRef(null);
  const previousShuffleMode = useRef(shuffleMode);
  orderedIdsRef.current = orderedIds;
  currentIdRef.current = orderedIds[currentIndex] ?? null;

  // Recompute the order whenever the *selected view* changes (different
  // category/tag), the set of cards in it changes (e.g. a card was just
  // tagged into or out of this filter), or shuffle is toggled.
  //  - New view: fresh order, start at the first card — or at the saved
  //    card on first load (see initialCardId).
  //  - Same view, cards came or went: keep the existing order (no
  //    surprise reshuffle) and stay on the same card. If the current
  //    card itself left (marked Done while studying "Unread"), the next
  //    one moves into its place.
  //  - Shuffle toggled: new order, but stay on the card you're looking at.
  useEffect(() => {
    const ids = deckCards.map((c) => c.id);

    if (ids.length === 0) {
      setOrderedIds([]);
      setCurrentIndex(0);
      setIsRevealed(false);
      previousDeckKey.current = deckKey;
      previousShuffleMode.current = shuffleMode;
      return;
    }

    const isNewView = previousDeckKey.current !== deckKey;
    const shuffleChanged = previousShuffleMode.current !== shuffleMode;
    previousDeckKey.current = deckKey;
    previousShuffleMode.current = shuffleMode;

    let nextOrder;
    if (isNewView || shuffleChanged) {
      nextOrder = shuffleMode ? shuffleArray(ids) : ids;
    } else {
      const idSet = new Set(ids);
      const kept = orderedIdsRef.current.filter((id) => idSet.has(id));
      const keptSet = new Set(kept);
      const added = ids.filter((id) => !keptSet.has(id));
      nextOrder = [...kept, ...(shuffleMode ? shuffleArray(added) : added)];
      // Unshuffled decks follow the cards' natural order (e.g. a card
      // re-entering "Unread" goes back to where it belongs).
      if (!shuffleMode) nextOrder = ids;
    }
    setOrderedIds(nextOrder);
    // Keep the refs current right away too (React's dev-mode double
    // effect run happens before the next render would update them).
    orderedIdsRef.current = nextOrder;
    const moveTo = (index) => {
      setCurrentIndex(index);
      currentIdRef.current = nextOrder[index] ?? null;
    };

    if (pendingInitialCardId.current) {
      // First load with a saved position: open that card. Looked up by
      // id, so it works with shuffle too.
      const restoredIndex = nextOrder.indexOf(pendingInitialCardId.current);
      pendingInitialCardId.current = null;
      moveTo(Math.max(restoredIndex, 0));
      setIsRevealed(false);
      return;
    }

    if (isNewView) {
      moveTo(0);
      setIsRevealed(false);
      return;
    }

    const stayIndex = nextOrder.indexOf(currentIdRef.current);
    if (stayIndex !== -1) {
      moveTo(stayIndex);
    } else {
      // The current card left this view: whatever now sits at the same
      // position takes its place (clamped to the end of the deck).
      moveTo(Math.max(Math.min(currentIndex, nextOrder.length - 1), 0));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckKey, deckCards.map((c) => c.id).join("|"), shuffleMode]);

  const cardsById = useMemo(() => {
    const map = new Map();
    for (const c of deckCards) map.set(c.id, c);
    return map;
  }, [deckCards]);

  const currentCard = orderedIds.length
    ? cardsById.get(orderedIds[currentIndex])
    : null;

  // Next/Previous read the order and current card from refs, which are
  // always up to date, rather than from this render's state. A key
  // pressed in the instant after switching decks (before React has
  // re-rendered) would otherwise act on the old deck's position.
  const step = useCallback(
    (delta) => {
      const order = orderedIdsRef.current;
      if (order.length === 0) return;
      const from = Math.max(order.indexOf(currentIdRef.current), 0);
      if (delta > 0 && order.length > 1 && from === order.length - 1) {
        setLapCount((n) => n + 1);
      }
      const to = (from + delta + order.length) % order.length;
      currentIdRef.current = order[to];
      setDirection(delta > 0 ? "next" : "previous");
      setCurrentIndex(to);
      if (resetMeaningOnNavigation) setIsRevealed(false);
    },
    [resetMeaningOnNavigation]
  );

  const goNext = useCallback(() => step(1), [step]);
  const goPrevious = useCallback(() => step(-1), [step]);

  /**
   * Open a specific card. If it isn't in the deck yet (the caller is
   * switching decks, or undoing a tag change that removed it), it opens
   * as soon as the deck updates.
   */
  const goToCard = useCallback((cardId) => {
    const index = orderedIdsRef.current.indexOf(cardId);
    if (index === -1) {
      pendingInitialCardId.current = cardId;
      return;
    }
    setDirection("previous");
    currentIdRef.current = cardId;
    setCurrentIndex(index);
    setIsRevealed(false);
  }, []);

  // With "reset meaning on navigation" on, a reveal belongs to the
  // card that was flipped. Whenever a different card takes its place,
  // that card starts hidden. This covers Next/Previous, and also the
  // card dropping out of the current filter (e.g. marking it Done while
  // studying "Unread"): the next card slides into the same position
  // without any navigation call. Deriving it during render, instead of
  // resetting in an effect, means the new card's answer never shows,
  // not even for a single frame.
  const [revealedCardId, setRevealedCardId] = useState(null);
  const currentId = currentCard ? currentCard.id : null;
  const effectiveRevealed = resetMeaningOnNavigation
    ? isRevealed && revealedCardId === currentId
    : isRevealed;

  const toggleReveal = useCallback(() => {
    setIsRevealed(!effectiveRevealed);
    setRevealedCardId(currentId);
  }, [effectiveRevealed, currentId]);

  return {
    currentCard,
    currentIndex,
    deckLength: orderedIds.length,
    isRevealed: effectiveRevealed,
    direction,
    lapCount,
    goNext,
    goPrevious,
    goToCard,
    toggleReveal,
  };
}
