/**
 * tailwind.config.js
 * -------------------
 * Design tokens. Every color resolves to a CSS variable (an "R G B"
 * triple) defined in src/index.css, once for light and once for dark, so
 * components never need `dark:` variants: `bg-paper` is right in both.
 *
 *   paper    page background          surface  raised cards, sheets, inputs
 *   ink      text                     rule     hairlines and borders
 *   accent   main action / difficult      sage     learned / done
 *   brass    favorite                 teal     easy, translations
 *
 * `paper` doubles as the text color on filled buttons (bg-accent
 * text-paper), which stays readable in dark mode because the fills get
 * lighter while paper gets darker.
 */
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: token("paper"),
        surface: token("surface"),
        ink: token("ink"),
        rule: token("rule"),
        accent: token("accent"),
        sage: token("sage"),
        brass: token("brass"),
        teal: token("teal"),
      },
      fontFamily: {
        display: ["Fraunces", "ui-serif", "Georgia", "serif"],
        body: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["IBM Plex Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        sm: "8px", // inputs, buttons, rows
        card: "18px", // flashcard, sheets, panels
      },
      boxShadow: {
        card: "0 1px 2px rgb(var(--c-shadow) / 0.08), 0 14px 32px -16px rgb(var(--c-shadow) / 0.32)",
        // The flashcard: lifted well clear of everything around it.
        study: "0 2px 4px rgb(var(--c-shadow) / 0.06), 0 28px 56px -20px rgb(var(--c-shadow) / 0.38)",
        pop: "0 4px 12px rgb(var(--c-shadow) / 0.12), 0 24px 48px -16px rgb(var(--c-shadow) / 0.4)",
      },
    },
  },
  plugins: [],
};
