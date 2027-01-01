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
 *  "add-words"   — ImportPanel: paste or load a word list.
 *  "add-words/ready" — ReadyWordsPage: pick from the ready-made words.
 *  "manage"      — ManagePage: search, edit and reorganize words.
 *                  Available even with zero cards, unlike "/".
 *
 * Two pages have no navigation around them, because they come first on a new
 * device: "welcome" (create an account, sign in, or neither) and "language"
 * (what to learn).
 *
 * WordEditorSheet (add/edit one word) is opened from all three pages,
 * so it's rendered here, next to the routes.
 *
 * DuplicateReviewPanel and SettingsPanel are NOT routes: they're
 * transient overlays that can appear regardless of which route is
 * active (a duplicate check can be triggered from either ImportPanel
 * or a Settings backup-restore), so Layout renders them as siblings of
 * <Outlet /> rather than as routes themselves.
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";

import Layout from "./components/Layout/Layout";
import HomeView from "./components/HomeView";
import ImportPanel from "./components/ImportPanel";
import LanguagePage from "./components/LanguagePage";
import ReadyWordsPage from "./components/ReadyWordsPage";
import WelcomePage from "./components/WelcomePage";
import ManagePage from "./components/ManagePage";
import WordEditorSheet from "./components/WordEditorSheet";
import ChooseWordsSheet from "./components/ChooseWordsSheet";
import Tour, { TOURS } from "./components/Tour";
import { useToast } from "./components/ui/Toast";

import { useFlashcards } from "./hooks/useFlashcards";
import { useDeckNavigation } from "./hooks/useDeckNavigation";
import { useCloudSync } from "./hooks/useCloudSync";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { dismissTop } from "./hooks/useDismiss";
import {
  getCategoryList,
  getActiveDeck,
  getTagCounts,
  filterByTag,
  getExclusiveTagsFor,
  ALL_WORDS_CATEGORY,
  UNREAD_TAG_ID,
} from "./utils/categoryTree";
import { isSpeechSupported, speak, VOICE_LOADING } from "./utils/speech";
import { findLanguage, readReadyId } from "../shared/readyWords";
import { loadCards, loadPosition, savePosition } from "./utils/storage";
import { applyTheme } from "./utils/theme";
import { hapticTap, onBackButton } from "./utils/native";

/**
 * Where to open the study view on load. A link with ?deck=&tag=&card=
 * wins (like a YouTube "&t=55s" link); otherwise the last saved
 * position from localStorage. Anything that no longer exists (a
 * category merged away, a deleted tag) falls back to All Words / All.
 */
