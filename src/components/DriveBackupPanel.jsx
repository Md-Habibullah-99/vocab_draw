/**
 * DriveBackupPanel.jsx
 * ---------------------
 * Settings → Google Drive backup: sign in, see when the last backup was
 * made, back up now, restore, sign out. The work happens in
 * hooks/useDriveBackup.js.
 *
 * Props:
 *  - drive: what useDriveBackup returns
 *  - wordCount: words on this device
 *  - onRestored: (undo: () => void) => void — after a restore
 */
import React, { useState } from "react";
import { AlertCircle, ChevronRight, Cloud, CloudUpload, History, LogOut } from "lucide-react";
import Switch from "./ui/Switch";
import Sheet from "./ui/Sheet";
import { useConfirm } from "./ui/Confirm";
import { useToast } from "./ui/Toast";

const formatDate = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const plural = (n) => `${n} word${n === 1 ? "" : "s"}`;

export default function DriveBackupPanel({ drive, wordCount, onRestored }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [backups, setBackups] = useState(null); // shown in the restore sheet; null = closed
  const { email, busy, error } = drive;

  // Failures need no handling here: they show up as drive.error.
  const signIn = async () => {
    try {
      const found = await drive.signIn();
      if (wordCount > 0) {
        await drive.backUpNow();
        toast({ message: "Backed up to Google Drive" });
      } else if (found.length > 0) {
        setBackups(found); // most likely a new phone
      }
    } catch {}
  };

  const backUpNow = async () => {
    try {
      await drive.backUpNow();
      toast({ message: "Backed up to Google Drive" });
    } catch {}
  };

  const openBackups = async () => {
    try {
      setBackups(await drive.list());
    } catch {}
  };

  const restore = async (backup) => {
    if (wordCount > 0) {
      const ok = await confirm({
        title: "Replace the words here?",
        message: `The ${plural(wordCount)} on this device will be replaced by the backup from ${formatDate(
          backup.savedAt,
        )} (${plural(backup.words)}). If they have changes that aren't backed up yet, those are saved to Drive first.`,
        confirmLabel: "Restore",
      });
      if (!ok) return;
    }
    setBackups(null);
    try {
      onRestored(await drive.restore(backup.id));
    } catch {}
  };

  return (
    <div className="panel p-4">
      <div className="flex items-center gap-2 mb-2">
        <Cloud size={16} className="text-ink/65" />
        <h3 className="font-body text-sm font-medium text-ink">Google Drive backup</h3>
      </div>

      {email ? (
        <>
          <p className="text-sm text-ink truncate">{email}</p>
          <p className="text-xs text-ink/65 mb-3" role="status">
            {busy === "backup"
              ? "Backing up…"
              : drive.lastBackupAt
                ? `Last backup: ${formatDate(drive.lastBackupAt)}`
                : "Not backed up yet"}
          </p>

          <div className="flex items-center justify-between gap-3 min-h-[40px] mb-2 text-sm text-ink">
            Back up automatically
            <Switch checked={drive.auto} onChange={drive.setAuto} label="Back up automatically" />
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
          <button
            type="button"
            onClick={drive.signOut}
            disabled={!!busy}
            className="mt-2 flex items-center gap-1.5 min-h-[40px] text-xs text-ink/65 hover:text-accent"
          >
            <LogOut size={13} />
            Sign out (your backups stay in Drive)
          </button>
        </>
      ) : (
        <>
          <p className="text-xs text-ink/65 mb-3">
            Sign in to keep your words, tags and progress safe in your own Google Drive, and get them back on a new
            phone. The app can't see any of your other files.
          </p>
          <button
            type="button"
            onClick={signIn}
            disabled={!!busy}
            className="btn btn-primary w-full disabled:opacity-50"
          >
            {busy === "signin" ? "Signing in…" : "Sign in with Google"}
          </button>
        </>
      )}

      {error && !busy && error.code !== "cancelled" && (
        <p className="text-xs text-accent mt-2 flex items-start gap-1.5" role="alert">
          <AlertCircle size={13} className="flex-shrink-0 mt-0.5" />
          <span>
            {error.message}{" "}
            {email && ["signin", "denied"].includes(error.code) && (
              <button type="button" onClick={backUpNow} className="font-semibold underline underline-offset-2">
                Sign in
              </button>
            )}
          </span>
        </p>
      )}

      <Sheet isOpen={!!backups} onClose={() => setBackups(null)} title="Restore from Google Drive">
        {backups?.length === 0 ? (
          <p className="text-sm text-ink/75">There are no backups in this Google account yet.</p>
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
