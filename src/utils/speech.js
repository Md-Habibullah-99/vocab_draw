/**
 * speech.js
 * ----------
 * Text-to-speech for the "Audio pronunciation" setting, using the
 * device's own voices: the Web Speech API in browsers, and Android's
 * text-to-speech engine in the app (Android's WebView has no Web Speech
 * API). Callers check isSpeechSupported() before showing a speak button.
 */
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { isNative } from "./native";

export function isSpeechSupported() {
  return isNative || (typeof window !== "undefined" && "speechSynthesis" in window);
}

function languageLabel(lang) {
  try {
    const name = new Intl.DisplayNames([navigator.language || "en"], { type: "language" }).of(lang);
    if (name) return `${name} (${lang})`;
  } catch {
    // Intl.DisplayNames unsupported or bad tag: fall back to the raw code.
  }
  return lang;
}

/** Languages the installed voices cover: [{ lang: "tr-TR", label: "Turkish (tr-TR)" }], sorted. */
export async function getVoiceLanguages() {
  if (!isSpeechSupported()) return [];
  let langs;
  try {
    langs = isNative
      ? (await TextToSpeech.getSupportedLanguages()).languages
      : window.speechSynthesis.getVoices().map((v) => v.lang);
  } catch {
    return [];
  }
  return [...new Set(langs.filter(Boolean))]
    .map((lang) => ({ lang, label: languageLabel(lang) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Browsers load voices late; calls back when the list changes. */
export function onVoicesChanged(callback) {
  if (isNative || !isSpeechSupported()) return () => {};
  window.speechSynthesis.addEventListener("voiceschanged", callback);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", callback);
}

/**
 * Speaks `text`, cutting off anything already playing so quick taps
 * don't queue up. `lang` is a BCP-47 tag; empty means the device default.
 * Resolves to false if the device has no working voice for it.
 */
export async function speak(text, lang = "") {
  if (!isSpeechSupported() || !text) return false;

  if (isNative) {
    try {
      await TextToSpeech.stop();
      await TextToSpeech.speak({ text, lang: lang || navigator.language || "en-US", rate: 0.9 });
      return true;
    } catch {
      return false;
    }
  }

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
  return true;
}
