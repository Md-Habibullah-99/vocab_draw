/**
 * syncMerge.js
 * -------------
 * How decks from several devices are combined. Used by the app
 * (hooks/useCloudSync.js) and the backend (api/index.js), which must agree.
 *
 * A deck is { cards, tags, formatProfiles }, three lists of items with an
 * `id`. Devices don't send whole decks: they send what changed since the last
 * version both sides knew, field by field. So marking a word on the phone and
 * correcting its meaning on the website at the same moment keeps both.
 */

import { readReadyId } from "./readyWords.js";

export const LISTS = ["cards", "tags", "formatProfiles"];
export const EMPTY_DECK = { cards: [], tags: [], formatProfiles: [] };

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

function diffList(before, after) {
  const old = new Map(before.map((item) => [item.id, item]));
  const add = []; // [item, id of the item before it]
  const edit = []; // { id, ...changed fields }
  let previousId = null;
  for (const item of after) {
    const oldItem = old.get(item.id);
    if (!oldItem) {
      add.push([item, previousId]);
    } else if (oldItem !== item) {
      const changed = Object.entries(item).filter(([key, value]) => !same(value, oldItem[key]));
      if (changed.length > 0) edit.push({ id: item.id, ...Object.fromEntries(changed) });
    }
    old.delete(item.id);
    previousId = item.id;
  }
  const remove = [...old.keys()];
  return add.length || edit.length || remove.length ? { add, edit, remove } : null;
}

/** What turns `before` into `after`, or null if nothing changed. */
export function diffDecks(before, after) {
  const changes = {};
  for (const list of LISTS) {
    const change = diffList(before[list], after[list]);
    if (change) changes[list] = change;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

function applyList(items, { add = [], edit = [], remove = [] }) {
  const removed = new Set(remove);
  const edits = new Map(edit.map((item) => [item.id, item]));
  const existing = new Set(items.map((item) => item.id));

  // New items go after the one they followed on the device they came from.
  const followers = new Map();
  for (const [item, afterId] of add) {
    if (existing.has(item.id)) {
      // Two devices added the same ready-made word: keep the marks it has.
      if (!readReadyId(item.id) || item.statuses?.length > 0) edits.set(item.id, { ...edits.get(item.id), ...item });
    } else followers.set(afterId, [...(followers.get(afterId) || []), item]);
  }
  const result = [];
  const place = (first) => {
    const stack = [first];
    while (stack.length > 0) {
      const item = stack.pop();
      if (!removed.has(item.id)) result.push(edits.has(item.id) ? { ...item, ...edits.get(item.id) } : item);
      const next = followers.get(item.id);
      if (next) {
        followers.delete(item.id);
        stack.push(...next.reverse());
      }
    }
  };
  const atStart = followers.get(null) || [];
  followers.delete(null);
  atStart.forEach(place);
  items.forEach(place);
  // What they followed is gone from this deck: put them at the end.
  while (followers.size > 0) {
    const newIds = new Set([...followers.values()].flat().map((item) => item.id));
    const afterId = [...followers.keys()].find((id) => !newIds.has(id)) ?? followers.keys().next().value;
    const orphans = followers.get(afterId);
    followers.delete(afterId);
    orphans.forEach(place);
  }
  return result;
}

/** Applies diffDecks' result. Edits to an item that was removed are dropped. */
export function applyChanges(deck, changes) {
  const next = { ...deck };
  for (const list of LISTS) if (changes?.[list]) next[list] = applyList(deck[list], changes[list]);
  return next;
}

const wordKey = (card) => `${(card.word || "").trim().toLowerCase()}::${(card.meaning || "").trim().toLowerCase()}`;

/**
 * Combines a device's own words with an account's, the first time they
 * meet. The same word and meaning becomes one card with the tags of both;
 * the rest of the device's words are added under new ids, because ids made
 * before accounts existed ("card-0001") can mean different words. The ids of
 * ready-made words always mean the same word, so those stay.
 * @returns {{deck, addedCount: number}}
 */
export function joinDecks(account, device, newId) {
  const byWord = new Map(account.cards.map((card) => [wordKey(card), card]));
  const accountIds = new Set(account.cards.map((card) => card.id));
  const extraTags = new Map();
  const added = [];
  for (const card of device.cards) {
    const match = byWord.get(wordKey(card));
    if (match) extraTags.set(match.id, [...(extraTags.get(match.id) || []), ...(card.statuses || [])]);
    else if (readReadyId(card.id) && !accountIds.has(card.id)) added.push(card);
    else added.push({ ...card, id: newId() });
  }
  const cards = account.cards.map((card) => {
    if (!extraTags.has(card.id)) return card;
    const statuses = new Set([...(card.statuses || []), ...extraTags.get(card.id)]);
    // These two exclude each other; the account's choice stays.
    if (statuses.has("easy") && statuses.has("difficult")) {
      statuses.delete(card.statuses?.includes("easy") ? "difficult" : "easy");
    }
    return { ...card, statuses: [...statuses] };
  });
  const joinById = (a, b) => [...a, ...b.filter((item) => !a.some((other) => other.id === item.id))];
  return {
    deck: {
      cards: [...cards, ...added],
      tags: joinById(account.tags, device.tags),
      formatProfiles: joinById(account.formatProfiles, device.formatProfiles),
    },
    addedCount: added.length,
  };
}
