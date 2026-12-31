/**
 * ReadyWordsPage.jsx
 * -------------------
 * Pick from the 1,000 ready-made words, by topic or one by one. The list
 * comes with the app, so in the Android app this works offline. It's only
 * loaded when this page opens, to keep the start of the app fast.
 *
 * Props:
 *  - learnLang, speakLang: language ids (shared/readyWords.js). App.jsx
 *    also uses them as `key`, so another language starts afresh.
 *  - cards: the learner's deck, to show what's already in it
 *  - onChangeLanguage, onBack: () => void
 *  - onAdd: (cards) => void
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronDown } from "lucide-react";
import { findLanguage, parseWordList, readyCard } from "../../shared/readyWords";
import { duplicateKey } from "../utils/duplicates";

const plural = (n) => `${n} word${n === 1 ? "" : "s"}`;

export default function ReadyWordsPage({ learnLang, speakLang, cards, onChangeLanguage, onBack, onAdd }) {
  const [topics, setTopics] = useState(null); // [{ name, words: [card] }]
  const [hasFailed, setHasFailed] = useState(false);
  const [picked, setPicked] = useState(null); // Set of ids; null = the suggestion
  const [openTopic, setOpenTopic] = useState(null);

  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      const list = parseWordList((await import("../../shared/wordList")).default);
      const byTopic = new Map();
      list.forEach(({ topic }, index) => {
        const card = readyCard(list, { learn: learnLang, speak: speakLang, index });
        byTopic.set(topic, [...(byTopic.get(topic) || []), card]);
      });
      setTopics([...byTopic].map(([name, words]) => ({ name, words })));
    } catch {
      setHasFailed(true);
    }
  }, [learnLang, speakLang]);
  useEffect(() => {
    load();
  }, [load]);

  const isInDeck = useMemo(() => {
    const known = new Set(cards.flatMap((card) => [card.id, duplicateKey(card)]));
    return (word) => known.has(word.id) || known.has(duplicateKey(word));
  }, [cards]);

  const allNew = useMemo(() => (topics || []).flatMap((t) => t.words).filter((w) => !isInDeck(w)), [topics, isInDeck]);

  // To begin with, suggest the first topic that isn't in the deck at all.
  const suggested = useMemo(() => {
    const topic = topics?.find(({ words }) => !words.some(isInDeck));
    return new Set(topic?.words.map((w) => w.id));
  }, [topics, isInDeck]);
  const selection = picked || suggested;
  const chosen = allNew.filter((w) => selection.has(w.id));
  const isAllChosen = allNew.length > 0 && chosen.length === allNew.length;

  const pick = (words, on) => {
    const next = new Set(selection);
    for (const { id } of words) on ? next.add(id) : next.delete(id);
    setPicked(next);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-start gap-1 -ml-2.5">
            <button type="button" onClick={onBack} aria-label="Back to Add words" className="icon-btn">
              <ArrowLeft size={20} />
            </button>
            <div className="flex-1 min-w-0 pt-1">
              <h1 className="font-display font-semibold text-2xl leading-tight text-ink">
                {findLanguage(learnLang).name} words
              </h1>
              <p className="text-sm text-ink/65">with meanings in {findLanguage(speakLang).name}</p>
            </div>
            <button type="button" onClick={onChangeLanguage} className="btn btn-outline flex-shrink-0" aria-label="Change language">
              Language
            </button>
          </div>

          {hasFailed && (
            <div className="py-10 text-center" role="alert">
              <p className="text-ink/75 mb-3">Couldn't load the words. Check your internet connection.</p>
              <button type="button" onClick={load} className="btn btn-outline">
                Try again
              </button>
            </div>
          )}
          {!topics && !hasFailed && <p className="py-10 text-center text-ink/65">Loading words…</p>}

          {topics && (
            <>
              <div className="flex items-center justify-between gap-3 mt-3">
                <p className="text-sm text-ink/75">Choose topics, or open one to choose words.</p>
                {allNew.length > 0 && (
                  <button
                    type="button"
                    onClick={() => pick(allNew, !isAllChosen)}
                    className="btn btn-ghost flex-shrink-0 px-2"
                  >
                    {isAllChosen ? "Clear all" : "Select all"}
                  </button>
                )}
              </div>
              <ul className="panel divide-y divide-rule/70 overflow-hidden mt-1">
                {topics.map((topic) => (
                  <Topic
                    key={topic.name}
                    topic={topic}
                    languages={[learnLang, speakLang]}
                    isInDeck={isInDeck}
                    selection={selection}
                    onPick={pick}
                    isOpen={openTopic === topic.name}
                    onToggle={() => setOpenTopic(openTopic === topic.name ? null : topic.name)}
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <div className="flex-shrink-0 border-t border-rule bg-paper px-4 sm:px-6 py-2.5">
        <button
          type="button"
          onClick={() => onAdd(chosen)}
          disabled={chosen.length === 0}
          className="btn btn-primary w-full max-w-2xl mx-auto flex min-h-[48px] text-[15px]"
        >
          {chosen.length > 0 ? `Add ${plural(chosen.length)}` : "Add words"}
        </button>
      </div>
    </div>
  );
}

function Topic({ topic, languages, isInDeck, selection, onPick, isOpen, onToggle }) {
  const { name, words } = topic;
  const left = words.filter((w) => !isInDeck(w));
  const chosen = left.filter((w) => selection.has(w.id)).length;
  const added = words.length - left.length;

  return (
    <li>
      <div className="flex items-stretch">
        <CheckArea
          label={name}
          isAdded={left.length === 0}
          checked={chosen > 0 && chosen === left.length}
          isPartial={chosen > 0 && chosen < left.length}
          onChange={() => onPick(left, chosen < left.length)}
        />
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex-1 min-w-0 flex items-center gap-3 min-h-[56px] pr-4 py-2 text-left"
        >
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-medium text-ink">{name}</span>
            <span className="block text-xs text-ink/65">
              {left.length === 0 ? "All added" : plural(words.length)}
              {left.length > 0 && added > 0 && `, ${added} added`}
              {chosen > 0 && chosen < left.length && `, ${chosen} chosen`}
            </span>
          </span>
          <ChevronDown size={18} className={`flex-shrink-0 text-ink/60 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>
      </div>

      {isOpen && (
        <ul className="bg-paper/60 border-t border-rule/70 divide-y divide-rule/50">
          {words.map((word) => {
            const isAdded = isInDeck(word);
            const Row = isAdded ? "div" : "label";
            return (
              <li key={word.id}>
                <Row className={`flex items-stretch pr-4 ${isAdded ? "" : "cursor-pointer"}`}>
                  <CheckArea
                    label={word.word}
                    isInLabel
                    isAdded={isAdded}
                    checked={selection.has(word.id)}
                    onChange={() => onPick([word], !selection.has(word.id))}
                  />
                  <span className="flex-1 min-w-0 py-2.5">
                    <span className="block">
                      <span lang={languages[0]} className="font-display font-medium text-ink">
                        {word.word}
                      </span>{" "}
                      <span lang={languages[1]} className="ml-1 text-sm text-ink/75">
                        {word.meaning}
                      </span>
                    </span>
                    <span lang={languages[0]} className="block text-[13px] text-ink/75 mt-0.5">
                      {word.example}
                    </span>
                    <span lang={languages[1]} className="block text-xs text-ink/65">
                      {word.exampleMeaning}
                    </span>
                  </span>
                </Row>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** A checkbox with a large tap area, or a tick for what's already in the deck. */
function CheckArea({ label, isInLabel = false, isAdded, checked, isPartial = false, onChange }) {
  const Area = isInLabel ? "span" : "label";
  return (
    <Area className={`flex-shrink-0 w-12 flex items-center justify-center ${isAdded ? "" : "cursor-pointer"}`}>
      {isAdded ? (
        <Check size={18} className="text-sage" aria-label="Already added" />
      ) : (
        <input
          type="checkbox"
          aria-label={label}
          checked={checked}
          ref={(el) => {
            if (el) el.indeterminate = isPartial;
          }}
          onChange={onChange}
          className="w-[18px] h-[18px] accent-[rgb(var(--c-accent))] cursor-pointer"
        />
      )}
    </Area>
  );
}
