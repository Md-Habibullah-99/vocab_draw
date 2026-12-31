/**
 * SignInForm.jsx
 * ---------------
 * Sign in, create an account, or set a new password with the recovery
 * code. That uses the code up, so a new one is shown after it. Having a
 * code is optional: see ManageAccountSheet.jsx.
 *
 * Shown on the first page (WelcomePage.jsx) and in a sheet (SignInSheet.jsx).
 *
 * Props:
 *  - cloud: what useCloudSync returns
 *  - mode, onModeChange: a key of SIGN_IN_TITLES
 *  - onDone: () => void — signed in, once everything is shown
 */
import React, { useState } from "react";
import RecoveryCodeSheet from "./RecoveryCodeSheet";
import PasswordField from "./ui/PasswordField";
import { useToast } from "./ui/Toast";

export const SIGN_IN_TITLES = { signIn: "Sign in", signUp: "Create account", reset: "Set a new password" };

const MODES = {
  signIn: { submit: "Sign in", passwordLabel: "Password" },
  signUp: { submit: "Create account", passwordLabel: "Password (8 characters or more)" },
  reset: { submit: "Save new password", passwordLabel: "New password (8 characters or more)" },
};

export default function SignInForm({ cloud, mode, onModeChange, onDone }) {
  const toast = useToast();
  const [email, setEmail] = useState(cloud.email || "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [isDeleted, setIsDeleted] = useState(false); // signing up with a deleted account
  const [result, setResult] = useState(null); // { recoveryCode }
  const isBusy = cloud.busy === "account";
  const { submit, passwordLabel } = MODES[mode];

  const switchTo = (next) => {
    onModeChange(next);
    setError("");
  };

  const send = async (request) => {
    if (isBusy) return;
    setError("");
    try {
      const next = await request();
      if (mode === "reset") {
        setResult(next);
        return;
      }
      onDone();
      if (next.restored) toast({ message: "Welcome back. Your account is restored." });
    } catch (err) {
      if (err.code === "deleted_account") setIsDeleted(true);
      else setError(err.message);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    send(() => (mode === "reset" ? cloud.resetPassword(email, code, password) : cloud[mode](email, password)));
  };

  if (result) return <RecoveryCodeSheet code={result.recoveryCode} onClose={onDone} />;

  if (isDeleted) {
    return (
      <div className="flex flex-col gap-3 pb-3" role="alert">
        <p className="text-sm text-ink">
          You deleted the account <span className="font-medium break-words">{email}</span>, but its words can still be
          brought back.
        </p>
        {error && <p className="text-sm text-accent">{error}</p>}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => send(() => cloud.signIn(email, password))}
          className="btn btn-primary w-full"
        >
          {isBusy ? "Please wait…" : "Bring back my words"}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => send(() => cloud.signUp(email, password, true))}
          className="btn btn-outline w-full"
        >
          Start with an empty account
        </button>
        <p className="text-xs text-ink/65">
          If you start empty, you can still get the old words back for 30 days after you deleted the account: Settings →
          Account → Earlier copies.
        </p>
        <TextButton onClick={() => setIsDeleted(false)}>Use another email</TextButton>
      </div>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="username" />
        {mode === "reset" && (
          <div>
            <Field label="Recovery code" value={code} onChange={setCode} autoComplete="off" autoCapitalize="characters" />
            <p className="text-xs text-ink/65 mt-1">The 16 letters and numbers you saved from the app. Without them, a forgotten password can't be replaced.</p>
          </div>
        )}
        <PasswordField
          label={passwordLabel}
          value={password}
          onChange={setPassword}
          minLength={mode === "signIn" ? undefined : 8}
          autoComplete={mode === "signIn" ? "current-password" : "new-password"}
        />
        {mode === "signUp" && (
          <p className="text-xs text-ink/65">Keep your password somewhere safe. We can't email you a new one.</p>
        )}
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
    </>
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
