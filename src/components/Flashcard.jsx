/**
 * Flashcard.jsx
 * --------------
 * The interactive index-card component. Visual signature:
 *  - Proportioned and colored like a physical 3x5 index card.
 *  - Clicking ANYWHERE on the card boundary performs a 3D flip
 *    (rotateY) between the word side and the meaning side, rather than
 *    a simple fade — this is the app's signature interaction.
 *  - Tag buttons (Easy / Favorite + any custom tags) sit below the card
 *    so they're always reachable without flipping. Difficult and Done are
 *    the two big buttons under them (DeckControls.jsx).
 *    A card can hold MULTIPLE tags at once (e.g. "Easy" + "Done"); the
 *    only exception is Difficult/Easy, which are mutually exclusive —
 *    selecting one silently clears the other (enforced in
 *    utils/categoryTree.js, reflected here purely as visual state).
 *
 * Props:
 *  - card: the active flashcard object { id, word, meaning, example, exampleMeaning, statuses }
 *  - tags: the full active tag list (built-ins + custom), each { id, label, builtIn }
 *  - position: "3 / 24", shown in the card's header strip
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
 *  - onEdit: () => void, opens the word editor for this card
 *  - emptyState: rendered instead when there is no card
 */

import React from "react";
import {
  Heart,
  Sparkles,
  Tag as TagIcon,
  Volume2,
  Pencil,
} from "lucide-react";

// Tinted rather than filled, so a tagged card doesn't get a bright button
// competing with the word. Visual treatment for the built-in tags. Custom tags fall back to
// a generic ink-colored treatment with a plain tag icon.
const BUILT_IN_STYLES = {
  easy: { Icon: Sparkles, activeClasses: "bg-teal/10 text-teal" },
  favorite: { Icon: Heart, activeClasses: "bg-brass/10 text-brass" },
};

/** Marked with the big buttons in DeckControls.jsx instead. */
const MARK_IDS = ["difficult", "done"];

const CUSTOM_STYLE = { Icon: TagIcon, activeClasses: "bg-ink/10 text-ink" };

