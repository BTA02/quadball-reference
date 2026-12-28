// Site navigation: a slim top bar on every screen size, plus a bottom tab bar on phones.
//
// Desktop: logo, the four main sections as text tabs (icon + label, red underline on the
// current one), and an account button on the right.
// Mobile: the top bar keeps only the logo and the account button; the four sections move to
// a bottom tab bar, inside thumb reach, so they are never hidden behind a menu.
//
// Account things (your ID, View As, Manage, Sign out) live in one account menu: a dropdown on
// desktop, a sheet rising from the bottom on phones.

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { BarChart3, ClipboardPen, Clapperboard, HelpCircle, LogIn, LogOut, Settings, User, Copy, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { userLabel } from '../../lib/userLabel';
import type { UserRole } from '../../lib/permissions';

export type NavSection = 'stats' | 'tracker' | 'watch' | 'info';

/** Which main section a view belongs to, so profiles and lists still light up Stats. */
export function sectionForView(view: string): NavSection | null {
  switch (view) {
    case 'stats':
    case 'review':
    case 'lists':
    case 'playerProfile':
    case 'teamProfile':
    case 'gameProfile':
      return 'stats';
    case 'tracker':
    case 'video':
      return 'tracker';
    case 'watch':
      return 'watch';
    case 'info':
      return 'info';
    default:
      return null;
  }
}

const SECTIONS: { id: NavSection; label: string; href: string; icon: (cls: string) => ReactNode }[] = [
  { id: 'stats', label: 'Stats', href: '#/stats', icon: cls => <BarChart3 className={cls} /> },
  { id: 'tracker', label: 'Tracker', href: '#/tracker', icon: cls => <ClipboardPen className={cls} /> },
  { id: 'watch', label: 'Film', href: '#/watch', icon: cls => <Clapperboard className={cls} /> },
  { id: 'info', label: 'Info', href: '#/info', icon: cls => <HelpCircle className={cls} /> },
];

type SiteNavProps = {
  view: string;
  onNavigate: (view: NavSection | 'manage') => void;
  isSignedIn: boolean;
  voterId: string;
  canModerate: boolean;
  canSimulateRole: boolean;
  simulateRole: UserRole;
  onSimulateRole: (role: UserRole) => void;
  onCopyId: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  /** Full-screen pages (video open): the header scrolls with nothing and must not be sticky. */
  fullScreen: boolean;
};

/** Plain left clicks navigate in-app; modified clicks fall through so "open in new tab" works. */
function navClick(e: MouseEvent, go: () => void) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go();
}

