/** A password input with a button to show what was typed. */
import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function PasswordField({ label, value, onChange, ...props }) {
  const [isShown, setIsShown] = useState(false);
  const Icon = isShown ? EyeOff : Eye;
  return (
    <div className="text-xs text-ink/65">
      {/* The button stays outside the label, or tapping the label would press it. */}
      <label className="block">
        {label}
        <span className="relative block mt-1">
          <input
            {...props}
            type={isShown ? "text" : "password"}
            required
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="field w-full pr-12"
          />
        </span>
      </label>
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsShown((shown) => !shown)}
          aria-label={isShown ? "Hide password" : "Show password"}
          title={isShown ? "Hide password" : "Show password"}
          className="icon-btn absolute right-0.5 bottom-0.5"
        >
          <Icon size={18} />
        </button>
      </div>
    </div>
  );
}
