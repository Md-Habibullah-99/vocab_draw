/**
 * SettingsPanel.jsx
 * ------------------
 * A slide-in panel (not a modal) so opening settings feels like pulling
 * open a drawer rather than an interruption — consistent with the
 * catalog-drawer metaphor used throughout the app.
 *
 * Sections:
 *  - Appearance — system / light / dark theme
 *  - Study preferences (reset-on-navigation, audio, shuffle, reverse)
 *  - Export — download the word list as .txt or .json, scoped to
 *    All Words, a single category, or "no category" (grouped by
 *    sub-category/tag instead). See utils/exportWords.js.
 *  - Restore — upload a previously exported .txt/.json file to bring
 *    cards (with their original category and tags) back. Goes through
 *    duplicate review in App.jsx before anything is actually added.
 *    See utils/backupImport.js.
 *  - History — the last 30 distinct words viewed, most recent first,
 *    with a way to clear it.
 *  - Reset Data, behind a confirmation
 *
 * Editing words lives on the Manage page.
 *
 * Props:
 *  - isOpen: boolean
 *  - onClose: () => void
 *  - settings: { resetMeaningOnNavigation, audioEnabled, shuffleMode }
 *  - onUpdateSetting: (key, value) => void
 *  - onResetData: () => void
 *  - cards: full card array (for export)
 *  - categories: string[] from getCategoryList() (for the export scope picker)
 *  - tags: active real tag list (for export + restore + history display)
 *  - history: [{cardId, word, meaning, category, viewedAt}], most recent first
 *  - onClearHistory: () => void
 *  - onRestoreBackup: (cards: Array) => void — called with parsed cards from an uploaded backup file
 *  - onReplayTour: () => void — shows the guided tour again
 *  - onOpenCard: (cardId) => void — jumps to a card in the study view (tapping a history entry)
 */

import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Volume2,
  Shuffle,
  RotateCcw,
  Repeat,
  Trash2,
  Download,
  Upload,
  History as HistoryIcon,
  AlertCircle,
  Sun,
  Moon,
  SunMoon,
  Compass,
} from "lucide-react";
import { ConfirmSheet } from "./ui/Sheet";
import { useConfirm } from "./ui/Confirm";
import { useToast } from "./ui/Toast";
import { useDismiss } from "../hooks/useDismiss";
import { EXPORT_SCOPES, buildTextExport, buildJsonExport, suggestExportFilename } from "../utils/exportWords";
import { parseBackupFile } from "../utils/backupImport";
import { ALL_WORDS_CATEGORY } from "../utils/categoryTree";
import { saveTextFile } from "../utils/native";
import { isSpeechSupported, getVoiceLanguages, onVoicesChanged, speak } from "../utils/speech";

const THEMES = [
  { id: "system", label: "System", Icon: SunMoon },
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
];

/** Languages with an installed voice. Browsers may load them late. */
function useVoiceLanguages(active) {
  const [languages, setLanguages] = useState([]);
  useEffect(() => {
    if (!active) return undefined;
    let current = true;
    const update = async () => {
      const next = await getVoiceLanguages();
      if (current) setLanguages(next);
    };
    update();
    const stopListening = onVoicesChanged(update);
    return () => {
      current = false;
      stopListening();
    };
  }, [active]);
  return languages;
}