export default function Flashcard({
  card,
  tags,
  position,
  isRevealed,
  onToggleReveal,
  onToggleTag,
  reverseMode = false,
  direction = "next",
  dragOffset = 0,
  canSpeak = false,
  onSpeak,
  onEdit,
  emptyState = null,
}) {
  if (!card) return emptyState;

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
    <div className="flex-1 flex flex-col items-center justify-center w-full">
      {/* Above the card: its category, plus Listen and Edit */}
      <div className="w-full flex items-center gap-1 mb-1">
        <span className="flex-1 eyebrow truncate">{card.category}</span>
        {canSpeak && (
          <button
            type="button"
            onClick={onSpeak}
            disabled={!speakAvailable}
            aria-label={`Pronounce ${speakAvailable ? card.word : "word"}`}
            title={speakAvailable ? "Pronounce (P)" : "Flip the card to hear the word"}
            className="icon-btn"
          >
            <Volume2 size={18} />
          </button>
        )}
        <button type="button" onClick={onEdit} aria-label="Edit this word" title="Edit word" className="icon-btn">
          <Pencil size={16} />
        </button>
      </div>

      <div
        data-tour="card"
        className="relative w-full flex-1 min-h-[12rem] max-h-[27rem]"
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
        <div
          key={card.id}
          className={`absolute inset-0 ${direction === "previous" ? "card-enter-prev" : "card-enter-next"}`}
        >
          {/* The shadow and edge sit behind the flipping faces, not on them:
              some browsers cut them off around 3D-transformed elements. */}
          <div aria-hidden="true" className="absolute inset-0 border border-rule rounded-card shadow-study" />
          <div className="flip-perspective relative w-full h-full">
            <button
              type="button"
              data-flashcard
              onClick={onToggleReveal}
              aria-pressed={isRevealed}
              aria-label={isRevealed ? `${back.label}: ${back.text}. Tap to hide.` : `${front.label}: ${front.text}. Tap to reveal.`}
              className={`flip-card relative block w-full h-full cursor-pointer text-left select-none ${
                isRevealed ? "is-flipped" : ""
              }`}
            >
              {/* FRONT FACE */}
              <CardFace active={!isRevealed} headerLabel={front.label} position={position} hint="Tap to see the answer">
                <span
                  className={`font-display font-semibold text-ink text-center break-words ${fitTextClass(
                    front.text,
                    reverseMode ? "md" : "lg"
                  )}`}
                >
                  {front.text}
                </span>
              </CardFace>

              {/* BACK FACE — answer, plus the prompt repeated in the header strip */}
              <CardFace back active={isRevealed} headerLabel={back.label} headerText={front.text} position={position}>
                <span
                  className={`font-display font-semibold text-accent text-center break-words ${fitTextClass(
                    back.text,
                    reverseMode ? "lg" : "md"
                  )}`}
                >
                  {back.text}
                </span>
                {card.example && (
                  <p className="font-body text-[15px] text-ink/85 mt-4 italic max-w-sm text-center break-words">
                    &ldquo;{card.example}&rdquo;
                  </p>
                )}
                {card.exampleMeaning && (
                  <p className="font-body text-sm text-ink/65 mt-1 max-w-sm text-center break-words">
                    {card.exampleMeaning}
                  </p>
                )}
              </CardFace>
            </button>
          </div>
        </div>
      </div>

      {/* Tags: a card can hold several of these at once */}
      <div className="flex flex-wrap gap-1 sm:gap-1.5 mt-5 justify-center" role="group" aria-label="Tags for this card" data-tour="tags">
        {tags.map((tag, index) => {
          if (MARK_IDS.includes(tag.id)) return null;
          const isActive = Array.isArray(card.statuses) && card.statuses.includes(tag.id);
          const { Icon, activeClasses } = BUILT_IN_STYLES[tag.id] || CUSTOM_STYLE;
          const shortcut = index < 9 ? String(index + 1) : undefined;
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() => onToggleTag(tag.id)}
              aria-pressed={isActive}
              aria-keyshortcuts={shortcut}
              title={shortcut ? `${tag.label} (${shortcut})` : tag.label}
              className={`flex items-center gap-1 sm:gap-1.5 min-h-[40px] px-2.5 sm:px-3 rounded-full font-body text-xs sm:text-[13px] transition active:scale-95 ${
                isActive ? `${activeClasses} font-medium` : "text-ink/70 hover:bg-ink/[0.05] hover:text-ink"
              }`}
            >
              <Icon size={14} />
              {tag.label}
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
 * leading-snug leaves room for tall scripts (Bengali marks, "İ", "Ğ").
 */
function fitTextClass(text = "", base = "lg") {
  const len = String(text).length;
  if (base === "lg") {
    if (len <= 12) return "text-5xl sm:text-6xl leading-snug sm:leading-snug";
    if (len <= 24) return "text-3xl sm:text-4xl leading-snug sm:leading-snug";
    if (len <= 48) return "text-2xl sm:text-3xl leading-snug sm:leading-snug";
    if (len <= 90) return "text-xl sm:text-2xl leading-snug sm:leading-snug";
    return "text-lg";
  }
  if (len <= 24) return "text-4xl sm:text-5xl leading-snug sm:leading-snug";
  if (len <= 48) return "text-2xl sm:text-3xl leading-snug sm:leading-snug";
  if (len <= 90) return "text-lg sm:text-xl leading-snug sm:leading-snug";
  return "text-base";
}

/**
 * One side of the index card: a header strip
 * above a single hairline.
 * The content sits below the rule, so lines never run through the text.
 */
function CardFace({ back = false, active, headerLabel, headerText, position, hint, children }) {
  return (
    <div
      className={`flip-face ${back ? "flip-face-back" : ""} absolute inset-0 bg-surface border border-rule rounded-card flex flex-col overflow-hidden ${
        active ? "flip-face-active" : ""
      }`}
    >
      <div className="flex items-center gap-3 px-5 py-2 border-b border-rule/70 min-h-[44px]">
        <span className="eyebrow flex-shrink-0">
          {headerLabel}
        </span>
        {headerText && (
          <span className="font-display text-[15px] text-ink/75 truncate">{headerText}</span>
        )}
        <span className="ml-auto flex-shrink-0 font-mono text-xs text-ink/65">{position}</span>
      </div>
      <div className="relative flex-1 min-h-0 overflow-y-auto flex flex-col px-6 py-4">
        {/* my-auto rather than justify-center: long content then scrolls
            from its first line instead of being cut off at the top. */}
        <div className="my-auto flex flex-col items-center">{children}</div>
      </div>
      {hint && <p className="eyebrow pb-4 text-center">{hint}</p>}
    </div>
  );
}
