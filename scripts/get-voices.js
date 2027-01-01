/**
 * get-voices.js
 * --------------
 * Downloads the natural voices (see src/utils/naturalVoice.js) into
 * public/voices/. `npm run build` does this by itself, so Vercel publishes
 * them with the website; they're too large for GitHub. If a download fails,
 * the build goes on and that language keeps the computer's own voice.
 *
 * They are Piper voices, as packed by the sherpa-onnx project.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, rename, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import unbzip2 from "unbzip2-stream";

const SOURCE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models";
const CACHE = new URL("../node_modules/.cache/voices/", import.meta.url); // kept between Vercel builds
const TARGET = new URL("../public/voices/", import.meta.url);

const VOICES = {
  en: ["en_US-ljspeech-medium", "24dc3bd77dd48c291e52c297878d3437c9492f245d823d7f6a06c4bbb67f4b6b"],
  de: ["de_DE-thorsten-medium", "07e240b7b9c1fc9211d5a69512f8cbe11b3286c2ed79c15c076ac6ed427fdf13"],
  fr: ["fr_FR-siwis-medium", "3909cff9b3cfd4820c66aa13bf554315c82e34899c161f0b446ece372bc4b5ec"],
  tr: ["tr_TR-fahrettin-medium", "9897e4da7f26be2bd03dc920d9c698634060832cbdb18b7d2908728db1465089"],
  ru: ["ru_RU-dmitri-medium", "7636793307f634ce54c6e65528a91a61683114f1a6635a08caf64ba6c54e6a63"],
  it: ["it_IT-riccardo-x_low", "afc2ea457fd45420dbdd87db4b3927b4fc97b00511964d474bb43e03092d37c1"],
};

const unpack = (packed) =>
  new Promise((resolve, reject) => {
    const parts = [];
    const stream = Readable.from([packed]).pipe(unbzip2());
    stream.on("data", (part) => parts.push(part));
    stream.on("error", reject);
    stream.on("end", () => resolve(Buffer.concat(parts)));
  });

/** The files in a .tar whose name ends in one of `endings`. */
function readTar(tar, endings) {
  const found = {};
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const name = tar.toString("utf8", at, at + 100).replace(/\0.*$/, "");
    const size = parseInt(tar.toString("ascii", at + 124, at + 136), 8) || 0;
    const ending = endings.find((e) => name.endsWith(e));
    if (ending) found[ending] = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return found;
}

async function getVoice(lang, [name, sha256]) {
  // A .gz ending could make a server or browser unpack it by itself.
  const [model, info] = [`${lang}-${name}.onnx.packed`, `${lang}-${name}.json`];
  if (!existsSync(new URL(info, CACHE))) {
    const response = await fetch(`${SOURCE}/vits-piper-${name}-int8.tar.bz2`, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const packed = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(packed).digest("hex") !== sha256) throw new Error("not the expected file");
    const files = readTar(await unpack(packed), [`${name}.onnx`, `${name}.onnx.json`]);
    const { audio, espeak, inference, phoneme_id_map: ids } = JSON.parse(files[`${name}.onnx.json`]);
    await writeFile(new URL(model, CACHE), gzipSync(files[`${name}.onnx`], { level: 9 }));
    const details = { model, sampleRate: audio.sample_rate, espeakVoice: espeak.voice, inference, ids };
    await writeFile(new URL("new-" + info, CACHE), JSON.stringify(details));
    await rename(new URL("new-" + info, CACHE), new URL(info, CACHE)); // last, so a cached voice is always complete
  }
  await copyFile(new URL(model, CACHE), new URL(model, TARGET));
  await copyFile(new URL(info, CACHE), new URL(`${lang}.json`, TARGET));
}

await mkdir(CACHE, { recursive: true });
await mkdir(TARGET, { recursive: true });
await Promise.all(
  Object.entries(VOICES).map(([lang, voice]) =>
    getVoice(lang, voice).then(
      () => console.log(`Voice ${lang}: ready`),
      (err) => console.warn(`Voice ${lang}: left out (${err.message})`),
    ),
  ),
);
