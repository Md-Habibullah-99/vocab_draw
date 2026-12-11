/**
 * Flashcard.jsx
 * --------------
 * The interactive index-card component. Visual signature:
 *  - Proportioned and colored like a physical 3x5 index card.
 *  - A die-cut notch in the top-right corner (pure CSS, via a clipped
 *    pseudo-corner) — a small detail that sells the "real card" feel.
 *  - Clicking ANYWHERE on the card boundary performs a 3D flip
 *    (rotateY) between the word side and the meaning side, rather than
 *    a simple fade — this is the app's signature interaction.
 *  - Tag buttons (Difficult / Easy / Favorite / Done + any custom tags)
 *    sit below the card so they're always reachable without flipping.
 *    A card can hold MULTIPLE tags at once (e.g. "Easy" + "Done"); the
 *    only exception is Difficult/Easy, which are mutually exclusive —
 *    selecting one silently clears the other (enforced in
 *    utils/categoryTree.js, reflected here purely as visual state).
 *
 * Props:
 *  - card: the active flashcard object { id, word, meaning, example, exampleMeaning, statuses }
 *  - tags: the full active tag list (built-ins + custom), each { id, label, builtIn }
 *  - isRevealed: boolean — whether the meaning side is currently showing
 *  - onToggleReveal: () => void — called when the card is clicked
 *  - onToggleTag: (tagId) => void — called when a tag button is pressed
 *  - reverseMode: boolean — when true, flips which side is the "front":
 *      Standard (false): Front = word              Back = meaning + example + exampleMeaning
 *      Reversed (true):  Front = meaning            Back = word + example + exampleMeaning
 *    The back face always repeats the front's prompt in its header strip,
 *    so after flipping you see the word AND its meaning together.
 *  - direction: "next" | "previous" — which side the card slides in from
 *  - dragOffset: px the card is being dragged by a swipe (0 when idle)
 *  - canSpeak / onSpeak: show a pronounce button (audio setting on + API available)
 *  - showShortcutHints: show 1–9 key hints on the tag buttons (desktop)
 */

import React from "react";
import {
  Heart,
  CircleCheck,
  TriangleAlert,
  Sparkles,
  Tag as TagIcon,
  Volume2,
  Layers,
} from "lucide-react";

// Visual treatment for the four built-in tags. Custom tags fall back to
// a generic ink-colored treatment with a plain tag icon.
const BUILT_IN_STYLES = {
  difficult: {
    Icon: TriangleAlert,
    activeClasses: "bg-accent text-paper border-accent",
  },
  easy: { Icon: Sparkles, activeClasses: "bg-sage text-paper border-sage" },
  favorite: { Icon: Heart, activeClasses: "bg-brass text-paper border-brass" },
  done: { Icon: CircleCheck, activeClasses: "bg-ink text-paper border-ink" },
};

