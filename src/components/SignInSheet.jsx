/**
 * SignInSheet.jsx
 * ----------------
 * SignInForm in a dialog, for Settings → Account.
 *
 * Props:
 *  - cloud: what useCloudSync returns
 *  - initialMode: "signIn" | "signUp"
 *  - onClose: () => void
 *  - onDone: () => void — signed in, once the sheet is finished
 */
import React, { useState } from "react";
import SignInForm, { SIGN_IN_TITLES } from "./SignInForm";
import Sheet from "./ui/Sheet";

export default function SignInSheet({ cloud, initialMode, onClose, onDone }) {
  const [mode, setMode] = useState(initialMode);
  return (
    <Sheet isOpen onClose={onClose} title={SIGN_IN_TITLES[mode]}>
      <SignInForm cloud={cloud} mode={mode} onModeChange={setMode} onDone={onDone} />
    </Sheet>
  );
}
