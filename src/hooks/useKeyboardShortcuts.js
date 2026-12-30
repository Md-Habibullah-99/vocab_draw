/**
 * useKeyboardShortcuts.js
 * ------------------------
 * Wires up global keyboard shortcuts for studying a deck hands-free:
 *
 *   Space / Enter   -> flip the current card (reveal/hide meaning)
 *   ArrowRight      -> next card
 *   ArrowLeft       -> previous card
 *   1 – 9           -> toggle the Nth tag on the current card
 *   G / L           -> mark as Done / Difficult and go to the next card,
 *                      or take that mark off
 *   P               -> pronounce the current word (when audio is on)
 *
 * Guards against firing while the user is typing in any text input,
 * textarea, select, or contenteditable element (e.g. the import
 * textarea, a category rename field, the regex pattern input) so
 * pressing Space to type a space character doesn't also flip the card
 * underneath whatever panel is open.
 *
 * Only active when `enabled` is true — the caller passes false while a
 * settings/import panel is open over the deck view, as an extra safety
 * net on top of the input-element check.
 */

import { useEffect } from "react";
import { hasOpenOverlay } from "./useDismiss";

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isTypingTarget(target) {
  if (!target) return false;
  if (TYPING_TAGS.has(target.tagName)) return true;
  if (target.isContentEditable) return true;
  return false;
}

export function useKeyboardShortcuts({
  onFlip,
  onNext,
  onPrevious,
  onToggleTagAt,
  onSpeak,
  onMark,
  enabled = true,
}) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event) => {
      if (isTypingTarget(event.target)) return;
      // A sheet or drawer is on top; keys belong to it.
      if (hasOpenOverlay()) return;
      // Leave browser/OS shortcuts (Ctrl+1 to switch tabs, etc.) alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Enter/Space on a focused button should press that button, not
      // also flip the card underneath it.
      if ((event.key === " " || event.key === "Enter") && event.target?.closest?.("button, a, [role='button']")) {
        if (!event.target.closest("[data-flashcard]")) return;
      }

      switch (event.key) {
        case " ":
        case "Spacebar":
        case "Enter":
          event.preventDefault();
          onFlip();
          break;
        case "ArrowRight":
          event.preventDefault();
          onNext();
          break;
        case "ArrowLeft":
          event.preventDefault();
          onPrevious();
          break;
        case "g":
        case "G":
          onMark?.("done");
          break;
        case "l":
        case "L":
          onMark?.("difficult");
          break;
        case "p":
        case "P":
          if (onSpeak) {
            event.preventDefault();
            onSpeak();
          }
          break;
        default:
          if (onToggleTagAt && /^[1-9]$/.test(event.key)) {
            event.preventDefault();
            onToggleTagAt(Number(event.key) - 1);
          }
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onFlip, onNext, onPrevious, onToggleTagAt, onSpeak, onMark, enabled]);
}
