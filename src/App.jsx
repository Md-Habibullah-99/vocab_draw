/**
 * App.jsx
 * --------
 * The central routing hub. Deliberately thin on markup: all page
 * chrome (header/nav, Settings drawer, duplicate-review overlay) lives
 * in components/Layout/Layout.jsx, and all persistence/marking logic
 * lives in hooks/useFlashcards.js, hooks/useDeckNavigation.js, and
 * utils/categoryTree.js. This file's job is to own that shared state,
 * wire it into <Layout> and the routed pages below it, and register
 * the global keyboard shortcuts (Space to flip, arrows to navigate).
 *
 * ROUTES (all nested under the shared <Layout>)
 * -----------------------------------------------
 *  index ("/")   — Home: Sidebar + Flashcard + DeckControls. Redirects
 *                  to "add-words" if there are no cards yet (nothing
 *                  to show). With the router's basename set to
 *                  "/vocab_draw" (see main.jsx), this resolves to the
 *                  "/vocab_draw" URL.
 *  "add-words"   — ImportPanel, with a "Back to flashcards" button so
 *                  a learner who opened it by mistake (or just changed
 *                  their mind) can always get back to "/" without
 *                  getting stuck — see ImportPanel's onCancel prop.
 *  "manage"      — ManagePage: add a single word via a dedicated form,
 *                  drag a word onto a different category to move just
 *                  that card, or drag a category's header onto another
 *                  category to merge them (same interaction as the
 *                  Sidebar, via useCategoryMergeDrag). Available even
 *                  with zero existing cards, unlike "/".
 *
 * DuplicateReviewPanel and SettingsPanel are NOT routes: they're
 * transient overlays that can appear regardless of which route is
 * active (a duplicate check can be triggered from either ImportPanel
 * or a Settings backup-restore), so Layout renders them as siblings of
 * <Outlet /> rather than as routes themselves.
 */

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";

import Layout from "./components/Layout/Layout";
import HomeView from "./components/HomeView";
import ImportPanel from "./components/ImportPanel";
import ManagePage from "./components/ManagePage";

import { useFlashcards } from "./hooks/useFlashcards";
import { useDeckNavigation } from "./hooks/useDeckNavigation";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import {
  getCategoryList,
  getActiveDeck,
  getTagCounts,
  ALL_WORDS_CATEGORY,
  UNREAD_TAG_ID,
} from "./utils/categoryTree";
import { isSpeechSupported, speak } from "./utils/speech";
import { loadPosition, savePosition } from "./utils/storage";

/**
 * Where to open the study view on load. A link with ?deck=&tag=&card=
 * wins (like a YouTube "&t=55s" link); otherwise the last saved
 * position from localStorage. Anything that no longer exists (a
 * category merged away, a deleted tag) falls back to All Words / All.
 */
function readInitialPosition(search, cards, tags) {
  const params = new URLSearchParams(search);
  const fromUrl = params.has("deck") || params.has("card")
    ? { deck: params.get("deck"), tag: params.get("tag"), card: params.get("card") }
    : null;
  const saved = fromUrl || loadPosition() || {};

  const categories = getCategoryList(cards);
  const deck = categories.includes(saved.deck) ? saved.deck : ALL_WORDS_CATEGORY;
  const validTags = new Set(["all", UNREAD_TAG_ID, ...tags.map((t) => t.id)]);
  const tag = validTags.has(saved.tag) ? saved.tag : "all";
  const card = cards.some((c) => c.id === saved.card) ? saved.card : null;
  return { deck, tag, card };
}

