/**
 * Tour.jsx
 * ---------
 * The guided tour: dims the page, lights up one real control at a time
 * and says what it's for. Each page has its own short tour, shown the
 * first time that page opens (App.jsx decides when), so nobody has to
 * remember six screens at once. Settings can replay it.
 *
 * A step points at `[data-tour="<target>"]`. Steps whose target isn't on
 * screen are left out (unless `always` is set), and a step without a
 * visible target is a centered card.
 *
 * Props:
 *  - page: a key of TOURS
 *  - onDone: () => void (finished this page's tour)
 *  - onSkip: () => void (no more tours, please)
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "../hooks/useDismiss";

export const TOURS = {
  study: [
    {
      title: "Welcome to Vocabulary Drawer",
      text: "A 30-second look at how to study. You can skip it, and replay it any time from Settings.",
    },
    { target: "card", title: "Your card", text: "Try to remember the meaning, then tap the card to see it." },
    {
      target: "grade",
      title: "How did it go?",
      text: "Knew it? Tap Done. Not yet? Tap Difficult, and find it later among your difficult words. Both move on to the next card. Tapped by mistake? Tap it again on that card.",
    },
    { target: "tags", title: "Tags", text: "Mark a word as easy or a favorite, or make your own tags in the deck list." },
    {
      target: "deck",
      title: "Choose what to study",
      text: "Pick a category here, or only the words you haven't learned yet.",
    },
    {
      target: "modes",
      title: "Mix it up",
      text: "Shuffle the order, or show the meaning first and guess the word.",
    },
    {
      target: "nav",
      title: "The rest of the app",
      text: "Add words is for new lists. Manage is for fixing and sorting the words you have.",
    },
  ],
  add: [
    {
      title: "Let's add some words",
      text: "Bring your own list, and the app turns it into flashcards. Here's how.",
    },
    { target: "ready", title: "No list yet?", text: "Pick from 1,000 ready-made words. Each has an example." },
    {
      target: "paste",
      title: "Paste your list here",
      text: "Or load a .txt, .pdf or .json file.",
    },
    {
      target: "format",
      title: "The format is found for you",
      text: "If the preview looks wrong, tap here and pick a preset that looks like your list.",
    },
    { target: "one-word", title: "Just one word?", text: "Type it in here." },
    { target: "add-button", title: "Then add them", text: "Check the preview, tap this, and start studying." },
  ],
  manage: [
    {
      target: "categories",
      title: "Your categories",
      text: "Tap one to see its words. There you can also rename or delete it.",
    },
    { target: "search", title: "Find a word", text: "Search every category at once, by word or meaning." },
    {
      target: "select", // only on screen once a category is open
      always: true,
      title: "Change many words at once",
      text: "In a category, tap Select, or press and hold a word, then move, tag or delete them together.",
    },
  ],
};

const MARGIN = 12;
const RING = 6;

/** The control may exist twice (top bar and bottom tabs); use the visible one. */
function findTarget(name) {
  return [...document.querySelectorAll(`[data-tour="${name}"]`)].find((el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && getComputedStyle(el).visibility !== "hidden";
  });
}

export default function Tour({ page, onDone, onSkip }) {
  const [steps, setSteps] = useState(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [bubbleTop, setBubbleTop] = useState(null);
  const bubbleRef = useRef(null);
  const step = steps?.[index];

  useDismiss(true, onSkip);

  useEffect(() => {
    // Let the page settle first (lists render, the card slides in).
    const timer = setTimeout(() => setSteps(TOURS[page].filter((s) => !s.target || s.always || findTarget(s.target))), 350);
    return () => clearTimeout(timer);
  }, [page]);

  useLayoutEffect(() => {
    if (!step) return undefined;
    const measure = () => {
      const el = step.target && findTarget(step.target);
      const box = el?.getBoundingClientRect();
      const screen = window.innerHeight;
      const height = bubbleRef.current.offsetHeight;
      setRect(box ? { top: box.top, left: box.left, width: box.width, height: box.height } : null);
      if (!box) return setBubbleTop((screen - height) / 2);
      // Below the control, else above it, else over its lower part.
      const below = box.bottom + RING + MARGIN;
      const above = box.top - RING - MARGIN - height;
      const fits = below + height + MARGIN <= screen ? below : above >= MARGIN ? above : screen - height - MARGIN;
      return setBubbleTop(fits);
    };
    if (step.target) findTarget(step.target)?.scrollIntoView({ block: "nearest" });
    measure();
    bubbleRef.current.querySelector("[data-next]").focus({ preventScroll: true });
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step]);

  if (!step) return null;
  const isLast = index === steps.length - 1;

  return createPortal(
    <div className="fixed inset-0 z-[65] font-body" role="dialog" aria-modal="true" aria-label="Tour">
      {rect ? (
        <div
          aria-hidden="true"
          className="absolute rounded-card ring-2 ring-accent transition-all duration-200"
          style={{
            top: rect.top - RING,
            left: rect.left - RING,
            width: rect.width + RING * 2,
            height: rect.height + RING * 2,
            boxShadow: "0 0 0 2px rgb(var(--c-accent)), 0 0 0 9999px rgb(0 0 0 / 0.65)",
          }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-black/65" />
      )}
      <div
        ref={bubbleRef}
        className="absolute inset-x-3 mx-auto max-w-sm rounded-card border border-rule bg-surface p-4 shadow-pop"
        style={{ top: bubbleTop ?? 0, visibility: bubbleTop === null ? "hidden" : "visible" }}
      >
        <div aria-live="polite">
          <h2 className="font-display text-lg font-semibold leading-snug text-ink">{step.title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink/75">{step.text}</p>
        </div>
        <div className="mt-3 flex items-center gap-1.5">
          <span className="mr-auto text-xs text-ink/60">
            {index + 1} of {steps.length}
          </span>
          {index === 0 ? (
            <button type="button" onClick={onSkip} className="btn btn-ghost px-3">
              Skip tour
            </button>
          ) : (
            <button type="button" onClick={() => setIndex(index - 1)} className="btn btn-ghost px-3">
              Back
            </button>
          )}
          <button
            type="button"
            data-next
            onClick={() => (isLast ? onDone() : setIndex(index + 1))}
            className="btn btn-primary"
          >
            {isLast ? "Got it, thanks" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