function readInitialPosition(search, cards, tags) {
  const params = new URLSearchParams(search);
  const fromUrl =
    params.has("deck") || params.has("card")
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
    addReadyCards,
    restoreCards,
    checkForDuplicates,
    toggleTag,
    updateCard,
    updateSetting,
    resetAll,
    replaceDeck,
    addCard,
    updateCards,
    mergeCategory,
    deleteCards,
    insertCards,
    addCustomTag,
    renameTag,
    deleteCustomTag,
    insertTag,
    saveFormatProfile,
    deleteFormatProfile,
    recordView,
    clearHistory,
  } = useFlashcards();

  const cloud = useCloudSync({ cards, tags, formatProfiles }, replaceDeck);

  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  // react-router strips the router's basename (see main.jsx) before
  // handing us `pathname`, so these comparisons stay simple regardless
  // of the "/vocab_draw" prefix actually shown in the browser's URL bar.

  // Read once on first render: the URL / saved position to resume from.
  const [initialPosition] = useState(() => readInitialPosition(window.location.search, cards, tags));
  const [activeCategory, setActiveCategory] = useState(initialPosition.deck);
  const [activeTag, setActiveTag] = useState(initialPosition.tag);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // What WordEditorSheet is showing; null when closed. `key` makes each
  // opening a fresh form.
  const [editor, setEditor] = useState(null);

  useEffect(() => applyTheme(settings.theme), [settings.theme]);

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
    [cards, activeCategory, activeTag],
  );

  // The deck on screen may stop existing: its category was emptied, or its
  // tag deleted, here or on another device.
  const hasCategory = categories.includes(activeCategory);
  const hasTag = ["all", UNREAD_TAG_ID].includes(activeTag) || tags.some((t) => t.id === activeTag);
  useEffect(() => {
    if (!hasCategory) setActiveCategory(ALL_WORDS_CATEGORY);
    if (!hasTag) setActiveTag("all");
  }, [hasCategory, hasTag]);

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
    goToCard,
    toggleReveal,
  } = useDeckNavigation(
    activeDeck,
    deckKey,
    settings.shuffleMode,
    settings.resetMeaningOnNavigation,
    initialPosition.card,
  );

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
    if (!currentCard) return;
    toggleTag(currentCard.id, tagId);
    // Taking off the tag this deck is filtered by makes the card disappear.
    if (tagId === activeTag) {
      const label = tags.find((t) => t.id === tagId)?.label;
      toast({ message: `“${currentCard.word}” is no longer ${label}`, action: undoTags(currentCard) });
    }
  };

  // The view as of the latest render, for Undo handlers that run later.
  const viewRef = useRef(null);
  viewRef.current = { category: activeCategory, tag: activeTag };

  /**
   * Marks the card "done" or "difficult" and moves on, flipped or not. The
   * two replace each other, so the deck list's filters double as review
   * piles. On a card that already has the mark, it takes it off and stays.
   */
  const handleMark = (tagId) => {
    if (!currentCard) return;
    const card = currentCard;
    const previous = card.statuses || [];
    const isRemoving = previous.includes(tagId);
    const replaced = ["done", "difficult", ...getExclusiveTagsFor(tagId)];
    const statuses = isRemoving
      ? previous.filter((id) => id !== tagId)
      : [...previous.filter((id) => !replaced.includes(id)), tagId];

    hapticTap();
    updateCard(card.id, { statuses });
    // If the new tags drop the card from this view (Done while studying
    // Unread), the next card takes its place without navigating.
    const staysInView = filterByTag([{ ...card, statuses }], activeTag).length > 0;
    if (staysInView && !isRemoving) goNext();

    const tagName = tags.find((t) => t.id === tagId)?.label;
    toast({
      message: isRemoving ? `“${card.word}” is no longer ${tagName}` : `“${card.word}” marked ${tagName}`,
      action: undoTags(card),
    });
  };

  /** Puts a card's tags back, and the card itself if it's in the deck on screen. */
  const undoTags = (card) => ({
    label: "Undo",
    onClick: () => {
      updateCard(card.id, { statuses: card.statuses || [] });
      const { category, tag } = viewRef.current;
      if (getActiveDeck([card], category, tag).length > 0) goToCard(card.id);
    },
  });

  const openEditor = (next) => setEditor({ ...next, key: Date.now() });
  const openAddWord = (category) => openEditor({ mode: "add", initial: { category } });
  const openEditCard = (card) => openEditor({ mode: "edit", card });

  // ---- Changes to several words at once. All of them can be undone. ----

  const plural = (n) => `${n} word${n === 1 ? "" : "s"}`;

  /** Restores one field of the given cards to what it is right now. */
  const undoField = (field, ids) => {
    const before = new Map(cards.filter((c) => ids.includes(c.id)).map((c) => [c.id, c[field]]));
    return { label: "Undo", onClick: () => updateCards(ids, (c) => ({ [field]: before.get(c.id) })) };
  };

  const handleMoveCards = (cardIds, category) => {
    const ids = cards.filter((c) => cardIds.includes(c.id) && c.category !== category).map((c) => c.id);
    if (ids.length === 0) return;
    updateCards(ids, () => ({ category }));
    toast({ message: `Moved ${plural(ids.length)}`, detail: `to ${category}`, action: undoField("category", ids) });
  };

  const handleTagCards = (cardIds, tagId, on) => {
    const dropped = on ? [tagId, ...getExclusiveTagsFor(tagId)] : [tagId];
    updateCards(cardIds, (c) => {
      const kept = (c.statuses || []).filter((id) => !dropped.includes(id));
      return { statuses: on ? [...kept, tagId] : kept };
    });
    const label = tags.find((t) => t.id === tagId)?.label;
    toast({
      message: `${on ? "Tagged" : "Untagged"} ${plural(cardIds.length)}: ${label}`,
      action: undoField("statuses", cardIds),
    });
  };

  const handleDeleteCards = (cardIds) => {
    const ids = new Set(cardIds);
    const entries = cards.map((card, index) => ({ card, index })).filter(({ card }) => ids.has(card.id));
    deleteCards(cardIds);
    toast({
      message: entries.length === 1 ? `Deleted “${entries[0].card.word}”` : `Deleted ${plural(entries.length)}`,
      action: { label: "Undo", onClick: () => insertCards(entries) },
    });
  };

  /** Renames a category, or merges it into one that exists. */
  const handleMergeCategory = (from, to) => {
    const ids = cards.filter((c) => c.category === from).map((c) => c.id);
    const isMerge = categories.includes(to);
    mergeCategory(from, to);
    if (activeCategory === from) setActiveCategory(to);
    toast({
      message: isMerge ? `Moved ${plural(ids.length)}` : "Category renamed",
      detail: `to ${to}`,
      action: undoField("category", ids),
    });
  };

  const handleAddTag = (label) => {
    if (!addCustomTag(label)) toast({ message: `You already have a tag like “${label}”` });
  };

  const handleDeleteTag = (tagId) => {
    const index = tags.findIndex((t) => t.id === tagId);
    const tag = tags[index];
    const ids = cards.filter((c) => c.statuses?.includes(tagId)).map((c) => c.id);
    const undoCards = undoField("statuses", ids);
    deleteCustomTag(tagId);
    toast({
      message: `Deleted the tag “${tag.label}”`,
      action: {
        label: "Undo",
        onClick: () => {
          insertTag(tag, index);
          undoCards.onClick();
        },
      },
    });
  };

  const handleSaveWord = (fields) => {
    if (editor.mode === "edit") {
      const { word, meaning, example, exampleMeaning, category } = editor.card;
      updateCard(editor.card.id, { ...fields, category: fields.category || "General" });
      toast({
        message: "Changes saved",
        action: {
          label: "Undo",
          onClick: () => updateCard(editor.card.id, { word, meaning, example, exampleMeaning, category }),
        },
      });
    } else {
      const id = addCard(fields);
      toast({ message: `Added “${fields.word}”`, action: { label: "Undo", onClick: () => deleteCards([id]) } });
    }
  };

  const handleDeleteWord = (card) => {
    setEditor(null);
    handleDeleteCards([card.id]);
  };

  /** Jumps to one card in the study view, from Settings' history. */
  const handleOpenCard = (cardId) => {
    setIsSettingsOpen(false);
    setActiveCategory(ALL_WORDS_CATEGORY);
    setActiveTag("all");
    goToCard(cardId);
    // Already home: the position effect keeps the URL in step by itself.
    if (!isHomeRoute) navigate("/");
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
    const ready = readReadyId(currentCard.id);
    const onLoading = () => toast(VOICE_LOADING);
    if (ready) speak(currentCard.word.replace(/\(.*?\)/g, "").trim(), findLanguage(ready.learn).speech, onLoading);
    else speak(currentCard.word, settings.speechLang, onLoading);
  }, [currentCard, settings.reverseFlashcardMode, settings.speechLang, isRevealed, toast]);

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
    const commit = mode === "restore" ? restoreCards : hasExistingCards ? addCards : importCards;
    const ids = commit(cardsToCommit);
    setActiveCategory(ALL_WORDS_CATEGORY);
    setActiveTag("all");
    navigate("/");
    const count = cardsToCommit.length;
    toast({
      message: `Added ${count} word${count === 1 ? "" : "s"}`,
      duration: 8000,
      action: count > 0 ? { label: "Undo", onClick: () => deleteCards(ids) } : undefined,
    });
  };

  const handleAddReadyCards = (newCards) => {
    const ids = addReadyCards(newCards);
    const isOneTopic = newCards.every((c) => c.category === newCards[0].category);
    setActiveCategory(isOneTopic ? newCards[0].category : ALL_WORDS_CATEGORY);
    setActiveTag("all");
    navigate("/");
    toast({
      message: `Added ${plural(ids.length)}`,
      duration: 8000,
      action: { label: "Undo", onClick: () => deleteCards(ids) },
    });
  };

  // ---- The first pages on a new device ----------------------------------

  const learnLanguage = findLanguage(settings.learnLang);
  const isFirstVisit = !settings.welcomed && !hasExistingCards && !cloud.email;
  const emptyPage = learnLanguage ? "/add-words/ready" : "/add-words";

  // Whoever already has words or an account never needs the first page.
  useEffect(() => {
    if (!settings.welcomed && (hasExistingCards || cloud.email)) updateSetting("welcomed", true);
  }, [settings.welcomed, hasExistingCards, cloud.email, updateSetting]);

  /** Signed in on the first page: get the account's words before going on. */
  const handleWelcomeSignedIn = async () => {
    await cloud.syncNow().catch(() => {}); // tried again later by itself
    navigate(loadCards().length > 0 ? "/" : "/language", { replace: true });
  };

  const handleChooseLanguages = ({ speakLang, learnLang }) => {
    updateSetting("speakLang", speakLang);
    updateSetting("learnLang", learnLang);
    if (location.state?.isChange) navigate(-1);
    else navigate("/add-words/ready", { replace: true });
  };

  /** After going back to an earlier copy. */
  const handleCloudRestored = (undo) => {
    setIsSettingsOpen(false);
    setPendingImport(null);
    setActiveCategory(ALL_WORDS_CATEGORY);
    setActiveTag("all");
    navigate("/");
    toast({ message: "Copy restored", duration: 8000, action: { label: "Undo", onClick: undo } });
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
    onMark: handleMark,
    enabled: isHomeRoute && hasExistingCards && !showDuplicateReview,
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

  // Android's back button: close what's on top, else return to the study
  // view, else leave the app. (Escape is handled in useDismiss.)
  useEffect(
    () =>
      onBackButton(() => {
        if (dismissTop()) return true;
        if (showDuplicateReview) {
          setPendingImport(null);
          return true;
        }
        if (["/language", "/add-words/ready"].includes(location.pathname) && window.history.state?.idx > 0) {
          navigate(-1);
          return true;
        }
        if (!isHomeRoute && hasExistingCards) {
          navigate("/");
          return true;
        }
        return false;
      }),
    [showDuplicateReview, isHomeRoute, hasExistingCards, location.pathname, navigate],
  );

  // Each page shows its tour once, when nothing else is on top of it.
  const tourPage = { "/": hasExistingCards && "study", "/add-words": "add", "/manage": hasExistingCards && "manage" }[
    location.pathname
  ];
  const toursSeen = settings.toursSeen;
  const showTour =
    !!tourPage && !toursSeen.includes(tourPage) && !isSettingsOpen && !isSidebarOpen && !showDuplicateReview && !editor;

  const realCategories = categories.filter((c) => c !== ALL_WORDS_CATEGORY);

  const firstPages = ["/welcome", "/language"];
  if (isFirstVisit && !firstPages.includes(location.pathname)) {
    return <Navigate to={cloud.available ? "/welcome" : "/language"} replace />;
  }

  return (
    <>
      <Routes>
        <Route
          path="/welcome"
          element={
            <WelcomePage
              cloud={cloud}
              onSignedIn={handleWelcomeSignedIn}
              onContinue={() => {
                updateSetting("welcomed", true);
                navigate("/language");
              }}
            />
          }
        />
        <Route
          path="/language"
          element={
            <LanguagePage
              speakLang={settings.speakLang}
              learnLang={settings.learnLang}
              onBack={window.history.state?.idx > 0 ? () => navigate(-1) : undefined}
              onSkip={
                hasExistingCards
                  ? undefined
                  : () => {
                      updateSetting("welcomed", true);
                      navigate("/add-words", { replace: true });
                    }
              }
              onChoose={(languages) => {
                updateSetting("welcomed", true);
                handleChooseLanguages(languages);
              }}
            />
          }
        />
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
              onResetData={async () => {
                // Signed out first, so the account keeps its words.
                if (cloud.email) await cloud.signOut();
                resetAll();
                setIsSettingsOpen(false);
                navigate("/welcome");
              }}
              cards={cards}
              categories={categories}
              tags={tags}
              history={history}
              onClearHistory={clearHistory}
              onReplayTour={() => {
                setIsSettingsOpen(false);
                updateSetting("toursSeen", []);
                navigate(hasExistingCards ? "/" : "/add-words");
              }}
              onOpenCard={handleOpenCard}
              onRestoreBackup={(restoredCards) => {
                setIsSettingsOpen(false);
                handleIncomingCards(restoredCards, "restore");
              }}
              cloud={cloud}
              onCloudRestored={handleCloudRestored}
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
                  onMergeCategory={handleMergeCategory}
                  onAddTag={handleAddTag}
                  onRenameTag={renameTag}
                  onDeleteTag={handleDeleteTag}
                  currentCard={currentCard}
                  isRevealed={isRevealed}
                  onToggleReveal={toggleReveal}
                  onToggleTag={handleToggleTag}
                  onMark={handleMark}
                  onEditCard={() => openEditCard(currentCard)}
                  currentIndex={currentIndex}
                  deckLength={deckLength}
                  direction={direction}
                  lapCount={lapCount}
                  onPrevious={goPrevious}
                  onNext={goNext}
                  reverseMode={settings.reverseFlashcardMode}
                  shuffleMode={settings.shuffleMode}
                  onUpdateSetting={updateSetting}
                  canSpeak={canSpeak}
                  onSpeak={handleSpeak}
                />
              ) : (
                <Navigate to={emptyPage} replace />
              )
            }
          />
          <Route
            path="add-words"
            element={
              <ImportPanel
                categories={realCategories}
                formatProfiles={formatProfiles}
                onSaveFormatProfile={saveFormatProfile}
                onDeleteFormatProfile={deleteFormatProfile}
                onImport={(newCards) => handleIncomingCards(newCards, "import")}
                onAddSingleWord={() => openAddWord("")}
                onOpenReadyWords={() => navigate("/add-words/ready")}
                onRestoreFromCloud={
                  cloud.available && !hasExistingCards ? () => setIsSettingsOpen(true) : undefined
                }
              />
            }
          />
          <Route
            path="add-words/ready"
            element={
              learnLanguage ? (
                <ReadyWordsPage
                  key={`${settings.learnLang}-${settings.speakLang}`}
                  learnLang={settings.learnLang}
                  speakLang={settings.speakLang}
                  cards={cards}
                  onChangeLanguage={() => navigate("/language", { state: { isChange: true } })}
                  onBack={() => navigate("/add-words")}
                  onAdd={handleAddReadyCards}
                />
              ) : (
                <Navigate to="/language" replace />
              )
            }
          />
          <Route
            path="manage"
            element={
              <ManagePage
                cards={cards}
                tags={tags}
                onAddWord={openAddWord}
                onEditCard={openEditCard}
                onMoveCards={handleMoveCards}
                onTagCards={handleTagCards}
                onDeleteCards={handleDeleteCards}
                onMergeCategory={handleMergeCategory}
              />
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <WordEditorSheet
        editor={editor}
        cards={cards}
        categories={realCategories}
        onSave={handleSaveWord}
        onDelete={handleDeleteWord}
        onDuplicate={(card) => openEditor({ mode: "add", initial: card })}
        onClose={() => setEditor(null)}
      />
      <ChooseWordsSheet cloud={cloud} />
      {showTour && (
        <Tour
          key={tourPage}
          page={tourPage}
          onDone={() => updateSetting("toursSeen", [...toursSeen, tourPage])}
          onSkip={() => updateSetting("toursSeen", Object.keys(TOURS))}
        />
      )}
    </>
  );
}
