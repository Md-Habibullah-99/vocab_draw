/**
 * CloudAccountSheet.jsx
 * ----------------------
 * Sign in, create an account, or set a new password with the recovery
 * code. After the last two it shows the (new) recovery code once: the
 * server only keeps a hash of it, and sends no emails.
 *
 * Props:
 *  - cloud: what useCloudBackup returns
 *  - initialMode: "signIn" | "signUp"
 *  - onClose: () => void
 *  - onSignedIn: (backups) => void — once the sheet is finished
 */
import React, { useState } from "react";
import { Copy } from "lucide-react";
import Sheet from "./ui/Sheet";

const MODES = {
  signIn: { title: "Sign in", submit: "Sign in", passwordLabel: "Password" },
  signUp: { title: "Create account", submit: "Create account", passwordLabel: "Password (8 characters or more)" },
  reset: { title: "Set a new password", submit: "Save new password", passwordLabel: "New password (8 characters or more)" },
};

export default function CloudAccountSheet({ cloud, initialMode, onClose, onSignedIn }) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState(cloud.email || "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null); // { backups, recoveryCode }
  const [copied, setCopied] = useState(false);
  const isBusy = cloud.busy === "account";
  const { title, submit, passwordLabel } = MODES[mode];

  const switchTo = (next) => {
    setMode(next);
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    setError("");
    try {
      const next =
        mode === "reset" ? await cloud.resetPassword(email, code, password) : await cloud[mode](email, password);
      if (next.recoveryCode) setResult(next);
      else onSignedIn(next.backups);
    } catch (err) {
      setError(err.message);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(result.recoveryCode);
      setCopied(true);
    } catch {
      // The code is selectable, so it can still be copied by hand.
    }
  };

  if (result) {
    const finish = () => onSignedIn(result.backups);
    return (
      <Sheet
        isOpen
        onClose={finish}
        title="Save your recovery code"
        footer={
          <button type="button" onClick={finish} className="btn btn-primary flex-1">
            I've saved it
          </button>
        }
      >
        <p className="text-sm leading-relaxed text-ink/75">
          If you forget your password, this code is the only way back to your backups. Write it down or take a
          screenshot. It won't be shown again.
        </p>
        <p className="my-4 text-center font-mono text-lg text-ink select-all">{result.recoveryCode}</p>
        <button type="button" onClick={copyCode} className="btn btn-outline w-full">
          <Copy size={14} />
          {copied ? "Copied" : "Copy code"}
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet isOpen onClose={onClose} title={title}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="username" />
        {mode === "reset" && (
          <Field label="Recovery code" value={code} onChange={setCode} autoComplete="off" autoCapitalize="characters" />
        )}
        <Field
          label={passwordLabel}
          type="password"
          value={password}
          onChange={setPassword}
          minLength={mode === "signIn" ? undefined : 8}
          autoComplete={mode === "signIn" ? "current-password" : "new-password"}
        />
        {error && (
          <p className="text-sm text-accent" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={isBusy} className="btn btn-primary w-full disabled:opacity-50">
          {isBusy ? "Please wait…" : submit}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm text-ink/70">
        {mode !== "signIn" && <TextButton onClick={() => switchTo("signIn")}>I have an account</TextButton>}
        {mode !== "signUp" && <TextButton onClick={() => switchTo("signUp")}>Create an account</TextButton>}
        {mode === "signIn" && <TextButton onClick={() => switchTo("reset")}>Forgot password?</TextButton>}
      </div>
    </Sheet>
  );
}

function Field({ label, onChange, ...props }) {
  return (
    <label className="block text-xs text-ink/65">
      {label}
      <input {...props} required onChange={(e) => onChange(e.target.value)} className="field w-full mt-1" />
    </label>
  );
}

function TextButton(props) {
  return <button type="button" {...props} className="min-h-[44px] underline underline-offset-4 hover:text-ink" />;
}
