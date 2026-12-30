/**
 * ManageAccountSheet.jsx
 * -----------------------
 * Settings → Account → Manage account: name, email, password, signed-in
 * devices, optional recovery code, delete. What could lock the learner out
 * asks for the password, so a borrowed phone isn't enough to take over.
 *
 * Props:
 *  - cloud: what useCloudSync returns
 *  - onClose: () => void
 */
import React, { useCallback, useEffect, useState } from "react";
import { ChevronRight, MonitorSmartphone } from "lucide-react";
import RecoveryCodeSheet from "./RecoveryCodeSheet";
import PasswordField from "./ui/PasswordField";
import Sheet from "./ui/Sheet";
import { useConfirm } from "./ui/Confirm";
import { useToast } from "./ui/Toast";

const FORMS = {
  name: { title: "Your name", submit: "Save name" },
  email: { title: "Change email", submit: "Save new email" },
  password: { title: "Change password", submit: "Save new password" },
  code: { title: "Recovery code", submit: "Get a new code" },
  delete: { title: "Delete account?", submit: "Delete account" },
};

// Where the usual message (utils/cloudApi.js) would mislead here.
const ERRORS = {
  wrong_password: "That password isn't right.",
  email_taken: "Another account already uses this email.",
  network: "No connection to the server. Please try again when you're online.",
  signin: "You've been signed out. Close this and sign in again.",
};

const formatDay = (iso) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

export default function ManageAccountSheet({ cloud, onClose }) {
  const toast = useToast();
  const [view, setView] = useState(null); // key of FORMS | "devices" | null = the list
  const [recoveryCode, setRecoveryCode] = useState(null);
  const [info, setInfo] = useState(null); // { createdAt, devices }
  const [infoError, setInfoError] = useState("");
  const { accountInfo } = cloud;
  const backToList = () => setView(null);

  const loadInfo = useCallback(async () => {
    try {
      setInfo(await accountInfo());
      setInfoError("");
    } catch (err) {
      setInfoError(ERRORS[err.code] || err.message);
    }
  }, [accountInfo]);
  useEffect(() => {
    loadInfo();
  }, [loadInfo]);

  if (recoveryCode) return <RecoveryCodeSheet code={recoveryCode} onClose={onClose} />;
  if (view === "devices") {
    return <DevicesSheet cloud={cloud} info={info} error={infoError} onChanged={loadInfo} onClose={backToList} />;
  }

  if (view) {
    const submit = async ({ password, newPassword, newEmail, name }) => {
      if (view === "code") {
        setRecoveryCode((await cloud.newRecoveryCode(password)).recoveryCode);
        return;
      }
      if (view === "name") {
        const before = cloud.name || "";
        await cloud.changeName(name);
        backToList();
        const undo = () => cloud.changeName(before).catch((err) => toast({ message: ERRORS[err.code] || err.message }));
        toast({ message: name.trim() ? "Name saved" : "Name removed", action: { label: "Undo", onClick: undo } });
        return;
      }
      if (view === "email") await cloud.changeEmail(password, newEmail);
      if (view === "password") await cloud.changePassword(password, newPassword);
      if (view === "delete") await cloud.deleteAccount(password);
      onClose();
      toast({
        message: { email: "Email changed", password: "Password changed", delete: "Account deleted" }[view],
        ...(view === "delete" && { detail: "Sign in within 30 days to get it back.", duration: 6000 }),
      });
    };
    return (
      <AccountForm
        key={view}
        view={view}
        cloud={cloud}
        onSubmit={submit}
        onClose={backToList}
      />
    );
  }

  return (
    <Sheet isOpen onClose={onClose} title="Manage account">
      <div className="flex flex-col gap-2">
        <Row title="Change password" onClick={() => setView("password")} />
        <Row title="Name" detail={cloud.name || "Not set"} onClick={() => setView("name")} />
        <Row title="Email" detail={cloud.email} onClick={() => setView("email")} />
        <Row
          title="Signed-in devices"
          detail={info ? `${info.devices.length} ${info.devices.length === 1 ? "device" : "devices"}` : "Where you use this account"}
          onClick={() => setView("devices")}
        />
        <Row title="Recovery code" detail="Optional, in case you forget your password" onClick={() => setView("code")} />
        <Row title="Delete account" onClick={() => setView("delete")} />
      </div>
      <p className="mt-3 min-h-[16px] text-xs text-ink/65">{info && `Account created ${formatDay(info.createdAt)}`}</p>
    </Sheet>
  );
}

