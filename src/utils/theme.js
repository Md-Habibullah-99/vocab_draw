/**
 * theme.js
 * ---------
 * Applies the "system" | "light" | "dark" setting: a `dark` class on
 * <html> (the colors live in index.css), the browser's theme-color, and
 * the status bar icons in the Android app. Returns a cleanup function.
 */
import { setSystemBarsDark } from "./native";

export function applyTheme(theme) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const dark = theme === "dark" || (theme !== "light" && media.matches);
    document.documentElement.classList.toggle("dark", dark);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#1A1714" : "#F6F1E7");
    setSystemBarsDark(dark);
  };
  apply();
  media.addEventListener("change", apply);
  return () => media.removeEventListener("change", apply);
}
