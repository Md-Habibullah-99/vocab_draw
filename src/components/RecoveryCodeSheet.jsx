/**
 * RecoveryCodeSheet.jsx
 * ----------------------
 * Shows a new recovery code, once: the server only keeps a hash of it.
 */
import React, { useState } from "react";
import { Copy } from "lucide-react";
import Sheet from "./ui/Sheet";

export default function RecoveryCodeSheet({ code, onClose }) {
  const [copied, setCopied] = useState(false);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // The code is selectable, so it can still be copied by hand.
    }
  };

  return (
    <Sheet
      isOpen
      onClose={onClose}
      title="Save your recovery code"
      footer={
        <button type="button" onClick={onClose} className="btn btn-primary flex-1">
          I've saved it
        </button>
      }
    >
      <p className="text-sm leading-relaxed text-ink/75">
        If you forget your password, you need this code to set a new one. Write it down or take a screenshot. It won't
        be shown again, but you can get a new one in Settings → Manage account → Recovery code.
      </p>
      <p className="my-4 text-center font-mono text-lg text-ink select-all">{code}</p>
      <button type="button" onClick={copyCode} className="btn btn-outline w-full">
        <Copy size={14} />
        {copied ? "Copied" : "Copy code"}
      </button>
    </Sheet>
  );
}