function Row({ title, detail, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="panel w-full min-h-[52px] flex items-center gap-3 px-4 py-2.5 text-left hover:border-ink/40"
    >
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-ink">{title}</span>
        {detail && <span className="block text-xs text-ink/65 truncate">{detail}</span>}
      </span>
      <ChevronRight size={16} className="text-ink/50 flex-shrink-0" />
    </button>
  );
}

function AccountForm({ view, cloud, onSubmit, onClose }) {
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [name, setName] = useState(cloud.name || "");
  const [newEmail, setNewEmail] = useState("");
  const [error, setError] = useState("");
  const isBusy = cloud.busy === "account";
  const { title, submit } = FORMS[view];

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    setError("");
    try {
      await onSubmit({ password, newPassword, newEmail, name });
    } catch (err) {
      setError(ERRORS[err.code] || err.message);
    }
  };

  return (
    <Sheet isOpen onClose={onClose} title={title}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        {view === "password" && (
          <p className="text-sm leading-relaxed text-ink/75">
            Your other devices will be signed out. Sign in there again with the new password.
          </p>
        )}
        {view === "email" && (
          <p className="text-sm leading-relaxed text-ink/75">
            Now: <span className="font-medium text-ink break-words">{cloud.email}</span>
            <br />
            Your words stay as they are, and your other devices stay signed in.
          </p>
        )}
        {view === "code" && (
          <p className="text-sm leading-relaxed text-ink/75">
            You can skip this. If you ever forget your password, a saved code lets you set a new one. Getting a code
            replaces any code you had before.
          </p>
        )}
        {view === "delete" && (
          <p className="text-sm leading-relaxed text-ink/75">
            You'll be signed out on all devices. The words on this device stay. If you change your mind, sign in within
            30 days and everything is back. After that, your account and the words in it are deleted for good.
          </p>
        )}

        {/* Tells password managers which account this is. */}
        <input type="email" autoComplete="username" value={cloud.email || ""} readOnly className="hidden" />
        {view === "email" && (
          <label className="block text-xs text-ink/65">
            New email
            <input
              type="email"
              required
              autoComplete="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="field w-full mt-1"
            />
          </label>
        )}
        {view === "name" && (
          <label className="block text-xs text-ink/65">
            Name
            <input
              type="text"
              maxLength={60}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="field w-full mt-1"
            />
          </label>
        )}
        {view !== "name" && (
          <PasswordField
            label={view === "password" ? "Old password" : "Password"}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
        )}
        {view === "password" && (
          <PasswordField
            label="New password (8 characters or more)"
            value={newPassword}
            onChange={setNewPassword}
            minLength={8}
            autoComplete="new-password"
          />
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
    </Sheet>
  );
}

function DevicesSheet({ cloud, info, error, onChanged, onClose }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [failure, setFailure] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const devices = info ? [...info.devices].sort((a, b) => b.isThis - a.isThis) : [];

  const signOut = async (device) => {
    const ok = await confirm({
      title: device ? "Sign out this device?" : "Sign out all other devices?",
      message: device
        ? "The words on it stay there, but it stops syncing until you sign in on it again."
        : "The words on them stay there, but they stop syncing until you sign in on them again.",
      confirmLabel: "Sign out",
    });
    if (!ok) return;
    setIsBusy(true);
    setFailure("");
    try {
      await cloud.signOutDevices(device?.id);
      toast({ message: device ? "Device signed out" : "Other devices signed out" });
      await onChanged();
    } catch (err) {
      setFailure(ERRORS[err.code] || err.message);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Sheet isOpen onClose={onClose} title="Signed-in devices">
      {!info && !error && <p className="text-sm text-ink/75">Loading…</p>}
      <ul className="flex flex-col gap-2">
        {devices.map((device) => (
          <li key={device.id} className="panel min-h-[56px] flex items-center gap-3 pl-4 pr-2 py-2">
            <MonitorSmartphone size={18} className="text-ink/60 flex-shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-ink truncate">{device.device || "Unknown device"}</span>
              <span className="block text-xs text-ink/65">
                {device.isThis ? "This device" : device.seenAt ? `Last used ${formatDay(device.seenAt)}` : "Not used lately"}
              </span>
            </span>
            {!device.isThis && (
              <button type="button" onClick={() => signOut(device)} disabled={isBusy} className="btn btn-ghost px-3">
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>
      {devices.length > 2 && (
        <button type="button" onClick={() => signOut(null)} disabled={isBusy} className="btn btn-outline w-full mt-3">
          Sign out all other devices
        </button>
      )}
      {(failure || error) && (
        <p className="mt-3 text-sm text-accent" role="alert">
          {failure || error}
        </p>
      )}
    </Sheet>
  );
}
