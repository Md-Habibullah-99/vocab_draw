/**
 * useDismiss.js
 * --------------
 * One shared stack of everything open on top of the page (sheets,
 * drawers, menus). Escape and Android's back button both close whatever
 * is on top, and only that.
 */
import { useEffect, useRef } from "react";

const stack = [];

/** Closes the topmost overlay. Returns false if nothing was open. */
export function dismissTop() {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.current();
  return true;
}

export const hasOpenOverlay = () => stack.length > 0;

if (typeof window !== "undefined") {
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) dismissTop();
  });
}

export function useDismiss(isOpen, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;
    stack.push(closeRef);
    return () => {
      stack.splice(stack.indexOf(closeRef), 1);
    };
  }, [isOpen]);
}
