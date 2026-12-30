/**
 * driveAuth.js
 * -------------
 * Google sign-in for Drive backup, on Android and on the website.
 *
 *  - Android: DriveAuthPlugin.java asks Google Play services. After the
 *    first sign-in, tokens come silently.
 *  - Website: Google's own sign-in script. It needs a "Web" client id at
 *    build time (VITE_GOOGLE_CLIENT_ID, see README); without one,
 *    Drive backup isn't offered there. A web sign-in lasts an hour or until
 *    the page is reloaded, and renewing it takes a click.
 *
 * Only asks for `drive.appdata`: a hidden folder that belongs to this
 * app. It gives no access to any other file in the learner's Drive.
 */
import { registerPlugin } from "@capacitor/core";
import { isNative } from "./native.js";

const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const WEB_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

export const isDriveAvailable = isNative || !!WEB_CLIENT_ID;

// android/app/src/main/java/com/vocabularydrawer/myapp/DriveAuthPlugin.java
const DriveAuth = registerPlugin("DriveAuth");

const MESSAGES = {
  signin: "Sign in again to continue backing up.",
  cancelled: "Sign-in was cancelled.",
  denied: "The app needs the Google Drive permission to save backups. Please sign in again and allow it.",
  network: "Couldn't reach Google Drive. Check your internet connection.",
  quota: "Your Google storage is full, so the backup couldn't be saved.",
  setup: "Google sign-in isn't set up for this version of the app yet.",
  noplay: "Google Play services isn't available on this device.",
  missing: "That backup is no longer in Google Drive.",
  invalid: "This backup can't be read.",
  empty: "There are no words to back up yet.",
  popup: "Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.",
  other: "Something went wrong with Google Drive. Please try again.",
};

/** `code` is a key of MESSAGES; `message` is ready to show. */
export class DriveError extends Error {
  constructor(code, cause) {
    super(MESSAGES[code] || MESSAGES.other, { cause });
    this.code = MESSAGES[code] ? code : "other";
  }
}

// ---- Website ------------------------------------------------------------

let webScript = null;
let webToken = null; // { token, expiresAt }

/** Loads Google's script. Called early, so the sign-in window isn't blocked. */
export function prepareSignIn() {
  if (isNative || !WEB_CLIENT_ID) return Promise.resolve();
  webScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = resolve;
    script.onerror = () => {
      webScript = null; // try again next time
      script.remove();
      reject(new DriveError("network"));
    };
    document.head.appendChild(script);
  });
  return webScript;
}

async function getWebToken({ account, interactive }) {
  if (account && webToken && webToken.expiresAt > Date.now()) return webToken.token;
  if (!interactive) throw new DriveError("signin");
  await prepareSignIn();

  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: WEB_CLIENT_ID,
      scope: SCOPE,
      login_hint: account || undefined,
      prompt: account ? "" : "select_account",
      callback: (response) => {
        if (response.error) {
          reject(new DriveError(response.error === "access_denied" ? "denied" : "other"));
        } else if (!window.google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE)) {
          reject(new DriveError("denied"));
        } else {
          // Stop using it a minute early rather than mid-upload.
          webToken = { token: response.access_token, expiresAt: Date.now() + (response.expires_in - 60) * 1000 };
          resolve(webToken.token);
        }
      },
      error_callback: (err) =>
        reject(
          new DriveError({ popup_closed: "cancelled", popup_failed_to_open: "popup" }[err.type] || "other", err),
        ),
    });
    client.requestAccessToken();
  });
}

// ---- Both ---------------------------------------------------------------

/**
 * @param {{account?: string, interactive?: boolean}} options - without an
 *   account, the learner picks one; without `interactive`, throws "signin"
 *   instead of showing Google's screen
 */
export async function getToken({ account = "", interactive = false } = {}) {
  if (!isNative) return getWebToken({ account, interactive });
  try {
    return (await DriveAuth.getToken({ account, interactive })).token;
  } catch (err) {
    throw new DriveError(err?.code, err);
  }
}

/** Forgets a token Google rejected, or the current one on sign-out. */
export async function forgetToken(token) {
  webToken = null;
  if (isNative && token) await DriveAuth.clearToken({ token }).catch(() => {});
}

/** Shown in the backup list, to tell a learner's devices apart. */
export async function getDeviceName() {
  if (!isNative) return "Website";
  try {
    return (await DriveAuth.getDeviceName()).name || "Android";
  } catch {
    return "Android";
  }
}
