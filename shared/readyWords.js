/**
 * readyWords.js
 * --------------
 * The ready-made words (shared/wordList.js) as flashcards, for any pair of
 * languages. Used by the app and the backend.
 *
 * A ready-made card's id says which word it is: "w-tr-en-12" is word 12 in
 * Turkish, for someone who speaks English. So the backend only stores what
 * the learner changed or marked and fills in the rest from the list. That
 * makes an account about 12 times smaller in the database.
 *
 * The word list is passed in, so the app can load it only when needed.
 */

/** In the order of the columns in wordList.js. */
export const LANGUAGES = [
  { id: "en", name: "English", ownName: "English", speech: "en-US" },
  { id: "de", name: "German", ownName: "Deutsch", speech: "de-DE" },
  { id: "fr", name: "French", ownName: "Français", speech: "fr-FR" },
  { id: "tr", name: "Turkish", ownName: "Türkçe", speech: "tr-TR" },
  { id: "ru", name: "Russian", ownName: "Русский", speech: "ru-RU" },
  { id: "bn", name: "Bangla", ownName: "বাংলা", speech: "bn-BD" },
  { id: "it", name: "Italian", ownName: "Italiano", speech: "it-IT" },
];

export const findLanguage = (id) => LANGUAGES.find((language) => language.id === id);

/** wordList.js's text → [{ topic, words, examples }], both in every language. */
export function parseWordList(text) {
  const list = [];
  let topic = "";
  let examples = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("# ")) topic = line.slice(2);
    else if (line.startsWith("= ")) examples = line.slice(2).split("|");
    else if (line) list.push({ topic, words: line.split("|"), examples });
  }
  return list;
}

/** "w-tr-en-12" → { learn, speak, index }, or null for the learner's own words. */
export function readReadyId(id) {
  const [, learn, speak, index] = /^w-([a-z]{2})-([a-z]{2})-(\d{1,5})$/.exec(id) || [];
  if (!findLanguage(learn) || !findLanguage(speak) || learn === speak) return null;
  return { learn, speak, index: Number(index) };
}

/** Card `index` of the list, or null if there is no such word. */
export function readyCard(list, { learn, speak, index }) {
  const entry = list[index];
  if (!entry) return null;
  const learnColumn = LANGUAGES.findIndex((language) => language.id === learn);
  const speakColumn = LANGUAGES.findIndex((language) => language.id === speak);
  return {
    id: `w-${learn}-${speak}-${index}`,
    category: `${LANGUAGES[learnColumn].name} · ${entry.topic}`,
    word: entry.words[learnColumn],
    meaning: entry.words[speakColumn],
    example: entry.examples[learnColumn],
    exampleMeaning: entry.examples[speakColumn],
    statuses: [],
  };
}

function originalOf(list, card) {
  const parts = readReadyId(card?.id);
  return parts && readyCard(list, parts);
}

/** Leaves out whatever is the same as in the list. */
export function packCard(list, card) {
  const original = originalOf(list, card);
  if (!original) return card;
  const isChanged = ([key, value]) => key === "id" || JSON.stringify(value) !== JSON.stringify(original[key]);
  return Object.fromEntries(Object.entries(card).filter(isChanged));
}

/** Undoes packCard. */
export const unpackCard = (list, card) => ({ ...originalOf(list, card), ...card });