export default function App() {
  const {
    cards,
    settings,
    tags,
    formatProfiles,
    history,
    importCards,
    addCards,
    restoreCards,
    checkForDuplicates,
    toggleTag,
    updateCard,
    updateSetting,
    resetAll,
    addCard,
    moveCardToCategory,
    copyCard,
    mergeCategory,
    deleteCategoryCards,
    deleteCard,
    addCustomTag,
    renameTag,
    deleteCustomTag,
    saveFormatProfile,
    deleteFormatProfile,
    recordView,
    clearHistory,
  } = useFlashcards();

  const navigate = useNavigate();
  const location = useLocation();
  // react-router strips the router's basename (see main.jsx) before
  // handing us `pathname`, so these comparisons stay simple regardless
  // of the "/vocab_draw" prefix actually shown in the browser's URL bar.

  // Read once on first render: the URL / saved position to resume from.
  const [initialPosition] = useState(() =>
    readInitialPosition(window.location.search, cards, tags)
  );
  const [activeCategory, setActiveCategory] = useState(initialPosition.deck);
  const [activeTag, setActiveTag] = useState(initialPosition.tag);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Set whenever a parsed/restored batch has one or more duplicates
  // (by word+meaning) against the existing deck: { cards, mode }, where
  // mode is 'import' (came from ImportPanel, uses addCards/importCards
  // on confirm) or 'restore' (came from a Settings backup upload, uses
  // restoreCards on confirm so tags get re-created too). While this is
  // set, Layout shows DuplicateReviewPanel in place of the routed
  // content underneath (kept mounted, just hidden).
  const [pendingImport, setPendingImport] = useState(null);
  const showDuplicateReview = !!pendingImport;

  const isHomeRoute = location.pathname === "/";

  useEffect(() => {
    if (!isHomeRoute || showDuplicateReview) {
      setIsSidebarOpen(false);
    }
  }, [isHomeRoute, showDuplicateReview]);

  const categories = useMemo(() => getCategoryList(cards), [cards]);

  const activeDeck = useMemo(
    () => getActiveDeck(cards, activeCategory, activeTag),
    [cards, activeCategory, activeTag]
  );

  const deckKey = `${activeCategory}::${activeTag}`;

  const {
    currentCard,
    currentIndex,
    deckLength,
    isRevealed,
    direction,
    lapCount,
    goNext,
    goPrevious,
    restart,
    toggleReveal,
  } = useDeckNavigation(activeDeck, deckKey, settings.shuffleMode, settings.resetMeaningOnNavigation, initialPosition.card);

  // Log every card that becomes the active one in the deck viewer, so
  // "recently viewed" always reflects what the learner actually looked
  // at — independent of which category/tag filter they were browsing
  // through to get there. Keyed on the card's id so flipping/marking
  // the SAME card doesn't re-log it; only actually navigating to a
  // different card does.
  useEffect(() => {
    if (currentCard) recordView(currentCard);
  }, [currentCard?.id, recordView]);

  const handleSelectCategory = (category, tagId) => {
    setActiveCategory(category);
    setActiveTag(tagId);
  };

  const handleToggleTag = (tagId) => {
    if (currentCard) toggleTag(currentCard.id, tagId);
  };

  const handleToggleTagAt = (index) => {
    const tag = tags[index];
    if (tag) handleToggleTag(tag.id);
  };

  const canSpeak = !!settings.audioEnabled && isSpeechSupported();
  const handleSpeak = useCallback(() => {
    if (!currentCard) return;
    // In reverse mode the word is the answer — don't read it out early.
    if (settings.reverseFlashcardMode && !isRevealed) return;
    speak(currentCard.word, settings.speechLang);
  }, [currentCard, settings.reverseFlashcardMode, settings.speechLang, isRevealed]);

  const getCounts = (category) => getTagCounts(cards, category, tags);

  const hasExistingCards = cards.length > 0;

  /**
   * Entry point for BOTH the ImportPanel ("Add words" / first import)
   * and the Settings backup-restore upload. Runs duplicate detection
   * up front: if nothing duplicates, commit immediately (no extra
   * friction for the common case); if anything does, hold the batch in
   * `pendingImport` so Layout shows DuplicateReviewPanel and the
   * learner decides what to do BEFORE it touches state.
   */
  const handleIncomingCards = (newCards, mode) => {
    const { duplicates, unique } = checkForDuplicates(newCards);

    if (duplicates.length === 0) {
      commitCards(newCards, mode);
      return;
    }

    setPendingImport({ cards: newCards, duplicates, unique, mode });
  };

  /** Actually writes a batch of cards to state, via the right path for the mode, then returns the learner to their flashcards. */
  const commitCards = (cardsToCommit, mode) => {
    if (mode === "restore") {
      restoreCards(cardsToCommit);
    } else if (hasExistingCards) {
      addCards(cardsToCommit);
    } else {
      importCards(cardsToCommit);
    }
    setActiveCategory(ALL_WORDS_CATEGORY);
    setActiveTag("all");
    navigate("/");
  };

  const handleConfirmDuplicateReview = (skipIds) => {
    const { cards: allParsedCards, mode } = pendingImport;
    const cardsToCommit = allParsedCards.filter((c) => !skipIds.has(c.id));
    commitCards(cardsToCommit, mode);
    setPendingImport(null);
  };

  const handleCancelDuplicateReview = () => {
    setPendingImport(null);
  };

  // Keyboard shortcuts are only live while the study view (not an
  // import/settings panel) is showing, so typing in the import textarea
  // or a sidebar rename field never gets hijacked by Space/arrow keys.
  useKeyboardShortcuts({
    onFlip: toggleReveal,
    onNext: goNext,
    onPrevious: goPrevious,
    onToggleTagAt: handleToggleTagAt,
    onSpeak: canSpeak ? handleSpeak : undefined,
    enabled:
      isHomeRoute && hasExistingCards && !showDuplicateReview && !isSettingsOpen && !isSidebarOpen,
  });

  // Remember where the learner is: save it for the next visit and keep
  // the URL in step (?deck=…&tag=…&card=…), so a refresh, a reopened
  // tab, or a copied link lands on this exact card.
  const currentCardId = currentCard ? currentCard.id : null;
  useEffect(() => {
    if (!isHomeRoute || !hasExistingCards || showDuplicateReview) return;
    // The deck's order is still being set up on the first render.
    if (!currentCardId && activeDeck.length > 0) return;

    savePosition({ deck: activeCategory, tag: activeTag, card: currentCardId });

    const params = new URLSearchParams();
    params.set("deck", activeCategory);
    params.set("tag", activeTag);
    if (currentCardId) params.set("card", currentCardId);
    const search = `?${params.toString()}`;
    if (search !== location.search) {
      navigate({ pathname: "/", search }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHomeRoute, hasExistingCards, showDuplicateReview, activeCategory, activeTag, currentCardId]);

  // Escape closes whichever drawer is open (settings first, then the
  // mobile deck list) — the usual "get me out of here" key.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (isSettingsOpen) setIsSettingsOpen(false);
      else if (isSidebarOpen) setIsSidebarOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSettingsOpen, isSidebarOpen]);

  return (
    <Routes>
      <Route
        path="/"
        element={
          <Layout
            hasCards={hasExistingCards}
            isSettingsOpen={isSettingsOpen}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onCloseSettings={() => setIsSettingsOpen(false)}
            settings={settings}
            onUpdateSetting={updateSetting}
            onResetData={() => {
              resetAll();
              setIsSettingsOpen(false);
              navigate("/add-words");
            }}
            cards={cards}
            categories={categories}
            tags={tags}
            history={history}
            onClearHistory={clearHistory}
            onUpdateCard={updateCard}
            onRestoreBackup={(restoredCards) => {
              setIsSettingsOpen(false);
              handleIncomingCards(restoredCards, "restore");
            }}
            showDuplicateReview={showDuplicateReview}
            pendingImport={pendingImport}
            onConfirmDuplicateReview={handleConfirmDuplicateReview}
            onCancelDuplicateReview={handleCancelDuplicateReview}
          />
        }
      >
        <Route
          index
          element={
            hasExistingCards ? (
              <HomeView
                isSidebarOpen={isSidebarOpen}
                onOpenSidebar={() => setIsSidebarOpen(true)}
                onRequestCloseSidebar={() => setIsSidebarOpen(false)}
                categories={categories}
                activeCategory={activeCategory}
                activeTag={activeTag}
                onSelectCategory={handleSelectCategory}
                getCounts={getCounts}
                tags={tags}
                onMergeCategory={mergeCategory}
                onAddTag={addCustomTag}
                onRenameTag={renameTag}
                onDeleteTag={deleteCustomTag}
                currentCard={currentCard}
                isRevealed={isRevealed}
                onToggleReveal={toggleReveal}
                onToggleTag={handleToggleTag}
                currentIndex={currentIndex}
                deckLength={deckLength}
                direction={direction}
                lapCount={lapCount}
                onPrevious={goPrevious}
                onNext={goNext}
                onRestart={restart}
                reverseMode={settings.reverseFlashcardMode}
                shuffleMode={settings.shuffleMode}
                onUpdateSetting={updateSetting}
                canSpeak={canSpeak}
                onSpeak={handleSpeak}
              />
            ) : (
              <Navigate to="/add-words" replace />
            )
          }
        />
        <Route
          path="add-words"
          element={
            <div className="flex-1 min-h-0 overflow-y-auto">
              <ImportPanel
                formatProfiles={formatProfiles}
                onSaveFormatProfile={saveFormatProfile}
                onDeleteFormatProfile={deleteFormatProfile}
                onImport={(newCards) => handleIncomingCards(newCards, "import")}
                onCancel={hasExistingCards ? () => navigate("/") : null}
              />
            </div>
          }
        />
        <Route
          path="manage"
          element={
            <ManagePage
              cards={cards}
              onAddCard={addCard}
              onUpdateCard={updateCard}
              onMoveCardToCategory={moveCardToCategory}
              onCopyCard={copyCard}
              onMergeCategory={mergeCategory}
              onDeleteCategoryCards={deleteCategoryCards}
              onDeleteCard={deleteCard}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
