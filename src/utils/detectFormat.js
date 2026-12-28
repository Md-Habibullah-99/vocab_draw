/**
 * detectFormat.js
 * ----------------
 * Guesses how a pasted word list is laid out, so most people never open
 * the format options. Returns the matching format choice for ImportPanel,
 * or null for an empty text. Lists that fit no strict format, or mix
 * several, get the flexible "smart" preset (smartParser.js).
 *
 *   { mode: "preset", preset }
 *   { mode: "easy", wordSeparatorId, wordCustomValue, hasExampleLine }
 */

// In order of how unlikely each is to turn up inside ordinary words.
const SEPARATORS = [
  { id: "tab", test: "\t" },
  { id: "arrow", test: "->" },
  { id: "pipe", test: "|" },
  { id: "custom", value: "—", test: "—" },
  { id: "custom", value: "–", test: "–" },
  { id: "custom", value: "=", test: "=" },
  { id: "dash", test: " - " },
  { id: "colon", test: ":" },
  { id: "comma", test: "," },
];

const share = (lines, predicate) => lines.filter(predicate).length / lines.length;
const isSentence = (text) => /[.!?।…]["”']?$/.test(text.trim());

export function detectFormat(rawText) {
  const lines = rawText
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .slice(0, 200);
  if (lines.length === 0) return null;
  const smart = { mode: "preset", preset: "smart" };

  const numbered = lines.filter((l) => /^\s*\d+\.\s+\S/.test(l));
  if (numbered.length / lines.length >= 0.3) {
    // "1. word - meaning": the numbers are only decoration.
    const hasSeparator = share(numbered, (l) => SEPARATORS.some(({ id, test }) => id !== "comma" && l.includes(test)));
    return hasSeparator >= 0.6 ? smart : { mode: "preset", preset: "numbered" };
  }
  // A mix of separators, bullets or brackets.
  if (share(lines, (l) => /^\s*([-*•●▪◦‣]|\d+\))\s/.test(l) || /\S\s*\([^()]+\)\s*$/.test(l)) >= 0.4) {
    return smart;
  }
  if (share(lines, (l) => /^\s*"[^"]+"\s+"[^"]+"\s*$/.test(l)) >= 0.6) {
    return { mode: "preset", preset: "quoted-space" };
  }

  // Example sentences usually hold commas of their own, so a comma only
  // counts as the separator when the list has no sentences.
  const sentences = share(lines, isSentence);
  for (const { id, value = "", test } of SEPARATORS) {
    if (id === "comma" && sentences > 0.2) continue;
    const matching = lines.filter((l) => l.includes(test));
    if (matching.length / lines.length < 0.6) continue;

    // Word line, example line, word line, example line…?
    const left = matching.map((l) => l.slice(0, l.indexOf(test)));
    const wordLines = left.filter((_, i) => i % 2 === 0);
    const exampleLines = left.filter((_, i) => i % 2 === 1);
    const hasExampleLine =
      exampleLines.length > 0 &&
      share(exampleLines, isSentence) >= 0.6 &&
      share(wordLines, isSentence) <= 0.3;
    // Only some words have an example, so lines can't be paired up blindly.
    if (!hasExampleLine && sentences > 0.1) return smart;
    return { mode: "easy", wordSeparatorId: id, wordCustomValue: value, hasExampleLine };
  }

  // "Word Meaning" with an example under every word pairs up strictly.
  // With only some examples, or none, the flexible preset does better.
  if (sentences >= 0.45 && share(lines, (l) => /\S\s+\S/.test(l.trim())) >= 0.6) {
    return { mode: "preset", preset: "space-pair" };
  }
  return smart;
}
