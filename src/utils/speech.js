/**
 * speech.js
 * ----------
 * Text-to-speech for the "Audio pronunciation" setting, using the
 * device's own voices: the Web Speech API in browsers, and Android's
 * text-to-speech engine in the app (Android's WebView has no Web Speech
 * API). Callers check isSpeechSupported() before showing a speak button.
 *
 * Windows, Mac and phones have good voices. Linux mostly has a robotic one,
 * and some computers have none for a language: those use naturalVoice.js.
 */
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { isNative } from "./native";
import { NATURAL_LANGUAGES, speakNaturally, stopNatural } from "./naturalVoice";

const isPhone = /Android|iPhone|iPad/.test(navigator.userAgent);
const isLinux = /Linux/.test(navigator.userAgent) && !isPhone;

const languageOf = (lang) => lang.slice(0, 2).toLowerCase(); // "tr-TR", "tr_TR" and "tr" → "tr"

/** The computer's voices, which browsers load a moment after the page. */
async function getVoices() {
  const synth = window.speechSynthesis;
  if (synth.getVoices().length === 0) {
    await new Promise((resolve) => {
      synth.addEventListener("voiceschanged", resolve, { once: true });
      setTimeout(resolve, 1000);
    });
  }
  return synth.getVoices();
}

/** On Linux, only the voices that come from the internet (Chrome, Edge) are good ones. */
const isGoodVoice = (voice) => !isLinux || !voice.localService;

const needsNatural = (lang, voices) =>
  !isNative &&
  !isPhone &&
  NATURAL_LANGUAGES.includes(languageOf(lang)) &&
  !voices.some((voice) => languageOf(voice.lang) === languageOf(lang) && isGoodVoice(voice));

/** The message to show from `onLoading`. */
export const VOICE_LOADING = {
  message: "Getting a natural voice…",
  detail: "About 25 MB, only the first time.",
  duration: 6000,
  yields: true,
};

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
    if (!isNative && !isPhone) langs = [...langs, ...NATURAL_LANGUAGES.filter((id) => !langs.some((l) => languageOf(l) === id))];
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
 * `onLoading` is called if a natural voice has to be downloaded first.
 */
export async function speak(text, lang = "", onLoading) {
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
  stopNatural();
  if (lang && !isPhone && NATURAL_LANGUAGES.includes(languageOf(lang))) {
    const voices = await getVoices();
    if (needsNatural(lang, voices) && (await speakNaturally(text, languageOf(lang), onLoading))) return true;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  if (lang) {
    utterance.lang = lang;
    const voices = synth.getVoices();
    const voice =
      (isLinux && voices.find((v) => languageOf(v.lang) === languageOf(lang) && isGoodVoice(v))) ||
      voices.find((v) => v.lang === lang);
    if (voice) utterance.voice = voice;
  }
  utterance.rate = 0.9;
  synth.speak(utterance);
  return true;
}
