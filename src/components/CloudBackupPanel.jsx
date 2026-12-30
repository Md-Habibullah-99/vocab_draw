/**
 * CloudBackupPanel.jsx
 * ---------------------
 * Settings → Cloud backup: account, last backup, back up now, restore.
 * The work happens in hooks/useCloudBackup.js.
 *
 * Props:
 *  - cloud: what useCloudBackup returns
 *  - wordCount: words on this device
 *  - onRestored: (undo: () => void) => void — after a restore
 */
import React, { useState } from "react";
import { AlertCircle, ChevronRight, Cloud, CloudUpload, History } from "lucide-react";
import CloudAccountSheet from "./CloudAccountSheet";
import Sheet from "./ui/Sheet";
import Switch from "./ui/Switch";
import { useConfirm } from "./ui/Confirm";
import { useToast } from "./ui/Toast";

const formatDate = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const plural = (n) => `${n} word${n === 1 ? "" : "s"}`;

export default function CloudBackupPanel({ cloud, wordCount, onRestored }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [accountMode, setAccountMode] = useState(null); // open account sheet: "signIn" | "signUp"
  const [isDeleting, setIsDeleting] = useState(false);
  const [backups, setBackups] = useState(null); // shown in the restore sheet; null = closed
  const { email, busy, error } = cloud;

  // Failures need no handling in these: they show up as cloud.error.
  const backUpNow = async () => {
    try {
      await cloud.backUpNow();
      toast({ message: "Backup saved" });
    } catch {}
  };

  const handleSignedIn = (found) => {
    setAccountMode(null);
    if (wordCount > 0) backUpNow();
    else if (found.length > 0) setBackups(found); // most likely a new phone
  };

  const openBackups = async () => {
    try {
      setBackups(await cloud.list());
    } catch {}
  };

  const restore = async (backup) => {
    if (wordCount > 0) {
      const ok = await confirm({
        title: "Replace the words here?",
        message: `The ${plural(wordCount)} on this device will be replaced by the backup from ${formatDate(
          backup.savedAt,
        )} (${plural(backup.words)}). If they have changes that aren't backed up yet, those are backed up first.`,
        confirmLabel: "Restore",
      });
      if (!ok) return;
    }
    setBackups(null);
    try {
      onRestored(await cloud.restore(backup.id));
    } catch {}
  };

  return (
    <div className="panel p-4">
      <div className="flex items-center gap-2 mb-2">
        <Cloud size={16} className="text-ink/65" />
        <h3 className="font-body text-sm font-medium text-ink">Cloud backup</h3>
      </div>

      {email ? (
        <>
          <p className="text-sm text-ink truncate">{email}</p>
          <p className="text-xs text-ink/65 mb-3" role="status">
            {busy === "backup"
              ? "Backing up…"
              : cloud.lastBackupAt
                ? `Last backup: ${formatDate(cloud.lastBackupAt)}`
                : "Not backed up yet"}
          </p>

          <div className="flex items-center justify-between gap-3 min-h-[40px] mb-2 text-sm text-ink">
            Back up automatically
            <Switch checked={cloud.auto} onChange={cloud.setAuto} label="Back up automatically" />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={backUpNow}
              disabled={!!busy || wordCount === 0}
              className="btn btn-outline flex-1 disabled:opacity-50"
            >
              <CloudUpload size={14} />
              Back up now
            </button>
            <button
              type="button"
              onClick={openBackups}
              disabled={!!busy}
              className="btn btn-outline flex-1 disabled:opacity-50"
            >
              <History size={14} />
              {busy === "restore" ? "Loading…" : "Restore"}
            </button>
          </div>
          <div className="mt-2 flex justify-between text-xs text-ink/65">
            <button
              type="button"
              onClick={() => cloud.signOut().catch(() => {})}
              disabled={!!busy}
              className="min-h-[40px] hover:text-accent"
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
            Create a free account to keep your words, tags and progress safe online. On a new phone, sign in to get
            them back.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setAccountMode("signIn")} className="btn btn-outline flex-1">
              Sign in
            </button>
            <button type="button" onClick={() => setAccountMode("signUp")} className="btn btn-primary flex-1">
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
                onClick={() => setAccountMode("signIn")}
                className="font-semibold underline underline-offset-2"
              >
                Sign in
              </button>
            )}
          </span>
        </p>
      )}

      {accountMode && (
        <CloudAccountSheet
          cloud={cloud}
          initialMode={accountMode}
          onClose={() => setAccountMode(null)}
          onSignedIn={handleSignedIn}
        />
      )}
      {isDeleting && <DeleteAccountSheet cloud={cloud} onClose={() => setIsDeleting(false)} />}

      <Sheet isOpen={!!backups} onClose={() => setBackups(null)} title="Restore a backup">
        {backups?.length === 0 ? (
          <p className="text-sm text-ink/75">There are no backups in this account yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {backups?.map((backup) => (
              <li key={backup.id}>
                <button
                  type="button"
                  onClick={() => restore(backup)}
                  className="panel w-full flex items-center gap-3 px-4 py-2.5 text-left hover:border-ink/40"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-ink">{formatDate(backup.savedAt)}</span>
                    <span className="block text-xs text-ink/65 truncate">
                      {plural(backup.words)} · {backup.device}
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
          This permanently deletes your account and all its backups. The words on this device stay.
        </p>
        <label className="block text-xs text-ink/65">
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field w-full mt-1"
          />
        </label>
        {error && (
          <p className="text-sm text-accent" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={!!cloud.busy} className="btn btn-primary w-full disabled:opacity-50">
          Delete account
        </button>
      </form>
    </Sheet>
  );
}
