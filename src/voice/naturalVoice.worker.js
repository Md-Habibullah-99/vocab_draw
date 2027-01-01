/**
 * naturalVoice.worker.js
 * -----------------------
 * Turns text into speech on the learner's own computer, away from the page
 * so that it stays smooth: espeak-ng works out the sounds, and a Piper voice
 * model (run by onnxruntime-web) speaks them. See utils/naturalVoice.js.
 *
 * In:  { id, text, url } — url of public/voices/<language>.json
 * Out: { id, loading: true } before a download that's only needed once, then
 *      { id, samples, sampleRate } or { id, error }
 */
import ESpeak from "espeak-ng";
import espeakUrl from "espeak-ng/dist/espeak-ng.wasm?url";
import * as ort from "onnxruntime-web/wasm";
import ortUrl from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import ortHelperUrl from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";

const CACHE = "natural-voices";

async function download(url, onLoading) {
  const cache = await self.caches?.open(CACHE).catch(() => null); // needs https or localhost
  const saved = await cache?.match(url);
  if (saved) return saved.arrayBuffer();
  onLoading();
  const response = await fetch(url);
  // A missing file is answered with the app's own page.
  if (!response.ok || response.headers.get("content-type")?.includes("text/html")) throw new Error(`Missing: ${url}`);
  await cache?.put(url, response.clone()).catch(() => {}); // disk full: download it again next time
  return response.arrayBuffer();
}

/** Remembers the result, but not a failure. */
function once(make) {
  const made = new Map();
  return (key, ...rest) => {
    if (!made.has(key)) {
      const result = make(key, ...rest);
      made.set(key, result);
      result.catch(() => made.delete(key));
    }
    return made.get(key);
  };
}

const loadEspeak = once(async (url, onLoading) => WebAssembly.compile(await download(url, onLoading)));

const startOrt = once(async (url, onLoading) => {
  ort.env.wasm.numThreads = 1; // more needs headers the website doesn't send
  ort.env.wasm.wasmPaths = { mjs: new URL(ortHelperUrl, self.location.href).href };
  ort.env.wasm.wasmBinary = await download(url, onLoading);
});

const unpack = (packed) =>
  new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();

const loadVoice = once(async (url, onLoading) => {
  const response = await fetch(url);
  const voice = await response.json();
  const [model] = await Promise.all([
    download(new URL(voice.model, url).href, onLoading),
    startOrt(new URL(ortUrl, self.location.href).href, onLoading),
  ]);
  return { ...voice, session: await ort.InferenceSession.create(await unpack(model), { executionProviders: ["wasm"] }) };
});

async function toPhonemes(text, espeakVoice, espeak) {
  const { FS } = await ESpeak({
    arguments: ["--phonout", "out", "-q", "--ipa", "-v", espeakVoice, "--", text],
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(espeak, imports).then((instance) => done(instance, espeak));
      return {};
    },
    print: () => {},
    printErr: () => {},
  });
  // "(en)" marks a word it reads as another language.
  return FS.readFile("out", { encoding: "utf8" }).replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
}

async function speak({ text, url }, onLoading) {
  const [voice, espeak] = await Promise.all([
    loadVoice(url, onLoading),
    loadEspeak(new URL(espeakUrl, self.location.href).href, onLoading),
  ]);
  const phonemes = await toPhonemes(text, voice.espeakVoice, espeak);
  if (!phonemes) throw new Error("Nothing to say");

  const { ids, inference } = voice;
  const input = [...ids["^"], ...ids._];
  // The full stop makes a single word sound finished.
  for (const sound of `${phonemes}.`.normalize("NFD")) if (ids[sound]) input.push(...ids[sound], ...ids._);
  input.push(...ids.$);

  const SLOWER = 1.1; // for learners
  const scales = [inference.noise_scale, inference.length_scale * SLOWER, inference.noise_w];
  const { output } = await voice.session.run({
    input: new ort.Tensor("int64", BigInt64Array.from(input, BigInt), [1, input.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.of(BigInt(input.length)), [1]),
    scales: new ort.Tensor("float32", Float32Array.from(scales), [3]),
  });
  return { samples: output.data, sampleRate: voice.sampleRate };
}

let queue = Promise.resolve(); // the model does one text at a time
self.onmessage = ({ data }) => {
  const { id } = data;
  queue = queue
    .then(() => speak(data, () => self.postMessage({ id, loading: true })))
    .then((result) => self.postMessage({ id, ...result }))
    .catch((err) => self.postMessage({ id, error: err.message }));
};