export default function SettingsPanel({
  isOpen,
  onClose,
  settings,
  onUpdateSetting,
  onResetData,
  cards = [],
  categories = [],
  tags = [],
  history = [],
  onClearHistory,
  onRestoreBackup,
  onOpenCard,
  onReplayTour,
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const askClearHistory = async () => {
    const ok = await confirm({
      title: "Clear history?",
      message: "The list of recently viewed words will be emptied. Your words and progress stay.",
      confirmLabel: "Clear history",
    });
    if (ok) onClearHistory();
  };
  useDismiss(isOpen, onClose);
  const [exportScope, setExportScope] = useState(EXPORT_SCOPES.ALL);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [restoreError, setRestoreError] = useState(null);
  const restoreFileInputRef = useRef(null);
  const speechSupported = isSpeechSupported();
  const voiceLanguages = useVoiceLanguages(isOpen && settings.audioEnabled);

  // Real category names only (exclude the "All Words" pseudo-category,
  // since that's already covered by the ALL scope option).
  const realCategories = categories.filter((c) => c !== ALL_WORDS_CATEGORY);

  const handleExport = async (format) => {
    const filename = suggestExportFilename(exportScope, format);
    const isJson = format === "json";
    const content = isJson
      ? JSON.stringify(buildJsonExport(cards, exportScope, tags), null, 2)
      : buildTextExport(cards, exportScope, tags);
    try {
      const saved = await saveTextFile(filename, content, isJson ? "application/json" : "text/plain");
      if (saved) toast({ message: `Exported ${filename}` });
    } catch {
      toast({ message: "Couldn't export the file. Please try again." });
    }
  };

  const testVoice = async () => {
    const ok = await speak(cards[0]?.word || "Hello", settings.speechLang);
    if (!ok) toast({ message: "No voice installed for this language" });
  };

  const handleRestoreFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const restoredCards = parseBackupFile(file.name, text, tags);
      setRestoreError(null);
      onRestoreBackup?.(restoredCards);
    } catch (err) {
      setRestoreError(err.message || "Could not read this backup file.");
    } finally {
      event.target.value = ""; // allow re-selecting the same file later
    }
  };

  return (
    <>
      {/* Backdrop — click to dismiss, like closing a drawer */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 bg-black/50 transition-opacity z-40 ${
          isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      />

      <aside
        role="dialog"
        aria-label="Settings"
        aria-hidden={!isOpen}
        className={`fixed top-0 right-0 h-full w-full max-w-sm bg-paper border-l border-rule z-50 shadow-pop transition-[transform,visibility] duration-300 flex flex-col ${
          isOpen ? "translate-x-0 visible" : "translate-x-full invisible"
        }`}
      >
        <div className="flex items-center justify-between flex-shrink-0 px-5 py-2 border-b border-rule">
          <h2 className="font-display font-semibold text-xl text-ink">Settings</h2>
          <button type="button" onClick={onClose} aria-label="Close settings" className="icon-btn -mr-2">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="px-4 py-4 flex flex-col gap-3">
            <button type="button" onClick={onReplayTour} className="btn btn-outline w-full justify-start">
              <Compass size={16} className="text-ink/65" />
              Show me how the app works
            </button>

            {/* ----- Appearance ----- */}
            <div className="panel p-4">
              <h3 className="font-body text-sm font-medium text-ink mb-2.5">Appearance</h3>
              <div
                role="radiogroup"
                aria-label="Appearance"
                className="grid grid-cols-3 gap-1 p-1 rounded-sm bg-ink/[0.06]"
              >
                {THEMES.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={settings.theme === id}
                    onClick={() => onUpdateSetting("theme", id)}
                    className={`flex items-center justify-center gap-1.5 h-10 rounded-[6px] text-sm transition-colors ${
                      settings.theme === id
                        ? "bg-surface text-ink font-medium shadow-sm"
                        : "text-ink/65 hover:text-ink"
                    }`}
                  >
                    <Icon size={15} />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* ----- Study preferences ----- */}
            <div className="panel p-4 flex flex-col gap-5">
              <ToggleRow
                Icon={RotateCcw}
                title="Reset meaning on navigation"
                description="Hide the translation again whenever you move to the next or previous card."
                checked={settings.resetMeaningOnNavigation}
                onChange={(value) => onUpdateSetting("resetMeaningOnNavigation", value)}
              />

              <div>
                <ToggleRow
                  Icon={Volume2}
                  title="Audio pronunciation"
                  description={
                    speechSupported
                      ? "Adds a Listen button to each card (or press P) that reads the word aloud using your device's voices."
                      : "Your browser doesn't support text-to-speech."
                  }
                  checked={speechSupported && settings.audioEnabled}
                  onChange={(value) => speechSupported && onUpdateSetting("audioEnabled", value)}
                />
                {speechSupported && settings.audioEnabled && (
                  <div className="ml-7 mt-3 flex items-center gap-2">
                    <select
                      value={settings.speechLang || ""}
                      onChange={(e) => onUpdateSetting("speechLang", e.target.value)}
                      aria-label="Voice language"
                      className="field flex-1 min-w-0"
                    >
                      <option value="">Voice: device default</option>
                      {voiceLanguages.map((v) => (
                        <option key={v.lang} value={v.lang}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                    <button type="button" onClick={testVoice} className="btn btn-outline">
                      Test
                    </button>
                  </div>
                )}
              </div>

              <ToggleRow
                Icon={Shuffle}
                title="Shuffle mode"
                description="Randomize the card order within whatever category you're viewing."
                checked={settings.shuffleMode}
                onChange={(value) => onUpdateSetting("shuffleMode", value)}
              />

              <ToggleRow
                Icon={Repeat}
                title="Reverse flashcard mode"
                description="Show the meaning first and guess the word — the back reveals the word, example, and its meaning."
                checked={settings.reverseFlashcardMode}
                onChange={(value) => onUpdateSetting("reverseFlashcardMode", value)}
              />
            </div>

            {/* ----- Export ----- */}
            <div className="panel p-4">
              <div className="flex items-center gap-2 mb-3">
                <Download size={16} className="text-ink/65" />
                <h3 className="font-body text-sm font-medium text-ink">Export word list</h3>
              </div>

              <label className="text-xs text-ink/60 block mb-1.5">What to include</label>
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value)}
                className="field mb-3"
              >
                <option value={EXPORT_SCOPES.ALL}>All words (grouped by category)</option>
                {realCategories.map((category) => (
                  <option key={category} value={category}>
                    Just "{category}"
                  </option>
                ))}
                <option value={EXPORT_SCOPES.NO_CATEGORY}>
                  All words, no category (grouped by tag instead)
                </option>
              </select>

              <div className="flex gap-2">
                <button type="button" onClick={() => handleExport("txt")} className="btn btn-outline flex-1">
                  <Download size={13} />
                  .txt
                </button>
                <button type="button" onClick={() => handleExport("json")} className="btn btn-outline flex-1">
                  <Download size={13} />
                  .json
                </button>
              </div>

              {exportScope === EXPORT_SCOPES.NO_CATEGORY && (
                <p className="text-[11px] text-ink/65 mt-2 flex items-start gap-1.5">
                  <AlertCircle size={12} className="flex-shrink-0 mt-0.5" />
                  For a backup you plan to restore later, "All words (grouped by category)" is the safer
                  choice — this grouping can't always tell categories and tags apart when restored.
                </p>
              )}
            </div>

            {/* ----- Restore from backup ----- */}
            <div className="panel p-4">
              <div className="flex items-center gap-2 mb-2">
                <Upload size={16} className="text-ink/65" />
                <h3 className="font-body text-sm font-medium text-ink">Restore from backup</h3>
              </div>
              <p className="text-xs text-ink/65 mb-3">
                Upload a .txt or .json file you previously exported from here to bring those words — and their
                categories and tags — back.
              </p>
              <button
                type="button"
                onClick={() => restoreFileInputRef.current?.click()}
                className="btn btn-outline w-full"
              >
                <Upload size={13} />
                Choose backup file
              </button>
              <input
                ref={restoreFileInputRef}
                type="file"
                accept=".txt,.json"
                onChange={handleRestoreFileChange}
                className="hidden"
              />
              {restoreError && (
                <p className="text-xs text-accent mt-2" role="alert">
                  {restoreError}
                </p>
              )}
            </div>

            {/* ----- History ----- */}
            <div className="panel p-4">
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                aria-expanded={showHistory}
                className="w-full flex items-center justify-between min-h-[32px]"
              >
                <span className="flex items-center gap-2">
                  <HistoryIcon size={16} className="text-ink/65" />
                  <h3 className="font-body text-sm font-medium text-ink">
                    Recently viewed ({history.length})
                  </h3>
                </span>
                <span className="text-xs text-ink/65">{showHistory ? "Hide" : "Show"}</span>
              </button>

              {showHistory && (
                <div className="mt-3 flex flex-col gap-3">
                  {history.length === 0 ? (
                    <p className="text-xs text-ink/65">
                      Nothing viewed yet — words you study will show up here.
                    </p>
                  ) : (
                    <>
                      <ul className="flex flex-col gap-1 max-h-64 overflow-y-auto">
                        {history.map((entry) => (
                          <li key={entry.cardId}>
                            <button
                              type="button"
                              onClick={() => onOpenCard(entry.cardId)}
                              disabled={!cards.some((c) => c.id === entry.cardId)}
                              className="w-full flex items-center justify-between gap-2 px-2 min-h-[40px] rounded-sm text-left text-sm enabled:hover:bg-ink/[0.05] disabled:opacity-50"
                            >
                              <span className="flex items-baseline gap-1.5 min-w-0">
                                <span className="font-display font-medium text-ink truncate">
                                  {entry.word}
                                </span>
                                <span className="text-ink/65 text-xs truncate">{entry.meaning}</span>
                              </span>
                              <span className="font-mono text-[10px] text-ink/65 flex-shrink-0">
                                {formatRelativeTime(entry.viewedAt)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={askClearHistory}
                        className="text-xs text-ink/65 hover:text-accent text-left"
                      >
                        Clear history
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* ----- Reset data ----- */}
            <div>
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="btn w-full text-accent hover:bg-accent/10"
              >
                <Trash2 size={14} />
                Clear all cards and progress
              </button>
            </div>
          </div>
        </div>
      </aside>

      <ConfirmSheet
        isOpen={confirmingReset}
        onClose={() => setConfirmingReset(false)}
        onConfirm={() => {
          setConfirmingReset(false);
          onResetData();
        }}
        title="Delete everything?"
        confirmLabel="Delete everything"
      >
        This removes all {cards.length} words, your tags and progress, saved formats, and history from this
        device. It can't be undone, so export a backup first if you might want them back.
      </ConfirmSheet>
    </>
  );
}

function ToggleRow({ Icon, title, description, checked, onChange }) {
  return (
    <div className="flex items-start gap-3">
      <Icon size={18} className="text-ink/65 mt-0.5 flex-shrink-0" />
      <div className="flex-1">
        <div className="flex items-center justify-between gap-3">
          <span className="font-body text-sm font-medium text-ink">{title}</span>
          <Switch checked={checked} onChange={onChange} label={title} />
        </div>
        <p className="font-body text-xs text-ink/65 mt-0.5">{description}</p>
      </div>
    </div>
  );
}

/** A small accessible toggle switch, styled to match the ink/accent palette. */
function Switch({ checked, onChange, label }) {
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

/** Formats an ISO timestamp as a short relative string ("2m ago", "3h ago", "5d ago"). */
function formatRelativeTime(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
