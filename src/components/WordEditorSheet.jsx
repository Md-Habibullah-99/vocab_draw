/**
 * WordEditorSheet.jsx
 * --------------------
 * The one place a single word is added or edited, opened from the study
 * card, the Manage list, and Add words. App.jsx owns what it's editing.
 *
 * Props:
 *  - editor: null (closed) | { mode: "add", initial } | { mode: "edit", card }
 *  - cards: every card, to warn about a word + meaning you already have
 *  - categories: real category names, offered as chips
 *  - onSave: (fields) => void (App decides add vs update)
 *  - onDelete: (card) => void
 *  - onDuplicate: (card) => void (reopens as a pre-filled new word)
 *  - onClose
 */
import React, { useRef, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import Sheet from "./ui/Sheet";
import { useConfirm } from "./ui/Confirm";
import { duplicateKey } from "../utils/duplicates";

const EMPTY = { word: "", meaning: "", example: "", exampleMeaning: "", category: "" };
const FORM_ID = "word-editor";

function toForm(source) {
  return Object.fromEntries(Object.keys(EMPTY).map((key) => [key, source?.[key] || ""]));
}

export default function WordEditorSheet({ editor, ...props }) {
  if (!editor) return null;
  // Keyed so opening another word starts from that word's values.
  return <Editor key={editor.key} editor={editor} {...props} />;
}

function Editor({ editor, cards, categories, onSave, onDelete, onDuplicate, onClose }) {
  const isEdit = editor.mode === "edit";
  const [form, setForm] = useState(() => toForm(isEdit ? editor.card : editor.initial));
  const wordRef = useRef(null);
  const savedForm = useRef(form); // what closing would go back to
  const confirm = useConfirm();

  const setField = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const canSave = form.word.trim() && form.meaning.trim();
  const duplicate =
    canSave &&
    cards.find((c) => c.id !== editor.card?.id && duplicateKey(c) === duplicateKey(form));

  /** Runs `leave` unless there are unsaved changes the learner wants to keep. */
  const leaveThen = async (leave) => {
    const isDirty = Object.keys(EMPTY).some((key) => form[key] !== savedForm.current[key]);
    if (isDirty) {
      const ok = await confirm({
        title: "Discard your changes?",
        message: "What you typed here hasn't been saved.",
        confirmLabel: "Discard",
      });
      if (!ok) return;
    }
    leave();
  };

  const askDelete = async () => {
    const ok = await confirm({
      title: `Delete “${editor.card.word}”?`,
      message: "The word will be deleted, along with your progress on it.",
      confirmLabel: "Delete word",
    });
    if (ok) onDelete(editor.card);
  };

  const save = (keepOpen) => {
    if (!canSave) return;
    onSave(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])));
    if (!keepOpen) return onClose();
    savedForm.current = { ...EMPTY, category: form.category };
    setForm(savedForm.current);
    wordRef.current?.focus();
  };

  return (
    <Sheet
      isOpen
      onClose={() => leaveThen(onClose)}
      title={isEdit ? "Edit word" : "Add a word"}
      footer={
        <>
          {!isEdit && (
            <button type="button" disabled={!canSave} onClick={() => save(true)} className="btn btn-outline flex-1">
              Save &amp; next
            </button>
          )}
          <button type="submit" form={FORM_ID} disabled={!canSave} className="btn btn-primary flex-1">
            {isEdit ? "Save changes" : "Save word"}
          </button>
        </>
      }
    >
      <form
        id={FORM_ID}
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
        className="flex flex-col gap-3"
      >
        <Field label="Word" value={form.word} onChange={setField("word")} inputRef={wordRef} autoFocus={!isEdit} />
        <Field label="Meaning" value={form.meaning} onChange={setField("meaning")} />
        {duplicate && (
          <p className="-mt-1 text-xs text-brass">
            You already have this word and meaning in “{duplicate.category}”.
          </p>
        )}
        <Field label="Example sentence (optional)" value={form.example} onChange={setField("example")} />
        <Field label="Example meaning (optional)" value={form.exampleMeaning} onChange={setField("exampleMeaning")} />
        <Field label="Category" value={form.category} onChange={setField("category")} placeholder="General" />
        {categories.length > 0 && (
          <div className="flex flex-wrap gap-1.5 -mt-1 max-h-24 overflow-y-auto" aria-label="Existing categories">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={form.category === category}
                onClick={() => setForm((prev) => ({ ...prev, category }))}
                className={`max-w-full truncate px-3 min-h-[34px] rounded-full border text-xs transition-colors ${
                  form.category === category
                    ? "border-accent bg-accent/10 text-accent font-medium"
                    : "border-rule text-ink/70 hover:border-ink/40"
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        )}
        {/* Lets Enter submit from any field (the visible button is in the footer). */}
        <button type="submit" hidden />
      </form>

      {isEdit && (
        <div className="flex gap-2 mt-4 pt-3 border-t border-rule">
          <button type="button" onClick={() => leaveThen(() => onDuplicate(editor.card))} className="btn btn-ghost flex-1">
            <Copy size={15} />
            Duplicate
          </button>
          <button
            type="button"
            onClick={askDelete}
            className="btn flex-1 text-accent hover:bg-accent/10"
          >
            <Trash2 size={15} />
            Delete
          </button>
        </div>
      )}
    </Sheet>
  );
}

function Field({ label, inputRef, ...input }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="eyebrow">{label}</span>
      <input ref={inputRef} type="text" autoComplete="off" className="field" {...input} />
    </label>
  );
}