export default function Flashcard({
  card,
  tags,
  isRevealed,
  onToggleReveal,
  onToggleTag,
  reverseMode = false,
  direction = "next",
  dragOffset = 0,
  canSpeak = false,
  onSpeak,
  showShortcutHints = false,
  emptyAction,
}) {
  if (!card) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 h-72 sm:h-80 border-2 border-dashed border-rule rounded-sm text-ink/55 font-body px-6 text-center">
        <Layers size={28} className="text-ink/25 mb-1" />
        <p className="text-lg text-ink/70">No cards in this view</p>
        <p className="text-sm">Tag some cards, or pick another deck.</p>
        {emptyAction}
      </div>
    );
  }

  const front = reverseMode
    ? { label: "Meaning", text: card.meaning }
    : { label: "Word", text: card.word };
  const back = reverseMode
    ? { label: "Word", text: card.word }
    : { label: "Meaning", text: card.meaning };

  // Speaking the word on the front of a reversed card would give the
  // answer away, so the button waits until that card is flipped.
  const speakAvailable = canSpeak && (!reverseMode || isRevealed);
  const isDragging = dragOffset !== 0;

  return (
    <div className="flex flex-col items-center w-full">
      {/* Catalog-style label above the card: category + pronounce button */}
      <div className="w-full flex items-center justify-between gap-2 mb-2 min-h-[28px]">
        <span className="font-mono text-[11px] tracking-widest text-ink/45 uppercase truncate">
          {card.category}
        </span>
        {canSpeak && (
          <button
            type="button"
            onClick={onSpeak}
            disabled={!speakAvailable}
            aria-label={`Pronounce ${speakAvailable ? card.word : "word"}`}
            title={speakAvailable ? "Pronounce (P)" : "Flip the card to hear the word"}
            className="flex items-center gap-1.5 px-2 py-1 rounded-sm text-ink/55 hover:text-accent hover:bg-accent/10 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink/55 transition-colors text-xs"
          >
            <Volume2 size={15} />
            <span className="hidden sm:inline">Listen</span>
          </button>
        )}
      </div>

      <div
        className="w-full"
        style={{
          transform: isDragging
            ? `translateX(${dragOffset}px) rotate(${dragOffset / 40}deg)`
            : undefined,
          transition: isDragging ? "none" : "transform 0.2s ease-out",
          opacity: isDragging ? Math.max(0.5, 1 - Math.abs(dragOffset) / 400) : 1,
        }}
      >
        {/* key=card.id remounts this wrapper on every card change, which
            replays the slide-in animation from the direction we moved. */}
        <div key={card.id} className={direction === "previous" ? "card-enter-prev" : "card-enter-next"}>
          <div className="flip-perspective w-full">
            <button
              type="button"
              data-flashcard
              onClick={onToggleReveal}
              aria-pressed={isRevealed}
              aria-label={isRevealed ? `${back.label}: ${back.text}. Tap to hide.` : `${front.label}: ${front.text}. Tap to reveal.`}
              className={`flip-card relative w-full h-72 sm:h-80 cursor-pointer text-left select-none ${
                isRevealed ? "is-flipped" : ""
              }`}
            >
              {/* FRONT FACE */}
              <CardFace active={!isRevealed} headerLabel={front.label}>
                <span
                  className={`font-display font-semibold text-ink text-center break-words ${fitTextClass(
                    front.text,
                    reverseMode ? "md" : "lg"
                  )}`}
                >
                  {front.text}
                </span>
                <span className="absolute bottom-4 inset-x-0 text-center font-mono text-[10px] uppercase tracking-widest text-ink/35">
                  Tap to reveal
                </span>
              </CardFace>

              {/* BACK FACE — answer, plus the prompt repeated in the header strip */}
              <CardFace back active={isRevealed} headerLabel={back.label} headerText={front.text}>
                <span
                  className={`font-display font-semibold text-accent text-center break-words ${fitTextClass(
                    back.text,
                    reverseMode ? "lg" : "md"
                  )}`}
                >
                  {back.text}
                </span>
                {card.example && (
                  <p className="font-body text-sm text-ink/80 mt-4 italic max-w-sm text-center break-words">
                    &ldquo;{card.example}&rdquo;
                  </p>
                )}
                {card.exampleMeaning && (
                  <p className="font-body text-sm text-ink/50 mt-1 max-w-sm text-center break-words">
                    {card.exampleMeaning}
                  </p>
                )}
              </CardFace>
            </button>
          </div>
        </div>
      </div>

      {/* Tag marking row — a card can hold several of these at once */}
      <div className="flex flex-wrap gap-2 mt-5 justify-center" role="group" aria-label="Tags for this card">
        {tags.map((tag, index) => {
          const isActive =
            Array.isArray(card.statuses) && card.statuses.includes(tag.id);
          const style = BUILT_IN_STYLES[tag.id];
          const Icon = style ? style.Icon : TagIcon;
          const activeClasses = style
            ? style.activeClasses
            : "bg-teal text-paper border-teal";
          const shortcut = index < 9 ? String(index + 1) : null;
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() => onToggleTag(tag.id)}
              aria-pressed={isActive}
              aria-keyshortcuts={shortcut || undefined}
              title={shortcut ? `${tag.label} (${shortcut})` : tag.label}
              className={`flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-sm border font-body text-sm transition-all active:scale-95 ${
                isActive
                  ? activeClasses
                  : "bg-paper text-ink/70 border-rule hover:border-ink/40"
              }`}
            >
              <Icon size={14} />
              {tag.label}
              {showShortcutHints && shortcut && (
                <kbd
                  className={`hidden lg:inline-block ml-0.5 font-mono text-[10px] leading-none px-1 py-0.5 rounded-[2px] border ${
                    isActive ? "border-paper/40 text-paper/80" : "border-rule text-ink/40"
                  }`}
                >
                  {shortcut}
                </kbd>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Picks a font size from the text's length so long meanings or
 * phrases shrink to fit the fixed-height card instead of spilling out.
 */
function fitTextClass(text = "", base = "lg") {
  const len = String(text).length;
  if (base === "lg") {
    if (len <= 12) return "text-4xl sm:text-5xl";
    if (len <= 24) return "text-3xl sm:text-4xl";
    if (len <= 48) return "text-2xl sm:text-3xl";
    if (len <= 90) return "text-xl sm:text-2xl";
    return "text-lg";
  }
  if (len <= 24) return "text-2xl sm:text-3xl";
  if (len <= 48) return "text-xl sm:text-2xl";
  if (len <= 90) return "text-lg sm:text-xl";
  return "text-base";
}

/**
 * One side of the index card: paper, die-cut notch, and a header strip
 * above a single accent rule (like the red line on a real 3x5 card).
 * The content sits below the rule, so lines never run through the text.
 */
function CardFace({ back = false, active, headerLabel, headerText, children }) {
  return (
    <div
      className={`flip-face ${back ? "flip-face-back" : ""} absolute inset-0 bg-paper border border-rule rounded-sm shadow-[0_2px_0_0_rgba(43,38,34,0.08),0_12px_24px_-12px_rgba(43,38,34,0.18)] flex flex-col ${
        active ? "flip-face-active" : ""
      }`}
    >
      <CornerNotch />
      <div className="flex items-baseline gap-3 px-5 pt-3 pb-2 border-b border-accent/30 min-h-[40px] pr-8">
        <span className="font-mono text-[10px] uppercase tracking-widest text-ink/40 flex-shrink-0">
          {headerLabel}
        </span>
        {headerText && (
          <span className="font-display text-sm text-ink/60 truncate">{headerText}</span>
        )}
      </div>
      <div className="relative flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center px-6 py-4">
        {children}
      </div>
    </div>
  );
}

/** Decorative die-cut notch in the top-right corner — the card's signature detail. */
function CornerNotch() {
  return (
    <div
      aria-hidden="true"
      className="absolute top-0 right-0 w-5 h-5 bg-[#F6F1E7]"
      style={{
        clipPath: "polygon(100% 0, 0 0, 100% 100%)",
        boxShadow: "inset 1px -1px 0 0 rgba(43,38,34,0.15)",
      }}
    />
  );
}
