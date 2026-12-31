/**
 * ImportPanel.jsx
 * ----------------
 * The import screen. Shown when there are no cards yet, or via "Add
 * words" later. Supports:
 *
 *  - Automatic format detection (utils/detectFormat.js): pasting or
 *    loading a list picks the format, until the learner picks one.
 *  - "Preset" mode (default) — pick the example that looks like your
 *    list. The flexible ones cope with mixed lists (smartParser.js).
 *  - "Easy" mode ("Questions") — answer two plain-language
 *    questions ("what separates the word from its meaning?", "is
 *    there an example line?") and a regex is generated for you behind
 *    the scenes. No regex knowledge required. Includes a live preview
 *    that parses the first couple of lines as you type/choose.
 *  - For any format: swap word and meaning, and pick a category for
 *    lists that don't name one.
 *  - "Advanced" mode — write your own regex with named groups, for
 *    formats the easy builder can't express.
 *  - Loading a .txt or .pdf file (text is extracted, then run through
 *    the same format pipeline as pasted text).
 *  - Loading a .json file that already contains structured cards.
 *  - Saving the current format (any of the three modes) as a named
 *    profile for reuse next time.
 *
 * Props:
 *  - onImport: (cards: Array) => void — called with the parsed array
 *  - categories: existing category names, suggested for new words
 *  - formatProfiles: saved custom profiles (from useFlashcards)
 *  - onSaveFormatProfile: (profile) => void
 *  - onDeleteFormatProfile: (profileId) => void
 *  - onAddSingleWord: () => void — opens the one-word editor
 *  - onOpenReadyWords: () => void — the ready-made words (ReadyWordsPage.jsx)
 *  - onRestoreFromCloud: () => void — set only while there are no words yet
 */

import React, { useState, useRef, useMemo, useEffect, useDeferredValue } from "react";
import { ArrowLeftRight, BookOpen, Upload, ChevronDown, ChevronRight, Cloud, Save, Trash2, AlertCircle, Plus, Sparkles, X } from "lucide-react";
import { parseWithProfile, PRESETS } from "../utils/formatProfiles";
import { readTextFile, extractPdfText, readJsonFile, getFileExtension } from "../utils/fileImport";
import { SEPARATOR_OPTIONS, buildEasyProfile, describeEasyProfile } from "../utils/easyFormatBuilder";
import { detectFormat } from "../utils/detectFormat";
import { SEPARATOR_CHOICES } from "../utils/smartParser";
import RegexHighlightPreview from "./RegexHighlightPreview";
import FormatBuilder from "./FormatBuilder";
import { useConfirm } from "./ui/Confirm";

const PREVIEW_COUNT = 5;

const EASY_PLACEHOLDER = `BASIC NOUNS AND ADJECTIVES
Evet Yes
Evet, biliyorum. Yes, I know.`;

const SAMPLE_TEXT = `FIRST WORDS
1. Merhaba Hello
Merhaba, nasılsın? Hello, how are you?
2. Teşekkürler Thanks
Yardımın için teşekkürler. Thanks for your help.
3. Evet Yes
Evet, biliyorum. Yes, I know.
4. Hayır No
Hayır, istemiyorum. No, I don't want it.

EVERYDAY THINGS
5. Su Water
Bir bardak su lütfen. A glass of water please.
6. Ekmek Bread
Ekmek taze. The bread is fresh.
7. Kitap Book
Bu benim kitabım. This is my book.
8. Ev House
Ev çok büyük. The house is very big.`;

const REGEX_PLACEHOLDER = String.raw`(?<word>\w+)\s+(?<meaning>\w+)\n(?<example>[^\n]+)`;

/** The multi-line patterns expect \n line ends; Windows files have \r\n. */
const normalizeLines = (raw) => raw.replace(/\r\n?/g, "\n");

function hasUncategorized(text, profile) {
  try {
    return parseWithProfile(text, profile).some((c) => c.category === "Uncategorized");
  } catch {
    return false;
  }
}

/** Small radio-style chip used for separator choices in the Easy builder. */
function SeparatorChips({ value, customValue, onChange, onCustomChange, idPrefix }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {SEPARATOR_OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`px-3 min-h-[36px] rounded-full text-xs font-body border transition-colors ${
            value === opt.id
              ? "bg-ink/[0.08] text-ink border-ink/50 font-medium"
              : "border-rule text-ink/70 hover:border-ink/40"
          }`}
        >
          {opt.display}
        </button>
      ))}
      {value === "custom" && (
        <input
          type="text"
          value={customValue}
          onChange={(e) => onCustomChange(e.target.value)}
          placeholder="type it here, e.g. ::"
          maxLength={6}
          className={`px-3 min-h-[36px] rounded-full bg-surface text-ink text-xs font-mono border border-rule w-36 focus:outline-none focus:border-accent ${idPrefix}`}
        />
      )}
    </div>
  );
}

