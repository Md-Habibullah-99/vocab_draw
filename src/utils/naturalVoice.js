/**
 * naturalVoice.js
 * ----------------
 * A free, natural voice for computers that only have a robotic one, which
 * is mostly Linux. utils/speech.js decides when to use it. It runs in the
 * browser (voice/naturalVoice.worker.js): no account, no limits, and nothing
 * the learner listens to leaves their computer. The first time, it downloads
 * about 25 MB and keeps it.
 *
 * The Android app never uses this: vite.config.js leaves it out.
 */

/** Languages in public/voices/ (scripts/get-voices.js). There's no good small Bangla voice yet. */
export const NATURAL_LANGUAGES = ["en", "de", "fr", "tr", "ru", "it"];

let worker = null;
let audio = null; // AudioContext
let playing = null;
let latestId = 0;
const waiting = new Map(); // id → { resolve, onLoading }

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("../voice/naturalVoice.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const request = waiting.get(data.id);
      if (data.loading) return request?.onLoading?.();
      waiting.delete(data.id);
      return request?.resolve(data);
    };
    worker.onerror = () => {
      waiting.forEach(({ resolve }) => resolve({ error: "The voice couldn't start" }));
      waiting.clear();
      worker = null;
    };
  }
  return worker;
}

export function stopNatural() {
  latestId += 1; // whatever is still being prepared won't play
  playing?.stop();
  playing = null;
}

/**
 * Says `text`. Resolves to false if it couldn't, so the caller can use the
 * computer's own voice.
 * @param {string} language - one of NATURAL_LANGUAGES
 * @param {() => void} [onLoading] - called if something has to be downloaded first
 */
export async function speakNaturally(text, language, onLoading) {
  stopNatural();
  const id = latestId;
  try {
    audio ??= new AudioContext();
    audio.resume(); // while this still counts as the learner's tap
    const url = new URL(`${import.meta.env.BASE_URL.replace(/\/?$/, "/")}voices/${language}.json`, window.location.href).href;
    let isLoading = false;
    const { samples, sampleRate, error } = await new Promise((resolve) => {
      const tellOnce = () => {
        if (!isLoading) onLoading?.();
        isLoading = true;
      };
      waiting.set(id, { resolve, onLoading: tellOnce });
      getWorker().postMessage({ id, text, url });
    });
    if (id !== latestId) return true; // something else was tapped since
    if (error) throw new Error(error);
    const buffer = audio.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    playing = audio.createBufferSource();
    playing.buffer = buffer;
    playing.connect(audio.destination);
    playing.start();
    return true;
  } catch (err) {
    console.warn("The natural voice isn't available.", err);
    return false;
  }
}
