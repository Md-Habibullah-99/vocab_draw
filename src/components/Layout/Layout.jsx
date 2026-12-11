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
 *    history, onClearHistory, onUpdateCard, onRestoreBackup: forwarded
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
  onUpdateCard,
  onRestoreBackup,
  showDuplicateReview,
  pendingImport,
  onConfirmDuplicateReview,
  onCancelDuplicateReview,
}) {
  const showNav = !showDuplicateReview;
  const items = NAV_ITEMS.filter((item) => !item.needsCards || hasCards);

  return (
    <div className="paper-texture min-h-screen md:h-screen md:overflow-hidden flex flex-col font-body">
      {/* Top bar */}
      <header className="sticky top-0 z-20 md:static flex items-center justify-between gap-3 px-4 sm:px-5 h-14 box-content pt-safe border-b border-rule bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85">
        {/* basename="/vocab_draw" on the router means "/" here always
            resolves to "/vocab_draw" in the actual URL bar. */}
        <Link to="/" className="flex items-center gap-2 min-w-0">
          <Library size={18} className="text-accent flex-shrink-0" strokeWidth={2.2} />
          <span className="font-display font-semibold text-lg text-ink truncate">
            Vocabulary Drawer
          </span>
        </Link>

        <div className="flex items-center gap-1.5">
          {showNav && (
            <nav aria-label="Main" className="hidden md:flex items-center gap-1 mr-1">
              {items.map(({ to, label, Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-sm transition-colors ${
                      isActive
                        ? "bg-ink text-paper"
                        : "text-ink/70 hover:bg-ink/[0.05] hover:text-ink"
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
            aria-label="Open settings"
            title="Settings"
            className="p-2 rounded-sm border border-rule text-ink/70 hover:border-ink/40 transition-colors"
          >
            <SettingsIcon size={16} />
          </button>
        </div>
      </header>

      {/* Routed page content stays MOUNTED (just hidden) while duplicate
          review is showing on top of it, rather than being unmounted —
          otherwise cancelling the review would wipe whatever text/format
          the learner had set up in the ImportPanel form, forcing them to
          redo it. */}
      <div
        className={`flex flex-1 min-h-0 flex-col pb-[calc(4rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))] md:pb-0 ${
          showDuplicateReview ? "hidden" : ""
        }`}
      >
        <Outlet />
      </div>

      {showDuplicateReview && (
        <main className="flex-1">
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
          className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-paper/95 backdrop-blur border-t border-rule pb-safe"
        >
          <div className="flex">
            {items.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex-1 flex flex-col items-center justify-center gap-0.5 h-16 text-[11px] transition-colors ${
                    isActive ? "text-accent" : "text-ink/55"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
                        isActive ? "bg-accent/10" : ""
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
        onUpdateCard={onUpdateCard}
        onRestoreBackup={onRestoreBackup}
      />
    </div>
  );
}
