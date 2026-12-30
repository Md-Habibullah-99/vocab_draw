/**
 * DeckControls.jsx
 * -----------------
 * The one row of buttons under the card, within thumb reach: Previous,
 * the two marks that say how it went (Difficult / Done, under whatever
 * names the learner gave those tags), Next. A mark tags the card and moves
 * on; on a card that already has it, it takes the mark off. They stay in place whether the card is flipped or not.
 *
 * Every action has one button: flipping is a tap on the card itself, and
 * these two tags aren't repeated among the tags in Flashcard.jsx.
 * All of it is tinted, not filled: the card is what should draw the eye.
 */
import React from "react";
import { ChevronLeft, ChevronRight, CircleCheck, TriangleAlert } from "lucide-react";

const MARKS = [
  { id: "difficult", Icon: TriangleAlert, key: "L", activeClasses: "bg-accent/10 text-accent" },
  { id: "done", Icon: CircleCheck, key: "G", activeClasses: "bg-sage/[0.14] text-sage" },
];

export default function DeckControls({ card, tags, deckLength, onMark, onPrevious, onNext }) {
  const single = deckLength <= 1;

  return (
    <div className="mt-4 flex items-center gap-2">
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

      <div className="flex-1 min-w-0 flex gap-2" data-tour="grade">
        {MARKS.map(({ id, Icon, key, activeClasses }) => {
          const label = tags.find((tag) => tag.id === id)?.label;
          const isActive = !!card.statuses?.includes(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onMark(id)}
              aria-pressed={isActive}
              title={isActive ? `Remove ${label} (${key})` : `Mark as ${label}, next card (${key})`}
              className={`btn flex-1 min-w-0 min-h-[52px] px-2 text-[15px] ${
                isActive ? activeClasses : "bg-ink/[0.06] text-ink/80 hover:bg-ink/10 hover:text-ink"
              }`}
            >
              <Icon size={17} className="flex-shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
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
  );
}
