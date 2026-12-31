/**
 * LanguagePage.jsx
 * -----------------
 * "Which language do you want to learn?", and in which language the
 * meanings should be. Any of the languages in shared/readyWords.js can be
 * learned from any other.
 *
 * Props:
 *  - speakLang, learnLang: what was chosen before, or ""
 *  - onChoose: ({ speakLang, learnLang }) => void
 *  - onBack: () => void, if there's a page to go back to
 *  - onSkip: () => void, only offered while there are no words yet
 */
import React, { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { findLanguage, LANGUAGES } from "../../shared/readyWords";

const guessLanguage = () =>
  (navigator.languages || [navigator.language]).map((tag) => tag.slice(0, 2)).find(findLanguage) || "en";

export default function LanguagePage({ speakLang, learnLang, onChoose, onBack, onSkip }) {
  const [speak, setSpeak] = useState(speakLang || guessLanguage);
  const [learn, setLearn] = useState(learnLang);

  const changeSpeak = (next) => {
    // Swapping is more useful than having to choose again.
    if (next === learn) setLearn(speak);
    setSpeak(next);
  };

  return (
    <div className="app-shell paper-texture flex flex-col font-body">
      <main className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-5 pt-3 pb-6">
          <div className="h-11 -ml-2.5">
            {onBack && (
              <button type="button" onClick={onBack} aria-label="Back" className="icon-btn">
                <ArrowLeft size={20} />
              </button>
            )}
          </div>
          <h1 className="font-display font-semibold text-3xl leading-tight text-ink">
            Which language do you want to learn?
          </h1>

          <label className="flex items-center gap-3 mt-4 mb-5 text-sm text-ink/75">
            <span className="flex-shrink-0">I speak</span>
            <select value={speak} onChange={(e) => changeSpeak(e.target.value)} className="field sm:max-w-[16rem]">
              {LANGUAGES.map(({ id, name, ownName }) => (
                <option key={id} value={id}>
                  {name === ownName ? name : `${ownName} (${name})`}
                </option>
              ))}
            </select>
          </label>

          <div role="radiogroup" aria-label="Language to learn" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {LANGUAGES.filter(({ id }) => id !== speak).map(({ id, name, ownName }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={learn === id}
                onClick={() => setLearn(id)}
                className={`flex flex-col justify-center min-h-[84px] px-4 py-3 rounded-card border text-left transition-colors ${
                  learn === id
                    ? "border-accent bg-accent/10 ring-1 ring-accent"
                    : "border-rule bg-surface hover:border-ink/40"
                }`}
              >
                <span lang={id} className="font-display font-semibold text-xl leading-snug text-ink">
                  {ownName}
                </span>
                {name !== ownName && <span className="text-sm text-ink/65">{name}</span>}
              </button>
            ))}
          </div>
        </div>
      </main>

      <div className="flex-shrink-0 border-t border-rule bg-paper px-5 py-2.5">
        <div className="max-w-2xl mx-auto flex flex-col gap-1">
          <button
            type="button"
            disabled={!learn}
            onClick={() => onChoose({ speakLang: speak, learnLang: learn })}
            className="btn btn-primary w-full min-h-[48px] text-[15px]"
          >
            Continue
          </button>
          {onSkip && (
            <button type="button" onClick={onSkip} className="btn btn-ghost w-full">
              Skip, I'll add my own words
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
