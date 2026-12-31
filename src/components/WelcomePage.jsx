/**
 * WelcomePage.jsx
 * ----------------
 * The first page on a new device: create an account, sign in, or go on
 * without one. App.jsx only opens it when there's nothing here yet.
 *
 * Props:
 *  - cloud: what useCloudSync returns
 *  - onSignedIn: () => Promise — gets the account's words, then leaves this page
 *  - onContinue: () => void — without an account
 */
import React, { useState } from "react";
import { Navigate } from "react-router-dom";
import { Library } from "lucide-react";
import SignInForm, { SIGN_IN_TITLES } from "./SignInForm";

export default function WelcomePage({ cloud, onSignedIn, onContinue }) {
  const [mode, setMode] = useState("signUp");
  const [isLoading, setIsLoading] = useState(false);
  const [wasSignedIn] = useState(!!cloud.email);

  if (wasSignedIn || !cloud.available) return <Navigate to="/" replace />;

  return (
    <div className="app-shell paper-texture overflow-y-auto font-body">
      <main className="min-h-full max-w-md mx-auto px-5 py-8 flex flex-col justify-center">
        <Library size={30} className="text-accent" strokeWidth={2} />
        <h1 className="font-display font-semibold text-3xl leading-tight text-ink mt-3">Vocabulary Drawer</h1>
        <p className="text-ink/70 mt-1 mb-6">Learn new words with flashcards.</p>

        <section className="panel shadow-card px-5 pt-4 pb-2" aria-live="polite">
          {isLoading ? (
            <p className="py-8 text-center text-ink/70">Getting your words…</p>
          ) : (
            <>
              <h2 className="font-display font-semibold text-xl text-ink">{SIGN_IN_TITLES[mode]}</h2>
              {mode === "signUp" && (
                <p className="text-sm text-ink/65">Keeps your words safe, and the same on all your devices.</p>
              )}
              <div className="mt-3">
                <SignInForm
                  cloud={cloud}
                  mode={mode}
                  onModeChange={setMode}
                  onDone={() => {
                    setIsLoading(true);
                    onSignedIn();
                  }}
                />
              </div>
            </>
          )}
        </section>

        {!isLoading && (
          <div className="mt-5 text-center">
            <button type="button" onClick={onContinue} disabled={!!cloud.busy} className="btn btn-ghost">
              Continue without an account
            </button>
            <p className="text-xs text-ink/65">You can create one later in Settings.</p>
          </div>
        )}
      </main>
    </div>
  );
}
