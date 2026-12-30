/**
 * ChooseWordsSheet.jsx
 * ---------------------
 * Asked on the first sign-in on a device that has words the account
 * doesn't. Nothing syncs until it's answered; closing it signs out.
 */
import React from "react";
import Sheet from "./ui/Sheet";

const plural = (n) => `${n} word${n === 1 ? "" : "s"}`;

export default function ChooseWordsSheet({ cloud }) {
  const { choice, busy } = cloud;
  if (!choice) return null;
  const ignore = () => {}; // failures show up in Settings and are tried again
  return (
    <Sheet isOpen onClose={() => cloud.signOut().catch(ignore)} title="Words on this device">
      <p className="text-sm leading-relaxed text-ink/75 mb-4">
        This device has {plural(choice.addedCount)} that {choice.addedCount === 1 ? "isn't" : "aren't"} in your account
        yet. Your account has {plural(choice.deck.cards.length)}.
      </p>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => cloud.resolveChoice(true).catch(ignore)}
          disabled={!!busy}
          className="btn btn-primary"
        >
          Add them to my account
        </button>
        <button
          type="button"
          onClick={() => cloud.resolveChoice(false).catch(ignore)}
          disabled={!!busy}
          className="btn btn-outline"
        >
          Remove them from this device
        </button>
      </div>
      <p className="text-xs text-ink/65 mt-3">
        If you remove them, a copy is kept in Settings → Earlier copies.
      </p>
    </Sheet>
  );
}
