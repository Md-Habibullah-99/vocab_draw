/**
 * native.js
 * ----------
 * Everything that behaves differently inside the Android app (Capacitor)
 * than in a browser. Each function falls back to the web behavior, so
 * callers never check the platform themselves.
 */
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Share } from "@capacitor/share";

export const isNative = Capacitor.isNativePlatform();

// android/app/src/main/java/com/vocabularydrawer/myapp/BarColorPlugin.java
const BarColor = registerPlugin("BarColor");

/** Matches the status and navigation bars (icons and background) to the theme. */
export async function setSystemBars(dark, color) {
  if (!isNative) return;
  try {
    // In this order: setStyle also resets the background.
    await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
    await BarColor.set({ color, darkIcons: !dark });
  } catch {
    // Only cosmetic.
  }
}

/** A light tap, for grading a card. Silent on devices without a motor. */
export function hapticTap() {
  if (isNative) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

/**
 * Calls `handler` for Android's back button/gesture. The handler returns
 * true if it did something; otherwise the app goes to the background.
 */
export function onBackButton(handler) {
  if (!isNative) return () => {};
  const listener = NativeApp.addListener("backButton", () => {
    if (!handler()) NativeApp.minimizeApp();
  });
  return () => listener.then((l) => l.remove());
}

/**
 * Saves a text file. Browsers download it. Android's WebView ignores
 * download links, so there the file goes to the share sheet, where it
 * can be saved to Drive/Files or sent on.
 *
 * @returns {Promise<boolean>} false if the learner closed the share sheet
 */
export async function saveTextFile(filename, content, mimeType = "text/plain") {
  if (isNative) {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: filename, files: [uri] });
      return true;
    } catch (err) {
      if (/cancel/i.test(err?.message || "")) return false;
      throw err;
    }
  }

  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}