export function SiteNav(props: SiteNavProps) {
  const { view, onNavigate, isSignedIn, fullScreen } = props;
  const current = sectionForView(view);
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => { setAccountOpen(false); }, [view]);

  const go = (target: NavSection | 'manage') => {
    // Clicking the section you're already in does nothing (no surprise jumps).
    if (target === view) return;
    onNavigate(target);
  };

  return (
    <header className={cn("border-b border-gray-200 bg-white/90 backdrop-blur-md z-50", fullScreen ? "shrink-0" : "sticky top-0")}>
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between gap-6">
        <a href="#/home" className="flex items-center gap-2.5 min-w-0 rounded-lg shrink-0">
          <img src="/quadball-logo.svg" alt="" className="w-9 h-9 object-contain drop-shadow-sm" />
          <span className="text-base sm:text-lg font-bold tracking-tight text-red-900 truncate">Quadball Reference</span>
        </a>

        {/* Desktop section tabs */}
        <nav aria-label="Main" className="hidden md:flex self-stretch items-stretch gap-1 flex-1">
          {SECTIONS.map(s => {
            const active = current === s.id;
            return (
              <a
                key={s.id}
                href={s.href}
                onClick={e => navClick(e, () => go(s.id))}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  "relative flex items-center gap-1.5 px-3 text-sm font-medium transition-colors",
                  "after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors",
                  active ? "text-red-700 after:bg-red-600" : "text-gray-500 hover:text-gray-900 after:bg-transparent hover:after:bg-gray-200"
                )}
              >
                {s.icon("w-4 h-4")}
                {s.label}
              </a>
            );
          })}
        </nav>

        {isSignedIn ? (
          <AccountMenu {...props} open={accountOpen} setOpen={setAccountOpen} onNavigate={go} />
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            {props.canSimulateRole && (
              <AccountMenu {...props} open={accountOpen} setOpen={setAccountOpen} onNavigate={go} />
            )}
            <button onClick={props.onSignIn} className="flex items-center gap-2 px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium transition-all active:scale-95">
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

/** Phone-only bottom tab bar. Render it after <main> so full-screen layouts give it its own row. */
export function MobileTabBar({ view, onNavigate, fullScreen }: Pick<SiteNavProps, 'view' | 'onNavigate' | 'fullScreen'>) {
  const current = sectionForView(view);
  return (
    <nav
      aria-label="Main"
      className={cn(
        "md:hidden z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 pb-[env(safe-area-inset-bottom)]",
        fullScreen ? "shrink-0" : "fixed inset-x-0 bottom-0"
      )}
    >
      <div className="grid grid-cols-4">
        {SECTIONS.map(s => {
          const active = current === s.id;
          return (
            <a
              key={s.id}
              href={s.href}
              onClick={e => navClick(e, () => { if (s.id !== view) onNavigate(s.id); })}
              aria-current={active ? 'page' : undefined}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] py-1.5 text-[11px] font-medium transition-colors",
                active ? "text-red-700" : "text-gray-500 active:text-gray-900"
              )}
            >
              {active && <span className="absolute top-0 inset-x-6 h-0.5 rounded-full bg-red-600" />}
              {s.icon("w-5 h-5")}
              {s.label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}

function AccountMenu({
  view, onNavigate, isSignedIn, voterId, canModerate, canSimulateRole, simulateRole, onSimulateRole,
  onCopyId, onSignOut, open, setOpen,
}: SiteNavProps & { open: boolean; setOpen: (o: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, setOpen]);

  const onManage = view === 'manage';
  const label = isSignedIn && voterId ? userLabel(voterId) : 'Admin tools';

  const items = (
    <>
      {isSignedIn && voterId && (
        <button
          onClick={() => { onCopyId(); setOpen(false); }}
          title="Share this with a moderator if you need help with something you recorded."
          className="w-full px-4 py-3 md:py-2.5 flex items-center gap-3 text-left hover:bg-gray-50"
        >
          <User className="w-4 h-4 text-gray-400 shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-gray-900 truncate">{userLabel(voterId)}</span>
            <span className="block text-xs text-gray-500">Copy your ID</span>
          </span>
          <Copy className="w-4 h-4 text-gray-400 shrink-0" />
        </button>
      )}

      {canModerate && (
        <a
          href="#/manage"
          onClick={e => navClick(e, () => { setOpen(false); onNavigate('manage'); })}
          aria-current={onManage ? 'page' : undefined}
          className={cn(
            "w-full px-4 py-3 md:py-2.5 flex items-center gap-3 text-sm font-medium",
            onManage ? "text-red-700 bg-red-50" : "text-gray-700 hover:bg-gray-50"
          )}
        >
          <Settings className="w-4 h-4 shrink-0" />
          Manage
        </a>
      )}

      {canSimulateRole && (
        <div className="px-4 py-2.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">View as</label>
          <select
            value={simulateRole}
            onChange={e => onSimulateRole(e.target.value as UserRole)}
            className="w-full bg-gray-50 border border-gray-200 text-gray-700 text-sm rounded-lg px-3 py-2 outline-none focus:border-red-500"
          >
            <option value="user">User</option>
            <option value="author">Author</option>
            <option value="moderator">Moderator</option>
            <option value="admin">Admin</option>
          </select>
        </div>
      )}

      {isSignedIn && (
        <button
          onClick={() => { setOpen(false); onSignOut(); }}
          className="w-full px-4 py-3 md:py-2.5 flex items-center gap-3 text-left text-sm font-medium text-gray-700 hover:bg-gray-50 border-t border-gray-100"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          Sign out
        </button>
      )}
    </>
  );

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className={cn(
          "flex items-center gap-2 rounded-full border transition-colors p-1.5 md:pl-1.5 md:pr-3",
          onManage || open ? "border-red-300 bg-red-50 text-red-700" : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300"
        )}
      >
        <span className={cn("w-7 h-7 rounded-full flex items-center justify-center", onManage || open ? "bg-red-100" : "bg-white")}>
          <User className="w-4 h-4" />
        </span>
        <span className="hidden md:inline text-sm font-medium">{label}</span>
      </button>

      {open && (
        <>
          {/* Desktop dropdown */}
          <div role="menu" className="hidden md:block absolute right-0 top-full mt-2 w-64 bg-white rounded-xl shadow-lg border border-gray-200 py-1.5 z-50">
            {items}
          </div>

          {/* Mobile bottom sheet */}
          <div className="md:hidden fixed inset-0 z-[60]">
            <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
            <div role="menu" className="absolute inset-x-0 bottom-0 bg-white rounded-t-2xl shadow-2xl pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] animate-in slide-in-from-bottom duration-200">
              <div className="flex items-center justify-between px-4 pb-1">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Account</span>
                <button onClick={() => setOpen(false)} aria-label="Close" className="p-2 -mr-2 rounded-full hover:bg-gray-100">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              {items}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
