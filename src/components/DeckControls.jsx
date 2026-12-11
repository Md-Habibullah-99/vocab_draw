/**
 * DeckControls.jsx
 * -----------------
 * Previous / Next navigation, placed below the flashcard, plus a
 * "3 / 24" position indicator and a thin progress bar so it's always
 * clear how far through the current deck you are.
 */

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export default function DeckControls({ currentIndex, deckLength, onPrevious, onNext }) {
  const disabled = deckLength === 0;
  const single = deckLength <= 1;
  const progress = disabled ? 0 : ((currentIndex + 1) / deckLength) * 100;

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onPrevious}
          disabled={single}
          aria-label="Previous card"
          title="Previous (←)"
          className="flex items-center justify-center gap-1 h-11 w-11 sm:w-auto sm:px-4 rounded-sm border border-rule bg-paper text-ink/75 font-body text-sm hover:border-ink/40 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
        >
          <ChevronLeft size={18} />
          <span className="hidden sm:inline">Previous</span>
        </button>

        <div className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
          <span className="font-mono text-xs text-ink/55" aria-live="polite">
            {disabled ? "0 / 0" : `${currentIndex + 1} / ${deckLength}`}
          </span>
          <div
            className="w-full h-1 bg-rule/40 rounded-full overflow-hidden"
            role="progressbar"
            aria-label="Position in deck"
            aria-valuemin={0}
            aria-valuemax={deckLength}
            aria-valuenow={disabled ? 0 : currentIndex + 1}
          >
            <div
              className="h-full bg-accent/70 rounded-full transition-[width] duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onNext}
          disabled={single}
          aria-label="Next card"
          title="Next (→)"
          className="flex items-center justify-center gap-1 h-11 w-11 sm:w-auto sm:px-4 rounded-sm border border-ink/80 bg-ink text-paper font-body text-sm hover:bg-ink/90 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}
