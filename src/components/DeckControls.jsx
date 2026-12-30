/**
 * DeckControls.jsx
 * -----------------
 * The study buttons under the card, within thumb reach:
 *  - "Show answer" while the card is face up, then "Still learning" /
 *    "Got it" once it's flipped. Grading tags the card and moves on.
 *  - Previous / Next around a "3 / 24" position and progress bar, for
 *    browsing without grading.
 * All of it is tinted, not filled: the card is what should draw the eye.
 */
import React from "react";
import { Check, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";

export default function DeckControls({
  currentIndex,
  deckLength,
  isRevealed,
  onReveal,
  onGrade,
  onPrevious,
  onNext,
}) {
  const single = deckLength <= 1;

  return (
    <div className="mt-4">
      {isRevealed ? (
        <div className="flex gap-2.5" data-tour="grade">
          <button
            type="button"
            onClick={() => onGrade(false)}
            title="Tag as difficult, next card (L)"
            className="btn flex-1 min-h-[52px] text-[15px] bg-accent/[0.08] text-accent hover:bg-accent/15"
          >
            <RotateCcw size={17} />
            Still learning
          </button>
          <button
            type="button"
            onClick={() => onGrade(true)}
            title="Mark as done, next card (G)"
            className="btn flex-1 min-h-[52px] text-[15px] bg-sage/[0.14] text-sage hover:bg-sage/20"
          >
            <Check size={18} strokeWidth={2.5} />
            Got it
          </button>
        </div>
      ) : (
        <button type="button" data-tour="grade" onClick={onReveal} className="btn w-full min-h-[52px] text-[15px] bg-ink/[0.06] text-ink/80 hover:bg-ink/10 hover:text-ink">
          Show answer
        </button>
      )}

      <div className="flex items-center gap-3 mt-3">
        <button
          type="button"
          onClick={onPrevious}
          disabled={single}
          aria-label="Previous card"
          title="Previous (←)"
          className="icon-btn w-11 h-11"
        >
          <ChevronLeft size={20} />
        </button>

        <div className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
          <span className="font-mono text-xs text-ink/65" aria-live="polite">
            {currentIndex + 1} / {deckLength}
          </span>
          <div
            className="w-full h-1 bg-rule/60 rounded-full overflow-hidden"
            role="progressbar"
            aria-label="Position in deck"
            aria-valuemin={0}
            aria-valuemax={deckLength}
            aria-valuenow={currentIndex + 1}
          >
            <div
              className="h-full bg-ink/30 rounded-full transition-[width] duration-200"
              style={{ width: `${((currentIndex + 1) / deckLength) * 100}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onNext}
          disabled={single}
          aria-label="Next card"
          title="Next (→)"
          className="icon-btn w-11 h-11"
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </div>
  );
}
