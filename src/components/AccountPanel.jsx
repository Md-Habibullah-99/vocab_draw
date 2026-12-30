/**
 * AccountPanel.jsx
 * -----------------
 * Settings → Account: sign in, sync status, earlier copies, sign out. The
 * work happens in hooks/useCloudSync.js.
 *
 * Props:
 *  - cloud: what useCloudSync returns
 *  - onRestored: (undo: () => void) => void — after going back to a copy
 */
import React, { useState } from "react";
import { AlertCircle, ChevronRight, Cloud, History, RefreshCw } from "lucide-react";
import SignInSheet from "./SignInSheet";
import PasswordField from "./ui/PasswordField";
import Sheet from "./ui/Sheet";
import { useConfirm } from "./ui/Confirm";
import { useToast } from "./ui/Toast";

const formatDate = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const plural = (n) => `${n} word${n === 1 ? "" : "s"}`;

export default function AccountPanel({ cloud, onRestored }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [signInMode, setSignInMode] = useState(null); // open sheet: "signIn" | "signUp"
  const [isDeleting, setIsDeleting] = useState(false);
  const [copies, setCopies] = useState(null); // shown in the sheet; null = closed
  const { email, busy, error } = cloud;

  // Failures need no handling in these: they show up as cloud.error.
  const syncNow = async () => {
    try {
      await cloud.syncNow();
      toast({ message: "Everything is up to date" });
    } catch {}
  };

  const openCopies = async () => {
    try {
      setCopies(await cloud.listCopies());
    } catch {}
  };

  const restore = async (copy) => {
    const ok = await confirm({
      title: "Go back to this copy?",
      message: `Your words will be as they were on ${formatDate(copy.savedAt)} (${plural(
        copy.words,
      )}), on all your devices. The words you have now are kept as a copy first.`,
      confirmLabel: "Go back",
    });
    if (!ok) return;
    setCopies(null);
    try {
      onRestored(await cloud.restore(copy.id));
    } catch {}
  };

  const status = () => {
    if (busy === "sync") return "Syncing…";
    if (error) return "Not synced";
    if (!navigator.onLine) return "Offline. Your changes will sync when you're connected again.";
    return cloud.lastSyncedAt ? "Synced. Changes appear on your other devices in a few seconds." : "Connecting…";
  };

  return (
    <div className="panel p-4">
      <div className="flex items-center gap-2 mb-2">
        <Cloud size={16} className="text-ink/65" />
        <h3 className="font-body text-sm font-medium text-ink">Account</h3>
      </div>

      {email ? (
        <>
          <p className="text-sm text-ink truncate">{email}</p>
          <p className="text-xs text-ink/65 mb-3" role="status">
            {status()}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={syncNow} disabled={!!busy} className="btn btn-outline flex-1">
              <RefreshCw size={14} />
              Sync now
            </button>
            <button type="button" onClick={openCopies} disabled={!!busy} className="btn btn-outline flex-1">
              <History size={14} />
              Earlier copies
            </button>
          </div>
          <div className="mt-2 flex justify-between text-xs text-ink/65">
            <button
              type="button"
              onClick={() => cloud.signOut().catch(() => {})}
              disabled={!!busy}
              className="min-h-[40px] hover:text-ink"
            >
              Sign out
            </button>
            <button
              type="button"
              onClick={() => setIsDeleting(true)}
              disabled={!!busy}
              className="min-h-[40px] hover:text-accent"
            >
              Delete account
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-ink/65 mb-3">
            With a free account, your words, tags and progress are saved online and stay the same on your phone and
            on the website.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSignInMode("signIn")} className="btn btn-outline flex-1">
              Sign in
            </button>
            <button type="button" onClick={() => setSignInMode("signUp")} className="btn btn-outline flex-1">
              Create account
            </button>
          </div>
        </>
      )}

      {error && email && !busy && (
        <p className="text-xs text-accent mt-2 flex items-start gap-1.5" role="alert">
          <AlertCircle size={13} className="flex-shrink-0 mt-0.5" />
          <span>
            {error.message}{" "}
            {error.code === "signin" && (
              <button
                type="button"
                onClick={() => setSignInMode("signIn")}
                className="font-semibold underline underline-offset-2"
              >
                Sign in
              </button>
            )}
          </span>
        </p>
      )}

      {signInMode && (
        <SignInSheet
          cloud={cloud}
          initialMode={signInMode}
          onClose={() => setSignInMode(null)}
          onDone={() => setSignInMode(null)}
        />
      )}
      {isDeleting && <DeleteAccountSheet cloud={cloud} onClose={() => setIsDeleting(false)} />}

      <Sheet isOpen={!!copies} onClose={() => setCopies(null)} title="Earlier copies">
        {copies?.length === 0 ? (
          <p className="text-sm text-ink/75">
            None yet. A copy is kept from each day you make changes, for the last 7 of those days.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {copies?.map((copy) => (
              <li key={copy.id}>
                <button
                  type="button"
                  onClick={() => restore(copy)}
                  className="panel w-full flex items-center gap-3 px-4 py-2.5 text-left hover:border-ink/40"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-ink">{formatDate(copy.savedAt)}</span>
                    <span className="block text-xs text-ink/65 truncate">
                      {plural(copy.words)} · {copy.device}
                    </span>
                  </span>
                  <ChevronRight size={16} className="text-ink/50 flex-shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
}

function DeleteAccountSheet({ cloud, onClose }) {
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await cloud.deleteAccount(password);
      onClose();
      toast({ message: "Account deleted" });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Sheet isOpen onClose={onClose} title="Delete account?">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed text-ink/75">
          This permanently deletes your account, with the words and copies in it. The words on this device stay.
        </p>
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
        {error && (
          <p className="text-sm text-accent" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={!!cloud.busy} className="btn btn-primary w-full">
          Delete account
        </button>
      </form>
    </Sheet>
  );
}
