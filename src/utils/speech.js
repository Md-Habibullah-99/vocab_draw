/**
 * speech.js
 * ----------
 * Thin wrapper around the browser's built-in Web Speech API
 * (speechSynthesis), used for the "Audio pronunciation" setting. No
 * network calls and no extra dependency — voices come from the OS /
 * browser. Everything here fails silently when the API is missing
 * (older browsers, some Android WebViews), and callers check
 * `isSpeechSupported()` before showing any speak button.
 */

export function isSpeechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Returns the list of languages the installed voices cover, as
 * [{ lang: "tr-TR", label: "Türkçe (tr-TR)" }], de-duplicated and sorted.
 * Voices load asynchronously in Chrome, so callers should re-query on
 * the `voiceschanged` event (see useVoiceLanguages below).
 */
export function getVoiceLanguages() {
  if (!isSpeechSupported()) return [];
  const seen = new Map();
  for (const voice of window.speechSynthesis.getVoices()) {
    if (!voice.lang || seen.has(voice.lang)) continue;
    let label = voice.lang;
    try {
      const name = new Intl.DisplayNames([navigator.language || "en"], { type: "language" }).of(
        voice.lang
      );
      if (name) label = `${name} (${voice.lang})`;
    } catch {
      // Intl.DisplayNames unsupported or bad tag — fall back to the raw code.
    }
    seen.set(voice.lang, { lang: voice.lang, label });
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Speaks `text` aloud, cancelling anything already playing so rapid
 * taps don't queue up. `lang` is a BCP-47 tag (e.g. "tr-TR"); empty
 * means the browser's default voice.
 */
export function speak(text, lang = "") {
  if (!isSpeechSupported() || !text) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  if (lang) {
    utterance.lang = lang;
    const voice = synth.getVoices().find((v) => v.lang === lang);
    if (voice) utterance.voice = voice;
  }
  utterance.rate = 0.9;
  synth.speak(utterance);
}
