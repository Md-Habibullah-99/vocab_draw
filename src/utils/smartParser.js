/**
 * smartParser.js
 * ---------------
 * The flexible presets. Real word lists are rarely consistent, so these
 * read each line on its own terms: leading numbers and bullets are
 * dropped, the separator may differ from line to line, and lines that
 * aren't words become example sentences or category names.
 *
 * Layouts (`layout`):
 *  - "auto"     any of the shapes below, mixed; also "Word Meaning"
 *  - "pair"     Word - Meaning, one per line, never an example
 *  - "example"  Word - Meaning, then an example sentence (when there is one)
 *  - "columns"  Word | Meaning | Example | Example meaning
 *  - "lines"    Word on one line, Meaning on the next
 *
 * `separator` is "auto" or one of SEPARATOR_CHOICES' ids.
 */

const BULLET = /^\s*(?:[([]?\d+\s*[.)\]:](?!\d)|\d+\s+[-–—]\s|[-–—*•●▪◦‣✓✔]\s)\s*/u;
const SENTENCE_END = /[.!?।؟。！？…]["”'’)]*$/u;
const SENTENCE_SPLIT = /([.!?।؟…]["”'’]*)\s+(?=\S)/u;

export const SEPARATOR_CHOICES = [
  { id: "auto", label: "Any" },
  { id: "dash", label: "-" },
  { id: "colon", label: ":" },
  { id: "equals", label: "=" },
  { id: "arrow", label: "→" },
  { id: "comma", label: "," },
  { id: "semicolon", label: ";" },
  { id: "pipe", label: "|" },
  { id: "tab", label: "Tab" },
];

// In order of how unlikely each is to turn up inside ordinary words.
// Dashes need a space around them, so "well-known" stays whole.
const SEPARATORS = [
  { id: "tab", re: /\t+/ },
  { id: "arrow", re: /\s*(?:->|=>|→|⇒)\s*/ },
  { id: "pipe", re: /\s*\|\s*/ },
  { id: "equals", re: /\s*=\s*/ },
  { id: "dash", re: /\s+[-–—]+\s+|\s*[–—]\s*/ },
  { id: "semicolon", re: /\s*;\s*/ },
  { id: "colon", re: /\s*[:：]\s*/ },
  { id: "comma", re: /\s*[,،，]\s*/ },
];

const clean = (text) => text.trim().replace(/^["“”']+|["“”']+$/g, "").trim();
const isSentence = (text) => SENTENCE_END.test(text.trim());

/** Headers come as "Fruits", "Fruits:", "# Fruits", "[Fruits]" or "== Fruits ==". */
const cleanHeader = (line) =>
  line.replace(/^[\s#=*_[\]]+|[\s:=*_[\]]+$/g, "").trim() || line.trim();

const isAllCaps = (line) => line === line.toUpperCase() && line !== line.toLowerCase();

/** Splits at the first separator that leaves text on both sides, or null. */
function splitPair(line, separator) {
  const quoted = /^["“]([^"“”]+)["”]\s+["“]([^"“”]+)["”]$/.exec(line);
  if (quoted && separator === "auto") return [quoted[1].trim(), quoted[2].trim()];

  for (const { id, re } of SEPARATORS) {
    if (separator !== "auto" && separator !== id) continue;
    // The commas in an ordinary sentence don't separate anything.
    if (id === "comma" && separator === "auto" && isSentence(line)) continue;
    const match = re.exec(line);
    if (!match) continue;
    const left = clean(line.slice(0, match.index));
    const right = clean(line.slice(match.index + match[0].length));
    if (left && right) return [left, right];
  }

  if (separator === "auto") {
    const brackets = /^(.+?)\s*[([（]([^()[\]（）]+)[)\]）]$/.exec(line);
    if (brackets) return [clean(brackets[1]), clean(brackets[2])];
  }
  return null;
}

/** "Evet, biliyorum. Yes, I know." -> the sentence and its translation. */
function splitExample(line, separator) {
  const pair = splitPair(line, separator);
  if (pair && isSentence(pair[0])) return pair;
  const match = SENTENCE_SPLIT.exec(line);
  if (!match) return [line, ""];
  const end = match.index + match[1].length;
  return [line.slice(0, end).trim(), line.slice(end).trim()];
}

function splitFirstSpace(line) {
  const match = /^(\S+)\s+(.+)$/.exec(line);
  return match && [clean(match[1]), clean(match[2])];
}

export function parseSmart(rawText, { layout = "auto", separator = "auto" } = {}) {
  const lines = rawText.split(/\r?\n/);
  const cards = [];
  let category = "Uncategorized";
  let last = null; // the card an example line would belong to

  const add = (word, meaning, example = "", exampleMeaning = "") => {
    last = { category, word, meaning, example, exampleMeaning, statuses: [] };
    cards.push(last);
  };
  const setCategory = (line) => {
    category = cleanHeader(line);
    last = null;
  };

  if (layout === "columns") {
    const chosen = separator === "auto" ? columnSeparator(lines) : separator;
    const { re } = SEPARATORS.find((s) => s.id === chosen);
    const splitter = chosen === "tab" ? "\t" : re;
    for (const raw of lines) {
      if (!raw.trim()) continue;
      const cells = splitCells(raw, chosen, splitter);
      if (cells[0] && cells[1]) add(...cells.slice(0, 4));
      else setCategory(cells[0] || raw);
    }
    return cards;
  }

  if (layout === "lines") {
    let word = null;
    for (const raw of lines) {
      const line = raw.replace(BULLET, "").trim();
      if (!line) {
        // A lone line between blank lines is a category name.
        if (word) setCategory(word);
        word = null;
      } else if (word === null && (/^[#[]|:$/.test(raw.trim()) || (isAllCaps(line) && line.length > 3))) {
        setCategory(line);
      } else if (word === null) {
        word = line;
      } else {
        add(clean(word), clean(line));
        word = null;
      }
    }
    return cards;
  }

  // With no separators to be found, the first space is the separator.
  const content = lines.map((l) => l.replace(BULLET, "").trim()).filter(Boolean);
  const words = content.filter((l) => !isSentence(l));
  const paired = words.filter((l) => splitPair(l, separator)).length;
  const bySpace = layout === "auto" && separator === "auto" && paired < words.length * 0.4;
  const takesExamples = layout !== "pair";

  for (const raw of lines) {
    const line = raw.replace(BULLET, "").trim();
    if (!line) continue;
    const wasListed = line !== raw.trim();
    const pair = bySpace ? null : splitPair(line, separator);

    // An example has the word line's shape too, but starts with a sentence.
    const looksLikeExample = pair ? isSentence(pair[0]) : isSentence(line);
    if (takesExamples && last && !last.example && !wasListed && looksLikeExample) {
      [last.example, last.exampleMeaning] = splitExample(line, separator);
      continue;
    }
    if (/^#|^\[.*\]$|:$/.test(raw.trim())) {
      setCategory(raw);
    } else if (pair) {
      add(...pair);
    } else if (bySpace && !(isAllCaps(line) && !wasListed) && splitFirstSpace(line)) {
      add(...splitFirstSpace(line));
    } else if (!wasListed && !looksLikeExample) {
      setCategory(line);
    }
    // Anything else (a stray sentence) belongs to no word, so it's skipped.
  }
  return cards;
}

/** Whichever separator most lines have, counting only the usual column ones. */
function columnSeparator(lines) {
  const filled = lines.filter((l) => l.trim());
  const score = (id) => {
    const { re } = SEPARATORS.find((s) => s.id === id);
    return filled.filter((l) => re.test(l)).length;
  };
  return ["tab", "pipe", "semicolon", "comma", "dash", "colon", "equals", "arrow"].reduce(
    (best, id) => (score(id) > score(best) ? id : best),
    "tab",
  );
}

/** Splits a row into cells. In CSV, quoted cells may contain the separator. */
function splitCells(line, separator, splitter) {
  const mark = { comma: ",", semicolon: ";" }[separator];
  if (!mark || !line.includes('"')) {
    // Markdown table rows also start with the separator.
    return line.replace(/^\s*\|/, "").split(splitter).map(clean);
  }
  const cells = [""];
  let inQuotes = false;
  for (const char of line) {
    if (char === '"') inQuotes = !inQuotes;
    else if (char === mark && !inQuotes) cells.push("");
    else cells[cells.length - 1] += char;
  }
  return cells.map(clean);
}
