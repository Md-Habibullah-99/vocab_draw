/**
 * storage.js
 * ----------
 * Thin wrapper around localStorage so the rest of the app never touches
 * `window.localStorage` directly. Centralizing this means:
 *  - Key names live in one place (no typos across components).
 *  - JSON parse/stringify errors are caught in one place.
 *  - Swapping persistence strategy later (e.g. IndexedDB) only touches
 *    this file.
 *  - One-time data migrations (e.g. old single `status` -> new
 *    `statuses` array) happen in exactly one place, on load.
 */

import { BUILT_IN_TAGS } from "./categoryTree.js";

const KEYS = {
  CARDS: "flashcards.cards.v1",
  SETTINGS: "flashcards.settings.v1",
  TAGS: "flashcards.tags.v1",
  FORMAT_PROFILES: "flashcards.formatProfiles.v1",
  HISTORY: "flashcards.history.v1",
  POSITION: "flashcards.position.v1",
  CLOUD: "flashcards.cloud.v1",
  SYNCED: "flashcards.synced.v1",
};

/** Default settings used the very first time the app loads. */
export const DEFAULT_SETTINGS = {
  welcomed: false, // past the first page (components/WelcomePage.jsx)
  speakLang: "", // the learner's own language, see shared/readyWords.js; "" = not chosen yet
  learnLang: "", // the language they last chose to learn
  toursSeen: [], // pages whose tour was shown (see components/Tour.jsx)
  theme: "system", // "system" | "light" | "dark" (see utils/theme.js)
  resetMeaningOnNavigation: true,
  audioEnabled: false, // shows a "speak" button on the card (Web Speech API, see utils/speech.js)
  speechLang: "", // BCP-47 voice language for pronunciation; "" = browser default
  shuffleMode: false,
  reverseFlashcardMode: false, // when true, Flashcard shows meaning on front, word+example on back
};

/** crypto.randomUUID is missing on http:// pages and older WebViews. */
export const randomId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** Unique across devices, so words added on two of them never collide. */
export const newCardId = () => `card-${randomId()}`;

function safeParse(rawValue, fallback) {
  if (rawValue === null) return fallback;
  try {
    return JSON.parse(rawValue);
  } catch (err) {
    console.warn("Failed to parse stored value, using fallback.", err);
    return fallback;
  }
}

/**
 * Migrates a single card from any older shape to the current shape.
 * Older saves had `status: 'difficult' | 'easy' | ... | 'unmarked'`
 * (singular, one value). The current shape is `statuses: string[]`
 * (zero or more tag ids). 'unmarked' simply becomes an empty array.
 */
export function migrateCard(card) {
  if (Array.isArray(card.statuses)) return card; // already current shape
  const { status, ...rest } = card;
  const statuses = status && status !== "unmarked" ? [status] : [];
  return { ...rest, statuses };
}

export function loadCards() {
  const raw = safeParse(localStorage.getItem(KEYS.CARDS), []);
  return raw.map(migrateCard);
}

export function saveCards(cards) {
  try {
    localStorage.setItem(KEYS.CARDS, JSON.stringify(cards));
  } catch (err) {
    // Most likely a quota error — surfaced to console rather than
    // crashing the app, since losing persistence isn't fatal mid-session.
    console.error("Failed to save cards to localStorage.", err);
  }
}

export function loadSettings() {
  // Merge over the defaults so settings added in later versions get a
  // sensible value for people who saved their settings before they existed.
  return { ...DEFAULT_SETTINGS, ...safeParse(localStorage.getItem(KEYS.SETTINGS), {}) };
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  } catch (err) {
    console.error("Failed to save settings to localStorage.", err);
  }
}

/** Loads the active tag list, seeding it with the four built-ins on first run. */
export function loadTags() {
  return safeParse(localStorage.getItem(KEYS.TAGS), BUILT_IN_TAGS);
}

export function saveTags(tags) {
  try {
    localStorage.setItem(KEYS.TAGS, JSON.stringify(tags));
  } catch (err) {
    console.error("Failed to save tags to localStorage.", err);
  }
}

/** Loads user-saved custom import format profiles (see utils/formatProfiles.js). */
export function loadFormatProfiles() {
  return safeParse(localStorage.getItem(KEYS.FORMAT_PROFILES), []);
}

export function saveFormatProfiles(profiles) {
  try {
    localStorage.setItem(KEYS.FORMAT_PROFILES, JSON.stringify(profiles));
  } catch (err) {
    console.error("Failed to save format profiles to localStorage.", err);
  }
}

/**
 * Loads the "recently viewed" history — the last 30 cards that became
 * the active card in the deck viewer, most recent first. See
 * useFlashcards.js's recordView() for how entries are added and capped.
 */
export function loadHistory() {
  return safeParse(localStorage.getItem(KEYS.HISTORY), []);
}

export function saveHistory(history) {
  try {
    localStorage.setItem(KEYS.HISTORY, JSON.stringify(history));
  } catch (err) {
    console.error("Failed to save history to localStorage.", err);
  }
}

/**
 * Where the learner was studying: { deck, tag, card } (category name,
 * tag id, card id). Saved on every card change so a refresh or a
 * reopened browser lands back on the same card. The same three values
 * are mirrored into the URL (?deck=…&tag=…&card=…); see App.jsx.
 */
export function loadPosition() {
  return safeParse(localStorage.getItem(KEYS.POSITION), null);
}

export function savePosition(position) {
  try {
    localStorage.setItem(KEYS.POSITION, JSON.stringify(position));
  } catch (err) {
    console.error("Failed to save study position to localStorage.", err);
  }
}

/**
 * This device's account (see hooks/useCloudSync.js). Holds a
 * session token, never the password. clearAllData leaves it alone; App.jsx
 * signs out before clearing, so the account keeps its words.
 */
export function loadCloudState() {
  const saved = safeParse(localStorage.getItem(KEYS.CLOUD), null);
  return { email: null, name: "", token: null, deviceId: randomId(), ...saved };
}

export function saveCloudState(state) {
  try {
    localStorage.setItem(KEYS.CLOUD, JSON.stringify(state));
  } catch (err) {
    console.error("Failed to save the cloud sign-in to localStorage.", err);
  }
}

/** The deck as this device and the server last agreed on it: { rev, deck }. */
export const loadSyncedDeck = () => safeParse(localStorage.getItem(KEYS.SYNCED), null);

export function saveSyncedDeck(synced) {
  try {
    if (synced) localStorage.setItem(KEYS.SYNCED, JSON.stringify(synced));
    else localStorage.removeItem(KEYS.SYNCED);
  } catch (err) {
    // Without it, the next start compares with the account from scratch.
    localStorage.removeItem(KEYS.SYNCED);
    console.error("Failed to save the synced deck to localStorage.", err);
  }
}

/** For noticing changes made in another tab (the "storage" event). */
export const CLOUD_KEYS = { ACCOUNT: KEYS.CLOUD, SYNCED: KEYS.SYNCED };
export const DECK_KEYS = { CARDS: KEYS.CARDS, TAGS: KEYS.TAGS, FORMAT_PROFILES: KEYS.FORMAT_PROFILES };

export function clearAllData() {
  localStorage.removeItem(KEYS.POSITION);
  localStorage.removeItem(KEYS.CARDS);
  localStorage.removeItem(KEYS.SETTINGS);
  localStorage.removeItem(KEYS.TAGS);
  localStorage.removeItem(KEYS.FORMAT_PROFILES);
  localStorage.removeItem(KEYS.HISTORY);
}
