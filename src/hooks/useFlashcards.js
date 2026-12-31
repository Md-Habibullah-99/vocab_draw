/**
 * useFlashcards.js
 * -----------------
 * Central state manager for the whole app. Wrapping this in a custom
 * hook (rather than spreading useState calls across App.jsx) keeps the
 * "marking engine" — the logic that updates a card's tags and persists
 * it — plus category and tag management, in exactly one place, so
 * App.jsx reads like a layout component instead of a state-management
 * component.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import {
  loadCards,
  saveCards,
  loadSettings,
  saveSettings,
  loadTags,
  saveTags,
  loadFormatProfiles,
  saveFormatProfiles,
  loadHistory,
  saveHistory,
  clearAllData,
  newCardId,
  DECK_KEYS,
} from "../utils/storage";
import { toggleCardTag, mergeCategories, ALL_WORDS_CATEGORY } from "../utils/categoryTree";
import { findDuplicates } from "../utils/duplicates";

const HISTORY_LIMIT = 30;

export function useFlashcards() {
  // Lazy initializers so localStorage is only read once, on first mount.
  const [cards, setCards] = useState(() => loadCards());
  const [settings, setSettings] = useState(() => loadSettings());
  const [tags, setTags] = useState(() => loadTags());
  const [formatProfiles, setFormatProfiles] = useState(() => loadFormatProfiles());
  const [history, setHistory] = useState(() => loadHistory());

  // What another tab just saved: already in localStorage, and writing it
  // again could undo that tab's next change.
  const fromOtherTab = useRef(new Set());
  const saveOwn = (save, value) => {
    if (!fromOtherTab.current.delete(value)) save(value);
  };

  // Persist each piece of state any time it changes. These are the
  // single write paths — every status update, import, tag edit, or
  // category merge goes through the corresponding setter below, so one
  // effect per piece of state is enough to keep localStorage in sync.
  useEffect(() => {
    saveOwn(saveCards, cards);
  }, [cards]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveOwn(saveTags, tags);
  }, [tags]);

  useEffect(() => {
    saveOwn(saveFormatProfiles, formatProfiles);
  }, [formatProfiles]);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  /**
   * Replaces the entire deck — used when a new vocabulary text block is
   * parsed and imported. Existing progress is intentionally cleared
   * here because the imported cards are a new id space; callers that
   * want to *merge* instead of replace should do so before calling this.
   */
  const importCards = useCallback((newCards) => {
    const added = newCards.map((c) => ({ ...c, id: newCardId() }));
    setCards(added);
    return added.map((c) => c.id);
  }, []);

  /**
   * Checks `newCards` against the existing deck for duplicates (matched
   * by word+meaning only — see utils/duplicates.js) WITHOUT writing
   * anything to state yet. The caller (ImportPanel / SettingsPanel) uses
   * this to show the user what would be skipped vs added, and lets them
   * choose before actually committing via addCards/restoreCards.
   */
  const checkForDuplicates = useCallback(
    (newCards) => findDuplicates(cards, newCards),
    [cards]
  );

  /**
   * Adds newly parsed cards to the existing deck rather than replacing
   * it — used by "Add words" so importing a second vocabulary list
   * doesn't wipe progress on the first one. Every card gets a new id.
   *
   * @param {Array} newCards
   * @param {{skipDuplicateIds?: Set<string>}} [options] - if provided,
   *   any newCard whose `id` is in skipDuplicateIds is left out. This is
   *   how the duplicate-resolution UI says "add everything EXCEPT the
   *   ones I chose to skip" without needing this function to re-run
   *   duplicate detection itself.
   * @returns {string[]} the new cards' ids, for Undo
   */
  const addCards = useCallback((newCards, options = {}) => {
    const { skipDuplicateIds } = options;
    const cardsToAdd = skipDuplicateIds
      ? newCards.filter((c) => !skipDuplicateIds.has(c.id))
      : newCards;

    // Ids from the parsers restart at 1 for every list.
    const added = cardsToAdd.map((c) => ({ ...c, id: newCardId() }));
    setCards((prev) => [...prev, ...added]);
    return added.map((c) => c.id);
  }, []);

  /**
   * Adds ready-made words (shared/readyWords.js). They keep their ids: the
   * same word added on two devices is then one card.
   * @returns {string[]} the added cards' ids, for Undo
   */
  const addReadyCards = useCallback(
    (newCards) => {
      const existing = new Set(cards.map((c) => c.id));
      const added = newCards.filter((c) => !existing.has(c.id));
      setCards((prev) => [...prev, ...added]);
      return added.map((c) => c.id);
    },
    [cards],
  );

  /**
   * Restores cards from a backup file (see utils/backupImport.js).
   * Unlike addCards, this also re-creates any CUSTOM tags referenced in
   * the restored cards' `statuses` that no longer exist in the current
   * tag list (e.g. the user deleted a custom tag, then restores an
   * older backup that still references it) — otherwise those cards
   * would silently lose tags that should come back with the backup.
   * Built-in tag ids (difficult/easy/favorite/done) always exist
   * already, so this only ever adds back CUSTOM tags.
   *
   * Accepts the same `skipDuplicateIds` option as addCards.
   */
  const restoreCards = useCallback((newCards, options = {}) => {
    const { skipDuplicateIds } = options;
    const cardsToAdd = skipDuplicateIds
      ? newCards.filter((c) => !skipDuplicateIds.has(c.id))
      : newCards;

    setTags((prevTags) => {
      const existingIds = new Set(prevTags.map((t) => t.id));
      const recreated = [];
      for (const card of cardsToAdd) {
        for (const tagId of card.statuses || []) {
          if (!existingIds.has(tagId) && !recreated.some((t) => t.id === tagId)) {
            // Re-create with a human label derived from the id, since
            // the original label text isn't preserved in `statuses`
            // (only the id is). The user can rename it afterward.
            const label = tagId
              .split("-")
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(" ");
            recreated.push({ id: tagId, label, builtIn: false });
            existingIds.add(tagId);
          }
        }
      }
      return recreated.length > 0 ? [...prevTags, ...recreated] : prevTags;
    });

    // Ids from the parsers restart at 1 for every list.
    const added = cardsToAdd.map((c) => ({ ...c, id: newCardId() }));
    setCards((prev) => [...prev, ...added]);
    return added.map((c) => c.id);
  }, []);

  /**
   * The marking engine. Toggles a single tag on a single card by id,
   * honoring mutual-exclusion rules (see utils/categoryTree.js). Because
   * every sub-category view (Difficult/Easy/Favorite/Done + any custom
   * tags, in both the main category and "All Words") is just a filter
   * over `cards`, this one update is all that's needed for the change
   * to instantly reflect everywhere.
   */
  const toggleTag = useCallback((cardId, tagId) => {
    setCards((prev) =>
      prev.map((card) =>
        card.id === cardId
          ? { ...card, statuses: toggleCardTag(card.statuses, tagId) }
          : card
      )
    );
  }, []);

  /**
   * Patches a single card's editable fields (word, meaning, example,
   * exampleMeaning, category, ...) by id. Used by the Word Manager in
   * Settings so a learner can fix a typo without re-uploading their
   * whole list. Only the keys present in `updates` are touched — every
   * other field (id, statuses, etc.) is left exactly as-is. Persistence
   * is automatic: this just calls setCards, and the effect above
   * writes the new array to localStorage like any other card change.
   */
  const updateCard = useCallback((cardId, updates) => {
    setCards((prev) =>
      prev.map((card) => (card.id === cardId ? { ...card, ...updates } : card))
    );
  }, []);

  /** Updates a single settings flag (resetMeaningOnNavigation, etc). */
  const updateSetting = useCallback((key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  /**
   * Swaps in a complete deck (cloud sync, restore and undo). Saved right
   * away instead of in the effects above: cloud sync records what it has
   * received just after this, and must not get ahead of the words.
   */
  const replaceDeck = useCallback((deck) => {
    saveCards(deck.cards);
    saveTags(deck.tags);
    saveFormatProfiles(deck.formatProfiles);
    setCards(deck.cards);
    setTags(deck.tags);
    setFormatProfiles(deck.formatProfiles);
  }, []);

  // Another tab changed the words: follow it, or the next change here would
  // overwrite them.
  useEffect(() => {
    const onStorage = (event) => {
      const follow = (load, set) => {
        const value = load();
        fromOtherTab.current.add(value);
        set(value);
      };
      if (event.key === DECK_KEYS.CARDS) follow(loadCards, setCards);
      if (event.key === DECK_KEYS.TAGS) follow(loadTags, setTags);
      if (event.key === DECK_KEYS.FORMAT_PROFILES) follow(loadFormatProfiles, setFormatProfiles);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  /** Wipes all cards, tags, format profiles, and history, and resets settings — used by the Reset Data control. */
  const resetAll = useCallback(() => {
    clearAllData();
    setSettings(loadSettings());
    setCards([]);
    setTags(loadTags()); // re-seed with built-ins
    setFormatProfiles([]);
    setHistory([]);
  }, []);

  // ---- History (last 30 viewed words) ----------------------------------

  /**
   * Records that `card` just became the active card in the deck viewer.
   * Most-recent-first; re-viewing a card already in the list moves it
   * back to the front instead of creating a duplicate entry, so the
   * history reads as "the last 30 DISTINCT moments you looked at a
   * word" rather than getting flooded by one card you're staring at.
   * Capped at HISTORY_LIMIT entries — oldest entries fall off the end.
   */
  const recordView = useCallback((card) => {
    if (!card) return;
    setHistory((prev) => {
      const withoutThisCard = prev.filter((entry) => entry.cardId !== card.id);
      const newEntry = {
        cardId: card.id,
        word: card.word,
        meaning: card.meaning,
        category: card.category,
        viewedAt: new Date().toISOString(),
      };
      return [newEntry, ...withoutThisCard].slice(0, HISTORY_LIMIT);
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  /**
   * Adds a single new card from the management page's "add word" form.
   * A learner can add one word at a time without going
   * through the bulk text-import flow. `category` defaults to "General"
   * when left blank so the card always has somewhere to live.
   *
   * @param {{word: string, meaning: string, example?: string, exampleMeaning?: string, category?: string}} cardData
   */
  const addCard = useCallback((cardData) => {
    const id = newCardId();
    setCards((prev) => {
      const newCard = {
        id,
        word: (cardData.word || "").trim(),
        meaning: (cardData.meaning || "").trim(),
        example: (cardData.example || "").trim(),
        exampleMeaning: (cardData.exampleMeaning || "").trim(),
        category: (cardData.category || "").trim() || "General",
        statuses: [],
      };
      return [...prev, newCard];
    });
    return id;
  }, []);

  /**
   * Applies `change(card) -> updates` to several cards at once: moving
   * or tagging a selection, and undoing either.
   */
  const updateCards = useCallback((cardIds, change) => {
    const ids = new Set(cardIds);
    setCards((prev) => prev.map((card) => (ids.has(card.id) ? { ...card, ...change(card) } : card)));
  }, []);

  // ---- Category management -------------------------------------------

  /**
   * Merges `fromCategory` into `toCategory` (or simply renames it, if
   * `toCategory` is a brand-new name). "All Words" can't be merged or
   * renamed — mergeCategories() already guards against that, this is
   * just the state-update wrapper around it.
   */
  const mergeCategory = useCallback((fromCategory, toCategory) => {
    if (fromCategory === ALL_WORDS_CATEGORY) return;
    setCards((prev) => mergeCategories(prev, fromCategory, toCategory));
  }, []);

  /** Deletes cards by id. Callers offer Undo through insertCards. */
  const deleteCards = useCallback((cardIds) => {
    const ids = new Set(cardIds);
    setCards((prev) => prev.filter((c) => !ids.has(c.id)));
  }, []);

  /**
   * Puts deleted cards back where they were (Undo).
   * @param {Array<{card: object, index: number}>} entries - in deck order
   */
  const insertCards = useCallback((entries) => {
    setCards((prev) => {
      const existing = new Set(prev.map((c) => c.id));
      const next = [...prev];
      for (const { card, index } of entries) {
        if (!existing.has(card.id)) next.splice(index, 0, card);
      }
      return next;
    });
  }, []);

  // ---- Tag (sub-category) management ----------------------------------

  /** Adds a new custom tag. Ids are slugified from the label to stay readable in storage.
   * @returns {boolean} false if there is one like it already */
  const addCustomTag = useCallback((label) => {
    const trimmed = label.trim();
    if (!trimmed) return false;
    const id = trimmed
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-") // any script, e.g. Bengali
      .replace(/^-+|-+$/g, "");
    const isTaken = tags.some((t) => t.id === id || t.label.toLowerCase() === trimmed.toLowerCase());
    if (!id || isTaken) return false;
    setTags((prev) => [...prev, { id, label: trimmed, builtIn: false }]);
    return true;
  }, [tags]);

  /** Renames an existing tag (built-in or custom) — the tag id stays stable so existing card tags still match. */
  const renameTag = useCallback((tagId, newLabel) => {
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    setTags((prev) => prev.map((t) => (t.id === tagId ? { ...t, label: trimmed } : t)));
  }, []);

  /** Deletes a custom tag (built-ins can't be deleted) and strips it from any cards that had it. */
  const deleteCustomTag = useCallback((tagId) => {
    setTags((prev) => prev.filter((t) => !(t.id === tagId && !t.builtIn)));
    setCards((prev) =>
      prev.map((c) =>
        c.statuses?.includes(tagId)
          ? { ...c, statuses: c.statuses.filter((s) => s !== tagId) }
          : c
      )
    );
  }, []);

  /** Puts a deleted tag back on the list (Undo). The cards are restored by updateCards. */
  const insertTag = useCallback((tag, index) => {
    setTags((prev) => (prev.some((t) => t.id === tag.id) ? prev : [...prev.slice(0, index), tag, ...prev.slice(index)]));
  }, []);

  // ---- Format profile management ---------------------------------------

  /** Saves a custom regex/preset profile for reuse next time the user imports text. */
  const saveFormatProfile = useCallback((profile) => {
    setFormatProfiles((prev) => [...prev, { ...profile, id: `profile-${Date.now()}` }]);
  }, []);

  const deleteFormatProfile = useCallback((profileId) => {
    setFormatProfiles((prev) => prev.filter((p) => p.id !== profileId));
  }, []);

  return {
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
  };
}