export default function ImportPanel({
  onImport,
  categories = [],
  formatProfiles = [],
  onSaveFormatProfile,
  onDeleteFormatProfile,
  onAddSingleWord,
  onOpenReadyWords,
  onRestoreFromCloud,
}) {
  const [text, setText] = useState("");
  const confirm = useConfirm();
  const askClearText = async () => {
    // The sample is one tap away, so losing it doesn't matter.
    const ok =
      text === SAMPLE_TEXT ||
      (await confirm({
        title: "Clear your list?",
        message: "The text in the box will be removed. Words you already added stay.",
        confirmLabel: "Clear",
      }));
    if (!ok) return;
    setText("");
    setError(null);
  };
  const askDeleteFormat = async (profile) => {
    const ok = await confirm({
      title: "Delete saved format?",
      message: `“${profile.name}” will be deleted. Your words aren't affected.`,
      confirmLabel: "Delete format",
    });
    if (ok) onDeleteFormatProfile?.(profile.id);
  };
  const [error, setError] = useState(null);
  const [formatMode, setFormatMode] = useState("preset"); // 'easy' | 'preset' | 'regex' | 'builder'
  const [preset, setPreset] = useState("smart");
  const [separator, setSeparator] = useState("auto"); // for the flexible presets
  const [isSwapped, setIsSwapped] = useState(false);
  const [category, setCategory] = useState("");
  const [regexPattern, setRegexPattern] = useState("");
  const [regexFlags, setRegexFlags] = useState("m");
  const [showFormatPanel, setShowFormatPanel] = useState(false);
  // Follow detectFormat() until the learner picks a format themselves.
  const [isAutoFormat, setIsAutoFormat] = useState(true);
  const [saveProfileName, setSaveProfileName] = useState("");
  const fileInputRef = useRef(null);

  // State produced by the Drag & Drop builder (Requirement 2). Kept
  // separate from regexPattern/regexFlags so switching to "builder"
  // mode never clobbers whatever the learner had typed in "Advanced".
  const [builderPattern, setBuilderPattern] = useState("");
  const [builderFlags, setBuilderFlags] = useState("gm");
  const [builderDescription, setBuilderDescription] = useState("");
  const [builderUsable, setBuilderUsable] = useState(false);

  const handleBuilderChange = (pattern, flags, description, usable) => {
    setBuilderPattern(pattern);
    setBuilderFlags(flags);
    setBuilderDescription(description);
    setBuilderUsable(usable);
  };

  // Easy-builder answers
  const [wordSeparatorId, setWordSeparatorId] = useState("space");
  const [wordCustomValue, setWordCustomValue] = useState("");
  const [hasExampleLine, setHasExampleLine] = useState(true);
  const [sameExampleSeparator, setSameExampleSeparator] = useState(true);
  const [exampleSeparatorId, setExampleSeparatorId] = useState("space");
  const [exampleCustomValue, setExampleCustomValue] = useState("");

  const easyAnswers = {
    wordSeparatorId,
    wordCustomValue,
    hasExampleLine,
    exampleSeparatorId: sameExampleSeparator ? wordSeparatorId : exampleSeparatorId,
    exampleCustomValue: sameExampleSeparator ? wordCustomValue : exampleCustomValue,
  };

  // Large lists parse on every keystroke otherwise.
  const deferredText = useDeferredValue(text);

  useEffect(() => {
    if (!isAutoFormat || !deferredText.trim()) return;
    const detected = detectFormat(deferredText);
    if (detected) applyProfile(detected);
  }, [deferredText, isAutoFormat]);

  const presetLayout = PRESETS.find((p) => p.id === preset)?.layout;

  // Builds the actual profile to run, depending on which mode is active.
  const formatProfile = useMemo(() => {
    if (formatMode === "easy") {
      try {
        return buildEasyProfile(easyAnswers);
      } catch {
        return null; // not enough info yet (e.g. custom separator left blank)
      }
    }
    if (formatMode === "regex") {
      return { mode: "regex", pattern: regexPattern, flags: regexFlags };
    }
    if (formatMode === "builder") {
      if (!builderUsable) return null; // needs at least [word] and [meaning] chips placed
      return { mode: "regex", pattern: builderPattern, flags: builderFlags };
    }
    return { mode: "preset", preset, separator };
  }, [
    formatMode,
    easyAnswers,
    regexPattern,
    regexFlags,
    preset,
    separator,
    builderPattern,
    builderFlags,
    builderUsable,
  ]);

  const activeProfile = useMemo(
    () => formatProfile && { ...formatProfile, swap: isSwapped, category: category.trim() },
    [formatProfile, isSwapped, category],
  );

  // Live preview: try parsing just the textarea's content (or, if it's
  // empty, the relevant placeholder) so the learner can see whether
  // their format choice actually works BEFORE clicking the main button.
  const hasText = deferredText.trim().length > 0;
  const previewSource = hasText
    ? deferredText
    : formatMode === "easy"
      ? EASY_PLACEHOLDER
      : formatMode === "preset"
        ? PRESETS.find((p) => p.id === preset)?.sample
        : formatMode === "builder"
          ? EASY_PLACEHOLDER
          : "";

  const preview = useMemo(() => {
    if (!activeProfile || !previewSource) return { ok: false, cards: [], error: null };
    try {
      const cards = parseWithProfile(previewSource, activeProfile);
      return { ok: true, cards, error: null };
    } catch (err) {
      return { ok: false, cards: [], error: err.message };
    }
  }, [activeProfile, previewSource]);

  const applyProfile = (profile) => {
    if ("swap" in profile) setIsSwapped(!!profile.swap); // saved formats only, not detected ones
    if (profile.mode === "easy") {
      setFormatMode("easy");
      setWordSeparatorId(profile.wordSeparatorId || "space");
      setWordCustomValue(profile.wordCustomValue || "");
      setHasExampleLine(!!profile.hasExampleLine);
      const sameSep = !profile.exampleSeparatorId || profile.exampleSeparatorId === profile.wordSeparatorId;
      setSameExampleSeparator(sameSep);
      setExampleSeparatorId(profile.exampleSeparatorId || profile.wordSeparatorId || "space");
      setExampleCustomValue(profile.exampleCustomValue || "");
      return;
    }
    setFormatMode(profile.mode);
    if (profile.mode === "preset") {
      setPreset(profile.preset || "smart");
      setSeparator(profile.separator || "auto");
    }
    if (profile.mode === "regex") {
      setRegexPattern(profile.pattern || "");
      setRegexFlags(profile.flags || "m");
    }
  };

  const handleParseText = (rawText) => {
    if (!activeProfile) {
      setError("Finish setting up the format first.");
      return;
    }
    try {
      const cards = parseWithProfile(rawText, activeProfile);
      setError(null);
      onImport(cards);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const extension = getFileExtension(file);

    try {
      if (extension === "json") {
        const cards = await readJsonFile(file);
        setError(null);
        onImport(cards);
        return;
      }

      if (extension === "pdf") {
        const extracted = await extractPdfText(file);
        setText(normalizeLines(extracted));
        setError(null);
        return;
      }

      const raw = await readTextFile(file);
      setText(normalizeLines(raw));
      setError(null);
    } catch (err) {
      setError(err.message || "Could not read this file.");
    } finally {
      event.target.value = "";
    }
  };

  const handleSaveProfile = () => {
    if (!saveProfileName.trim()) return;
    const profileToSave =
      formatMode === "easy"
        ? { mode: "easy", ...easyAnswers, swap: isSwapped, name: saveProfileName.trim() }
        : { ...formatProfile, swap: isSwapped, name: saveProfileName.trim() };
    onSaveFormatProfile?.(profileToSave);
    setSaveProfileName("");
  };

  const currentFormatSummary =
    formatMode === "regex"
      ? "Advanced (custom regex)"
      : formatMode === "preset"
        ? PRESETS.find((p) => p.id === preset)?.label
        : formatMode === "builder"
          ? builderDescription || "Drag & Drop builder (not set up yet)"
          : describeEasyProfile(easyAnswers);

  const chooseMode = (mode) => {
    setIsAutoFormat(false);
    setFormatMode(mode);
  };

  // Only lists without category names of their own need one picked.
  const needsCategory = hasText && !!formatProfile && preview.ok && hasUncategorized(deferredText, formatProfile);
  const cardCount = hasText && preview.ok ? preview.cards.length : 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h1 className="font-display font-semibold text-2xl leading-tight text-ink">Add words</h1>
              <p className="text-sm text-ink/65">Paste a word list, or load a .txt, .pdf or .json file.</p>
            </div>
            <button type="button" data-tour="one-word" onClick={onAddSingleWord} className="btn btn-outline flex-shrink-0">
              <Plus size={16} />
              One word
            </button>
          </div>

          {onRestoreFromCloud && (
            <button type="button" onClick={onRestoreFromCloud} className="btn btn-outline w-full mb-4">
              <Cloud size={16} />
              Sign in to get your words
            </button>
          )}

          <button
            type="button"
            data-tour="ready"
            onClick={onOpenReadyWords}
            className="panel w-full flex items-center gap-3 mb-4 px-4 py-3 text-left hover:border-ink/40 transition-colors"
          >
            <BookOpen size={18} className="flex-shrink-0 text-ink/65" />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-ink">Ready-made words</span>
              <span className="block text-xs text-ink/65">1,000 common words in 7 languages, with examples</span>
            </span>
            <ChevronRight size={16} className="flex-shrink-0 text-ink/65" />
          </button>

          <div data-tour="paste" className="panel overflow-hidden focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              aria-label="Word list"
              placeholder={
                formatMode === "easy" || formatMode === "builder"
                  ? EASY_PLACEHOLDER
                  : formatMode === "preset"
                    ? PRESETS.find((p) => p.id === preset)?.sample
                    : REGEX_PLACEHOLDER
              }
              rows={9}
              className="block w-full resize-y bg-transparent px-4 py-3 font-mono text-base sm:text-sm leading-relaxed text-ink placeholder:text-ink/40 focus:outline-none"
            />
            <div className="flex items-center gap-1 px-1.5 border-t border-rule">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn btn-ghost px-3"
              >
                <Upload size={15} />
                Load file
              </button>
              {text ? (
                <button
                  type="button"
                  onClick={askClearText}
                  className="btn btn-ghost px-3 ml-auto"
                >
                  <X size={15} />
                  Clear
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsAutoFormat(true);
                    setText(SAMPLE_TEXT);
                  }}
                  className="btn btn-ghost px-3 ml-auto"
                >
                  <Sparkles size={15} />
                  Try a sample
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.pdf,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {error && (
            <p className="text-sm text-accent mt-2" role="alert">
              {error}
            </p>
          )}

          {/* What the current format makes of the text */}
          {hasText && (
            <div className="mt-4">
              {preview.ok ? (
                <>
                  <h2 className="eyebrow mb-1.5">
                    Preview{cardCount > PREVIEW_COUNT && `, first ${PREVIEW_COUNT} of ${cardCount}`}
                  </h2>
                  <ul className="panel divide-y divide-rule/70">
                    {preview.cards.slice(0, PREVIEW_COUNT).map((c) => (
                      <li key={c.id} className="px-4 py-2.5">
                        <p className="flex items-baseline gap-2 min-w-0">
                          <span className="font-display font-medium text-ink truncate">{c.word || "—"}</span>
                          <span className="text-sm text-ink/70 truncate">{c.meaning || "—"}</span>
                          <span className="ml-auto pl-2 text-xs text-ink/60 truncate max-w-[40%]">
                            {c.category}
                          </span>
                        </p>
                        {c.example && (
                          <p className="text-xs text-ink/60 truncate">
                            {c.example}
                            {c.exampleMeaning && ` · ${c.exampleMeaning}`}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="flex items-start gap-2 text-sm text-accent bg-accent/10 px-3.5 py-3 rounded-sm">
                  <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
                  {preview.error || "Finish setting up the format below to see your words."}
                </p>
              )}
            </div>
          )}

          {hasText && preview.ok && (
            <div className="mt-3 flex flex-col gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={isSwapped}
                onClick={() => setIsSwapped((v) => !v)}
                className={`btn self-start border ${
                  isSwapped ? "border-accent bg-accent/10 text-accent" : "border-rule bg-surface text-ink/80"
                }`}
              >
                <ArrowLeftRight size={16} />
                Swap word and meaning
              </button>
              {needsCategory && (
                <label className="flex flex-col gap-1">
                  <span className="eyebrow">Put these words in</span>
                  <input
                    type="text"
                    list="import-categories"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Category name (optional)"
                    className="field"
                  />
                  <datalist id="import-categories">
                    {categories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </label>
              )}
            </div>
          )}

          {/* Format selector toggle */}
          <button
            type="button"
            data-tour="format"
            onClick={() => setShowFormatPanel((v) => !v)}
            aria-expanded={showFormatPanel}
            className="panel w-full flex items-center justify-between gap-3 mt-4 px-4 py-2.5 text-left hover:border-ink/40 transition-colors"
          >
            <span className="min-w-0">
              <span className="eyebrow block">
                Format{isAutoFormat && hasText ? ", detected automatically" : ""}
              </span>
              <span className="block text-sm text-ink truncate">{currentFormatSummary}</span>
            </span>
            <span className="flex items-center gap-1 text-sm text-accent flex-shrink-0">
              {showFormatPanel ? "Hide" : "Change"}
              <ChevronDown
                size={15}
                className={`transition-transform ${showFormatPanel ? "rotate-180" : ""}`}
              />
            </span>
          </button>

          {showFormatPanel && (
            <div className="panel p-4 mt-2">
              {!isAutoFormat && (
                <button
                  type="button"
                  onClick={() => {
                    chooseMode("preset");
                    setPreset("smart");
                    setSeparator("auto");
                    setIsAutoFormat(true);
                  }}
                  className="btn btn-ghost w-full mb-2"
                >
                  <Sparkles size={15} />
                  Detect the format automatically
                </button>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-4">
                {[
                  { id: "preset", label: "Presets" },
                  { id: "easy", label: "Questions" },
                  { id: "builder", label: "Build your own" },
                  { id: "regex", label: "Regex" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => chooseMode(m.id)}
                    aria-pressed={formatMode === m.id}
                    className={`min-h-[42px] px-2 rounded-sm text-sm border transition-colors ${
                      formatMode === m.id
                        ? "bg-ink/[0.08] text-ink border-ink/50 font-medium"
                        : "border-rule text-ink/75 hover:border-ink/40"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* ----- EASY MODE: plain-language questions, no regex shown ----- */}
              {formatMode === "easy" && (
                <div className="flex flex-col gap-4">
                  <p className="text-xs text-ink/65 -mt-1">
                    Answer two quick questions about how your list is laid out — no code needed. Each entry
                    should look like:{" "}
                    <span className="font-mono text-[11px] bg-ink/[0.06] px-1 rounded">
                      Word [separator] Meaning
                    </span>
                  </p>

                  <div>
                    <label className="text-sm font-body font-medium text-ink block mb-1.5">
                      1. What separates the word from its meaning?
                    </label>
                    <SeparatorChips
                      value={wordSeparatorId}
                      customValue={wordCustomValue}
                      onChange={(id) => {
                        setIsAutoFormat(false);
                        setWordSeparatorId(id);
                      }}
                      onCustomChange={(value) => {
                        setIsAutoFormat(false);
                        setWordCustomValue(value);
                      }}
                      idPrefix="word-sep"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-2 text-sm font-body font-medium text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasExampleLine}
                        onChange={(e) => {
                          setIsAutoFormat(false);
                          setHasExampleLine(e.target.checked);
                        }}
                      />
                      2. Does each word have an example sentence on the next line?
                    </label>

                    {hasExampleLine && (
                      <div className="mt-2 ml-6 flex flex-col gap-2">
                        <label className="flex items-center gap-2 text-xs text-ink/60 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sameExampleSeparator}
                            onChange={(e) => {
                              setIsAutoFormat(false);
                              setSameExampleSeparator(e.target.checked);
                            }}
                          />
                          The example line uses the same separator
                        </label>
                        {!sameExampleSeparator && (
                          <SeparatorChips
                            value={exampleSeparatorId}
                            customValue={exampleCustomValue}
                            onChange={setExampleSeparatorId}
                            onCustomChange={setExampleCustomValue}
                            idPrefix="example-sep"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ----- PRESET MODE ----- */}
              {formatMode === "preset" && (
                <>
                  <div role="radiogroup" aria-label="Preset" className="grid grid-cols-2 gap-2">
                    {PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={preset === p.id}
                        onClick={() => {
                          setIsAutoFormat(false);
                          setPreset(p.id);
                          setSeparator("auto");
                        }}
                        className={`flex flex-col min-w-0 rounded-sm border p-2.5 text-left transition-colors ${
                          preset === p.id
                            ? "border-accent bg-accent/10 ring-1 ring-accent"
                            : "border-rule hover:border-ink/40"
                        }`}
                      >
                        <span className="block text-sm font-medium text-ink">{p.label}</span>
                        <span className="block text-xs text-ink/65 mb-auto">{p.description}</span>
                        <span className="mt-2 block overflow-hidden rounded-[6px] bg-ink/[0.06] px-2 py-1.5 font-mono text-[11px] leading-relaxed text-ink/80 whitespace-pre">
                          {p.sample}
                        </span>
                      </button>
                    ))}
                  </div>
                  {["auto", "pair", "example", "columns"].includes(presetLayout) && (
                    <div className="mt-4">
                      <p className="text-sm font-medium text-ink mb-1.5">Sign between the word and its meaning</p>
                      <div className="flex flex-wrap gap-1.5">
                        {SEPARATOR_CHOICES.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            aria-pressed={separator === s.id}
                            onClick={() => {
                              setIsAutoFormat(false);
                              setSeparator(s.id);
                            }}
                            className={`min-w-[44px] min-h-[40px] px-3 rounded-full text-sm border transition-colors ${
                              separator === s.id
                                ? "bg-ink/[0.08] text-ink border-ink/50 font-medium"
                                : "border-rule text-ink/75 hover:border-ink/40"
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ----- DRAG & DROP BUILDER MODE ----- */}
              {formatMode === "builder" && <FormatBuilder onPatternChange={handleBuilderChange} />}

              {/* ----- ADVANCED / REGEX MODE ----- */}
              {formatMode === "regex" && (
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-body text-ink/60">
                    Regex pattern — use named groups{" "}
                    <code className="font-mono text-[11px] bg-ink/[0.06] px-1 rounded">
                      (?&lt;word&gt;) (?&lt;meaning&gt;)
                    </code>{" "}
                    required, plus optional{" "}
                    <code className="font-mono text-[11px] bg-ink/[0.06] px-1 rounded">
                      (?&lt;example&gt;) (?&lt;exampleMeaning&gt;)
                    </code>
                    . Most people won't need this — try "Presets" above first.
                  </label>
                  <input
                    type="text"
                    value={regexPattern}
                    onChange={(e) => setRegexPattern(e.target.value)}
                    placeholder={REGEX_PLACEHOLDER}
                    className="field font-mono"
                  />
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-body text-ink/60">Flags:</label>
                    <input
                      type="text"
                      value={regexFlags}
                      onChange={(e) => setRegexFlags(e.target.value)}
                      placeholder="m"
                      className="field w-20 font-mono"
                    />
                    <span className="text-[11px] text-ink/65">
                      (the global flag is always applied automatically)
                    </span>
                  </div>
                </div>
              )}

              {/* ----- VISUAL HIGHLIGHT: shows exactly what's being selected, for Easy + Advanced modes ----- */}
              {activeProfile?.mode === "regex" && (
                <div className="mt-4 pt-3 border-t border-rule">
                  <RegexHighlightPreview
                    sampleText={previewSource}
                    pattern={activeProfile.pattern}
                    flags={activeProfile.flags}
                  />
                </div>
              )}

              {/* Save current format as a reusable profile */}
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-rule">
                <input
                  type="text"
                  value={saveProfileName}
                  onChange={(e) => setSaveProfileName(e.target.value)}
                  placeholder="Save this format as…"
                  className="field flex-1 min-w-0"
                />
                <button type="button" onClick={handleSaveProfile} className="btn btn-outline">
                  <Save size={12} />
                  Save
                </button>
              </div>

              {formatProfiles.length > 0 && (
                <div className="flex flex-col gap-1 mt-3">
                  <span className="text-xs font-medium text-ink/65">Saved formats</span>
                  {formatProfiles.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-2 py-1 rounded-sm hover:bg-ink/[0.03]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIsAutoFormat(false);
                          applyProfile(p);
                        }}
                        className="text-xs font-body text-ink/75 hover:text-accent text-left flex-1"
                      >
                        {p.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => askDeleteFormat(p)}
                        aria-label={`Delete ${p.name}`}
                        className="p-1 text-ink/65 hover:text-accent"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Always in reach, however long the page gets */}
      <div className="flex-shrink-0 border-t border-rule bg-paper px-4 sm:px-6 py-2.5">
        <button
          type="button"
          data-tour="add-button"
          onClick={() => handleParseText(text)}
          disabled={cardCount === 0}
          className="btn btn-primary w-full max-w-2xl mx-auto flex min-h-[48px] text-[15px]"
        >
          {cardCount > 0 ? `Add ${cardCount} word${cardCount === 1 ? "" : "s"}` : "Add words"}
        </button>
      </div>
    </div>
  );
}
