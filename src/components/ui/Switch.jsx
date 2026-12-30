import React from "react";

/** A small accessible toggle switch, styled to match the ink/accent palette. */
export default function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-10 h-6 rounded-full before:absolute before:-inset-2.5 before:content-[''] transition-colors flex-shrink-0 ${
        checked ? "bg-accent" : "bg-ink/25"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-surface shadow-sm transition-transform ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}
