/**
 * Layout.jsx
 * -----------
 * Shared page chrome for every route: the top bar (logo/home link,
 * "Add words", "Manage", Settings), plus the two things that can
 * overlay ANY route regardless of which one is active —
 * DuplicateReviewPanel and SettingsPanel. The routed page itself
 * renders through <Outlet />.
 *
 * This component owns no app state itself. Everything it needs
 * (settings, cards, tags, history, the duplicate-review workflow, the
 * mobile sidebar toggle) is handed down from App.jsx, which is where
 * useFlashcards/useDeckNavigation actually live. Keeping Layout this
 * "dumb" is what makes it reusable across every route without caring
 * what that route's page component needs internally.
 *
 * Props:
 *  - hasCards: whether there's anything to study yet (the Study tab is
 *    disabled until there is)
 *
 * Navigation: Study / Add words / Manage are always shown in the same
 * place with the current page highlighted, so the nav never shifts
 * around. On desktop they sit in the top bar; on phones they move to a
 * bottom tab bar within thumb reach, and the top bar keeps just the
 * title and Settings.
 *  - isSettingsOpen / onOpenSettings / onCloseSettings
 *  - settings, onUpdateSetting, onResetData, cards, categories, tags,
 *    history, onClearHistory, onOpenCard, onReplayTour, onRestoreBackup,
 *    cloud, onCloudRestored: forwarded
 *    straight through to SettingsPanel
 *  - showDuplicateReview, pendingImport, onConfirmDuplicateReview,
 *    onCancelDuplicateReview: forwarded to DuplicateReviewPanel
 */

import React from "react";
import { Outlet, Link, NavLink } from "react-router-dom";
import { Settings as SettingsIcon, Plus, FolderCog, Layers, Library } from "lucide-react";

import SettingsPanel from "../SettingsPanel";
import DuplicateReviewPanel from "../DuplicateReviewPanel";

const NAV_ITEMS = [
  { to: "/", label: "Study", Icon: Layers, end: true, needsCards: true },
  { to: "/add-words", label: "Add words", Icon: Plus },
  { to: "/manage", label: "Manage", Icon: FolderCog },
];

export default function Layout({
  hasCards,
  isSettingsOpen,
  onOpenSettings,
  onCloseSettings,
  settings,
  onUpdateSetting,
  onResetData,
  cards,
  categories,
  tags,
  history,
  onClearHistory,
  onOpenCard,
  onReplayTour,
  onRestoreBackup,
  cloud,
  onCloudRestored,
  showDuplicateReview,
  pendingImport,
  onConfirmDuplicateReview,
  onCancelDuplicateReview,
}) {
  const showNav = !showDuplicateReview;
  const backupStopped =
    !!cloud.email && cloud.auto && !!cloud.error && cloud.error.code !== "network";
  const items = NAV_ITEMS.filter((item) => !item.needsCards || hasCards);

  return (
    <div className="app-shell paper-texture overflow-hidden flex flex-col font-body">
      {/* Top bar */}
      <header className="flex-shrink-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-5 h-14 border-b border-rule bg-paper">
        {/* basename="/vocab_draw" on the router means "/" here always
            resolves to "/vocab_draw" in the actual URL bar. */}
        <Link to="/" className="flex items-center gap-2 min-w-0">
          <Library size={18} className="text-accent flex-shrink-0" strokeWidth={2.2} />
          <span className="font-display font-semibold text-lg text-ink truncate">Vocabulary Drawer</span>
        </Link>

        <div className="flex items-center gap-1.5">
          {showNav && (
            <nav aria-label="Main" data-tour="nav" className="hidden md:flex items-center gap-1 mr-1">
              {items.map(({ to, label, Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `flex items-center gap-1.5 px-3.5 h-9 rounded-full text-sm transition-colors ${
                      isActive ? "bg-ink text-paper" : "text-ink/70 hover:bg-ink/[0.05] hover:text-ink"
                    }`
                  }
                >
                  <Icon size={15} />
                  {label}
                </NavLink>
              ))}
            </nav>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={backupStopped ? "Open settings (backup needs attention)" : "Open settings"}
            title="Settings"
            className="icon-btn relative -mr-2"
          >
            <SettingsIcon size={19} />
            {backupStopped && <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-accent" />}
          </button>
        </div>
      </header>

      {/* Routed page content stays MOUNTED (just hidden) while duplicate
          review is showing on top of it, rather than being unmounted —
          otherwise cancelling the review would wipe whatever text/format
          the learner had set up in the ImportPanel form, forcing them to
          redo it. */}
      <div className={`flex flex-1 min-h-0 flex-col ${showDuplicateReview ? "hidden" : ""}`}>
        <Outlet />
      </div>

      {showDuplicateReview && (
        <main className="flex-1 min-h-0 overflow-y-auto">
          <DuplicateReviewPanel
            duplicates={pendingImport.duplicates}
            uniqueCount={pendingImport.unique.length}
            onConfirm={onConfirmDuplicateReview}
            onCancel={onCancelDuplicateReview}
          />
        </main>
      )}

      {/* Mobile bottom tab bar */}
      {showNav && (
        <nav
          aria-label="Main"
          data-tour="nav"
          className="md:hidden flex-shrink-0 z-20 bg-paper border-t border-rule"
        >
          <div className="flex">
            {items.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex-1 flex flex-col items-center justify-center gap-0.5 h-[60px] text-[11px] font-medium transition-colors ${
                    isActive ? "text-accent" : "text-ink/65"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
                        isActive ? "bg-accent/15" : ""
                      }`}
                    >
                      <Icon size={18} strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    {label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      <SettingsPanel
        isOpen={isSettingsOpen}
        onClose={onCloseSettings}
        settings={settings}
        onUpdateSetting={onUpdateSetting}
        onResetData={onResetData}
        cards={cards}
        categories={categories}
        tags={tags}
        history={history}
        onClearHistory={onClearHistory}
        onOpenCard={onOpenCard}
        onReplayTour={onReplayTour}
        onRestoreBackup={onRestoreBackup}
        cloud={cloud}
        onCloudRestored={onCloudRestored}
      />
    </div>
  );
}
