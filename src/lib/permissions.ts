/**
 * Who may do what on the Manage tab.
 *
 * One table, read by both halves of the client: the UI uses it to decide what to show, and every
 * write handler in App.tsx calls `can()` again before it touches Firestore, so a hidden button is
 * never the only thing standing in the way. Neither of those is a real defence on its own, since
 * anything in the browser can be bypassed. The real one is firestore.rules, which enforces the
 * same table server-side. Keep the three in step: change a row here, change the rule with it.
 */

export type UserRole = 'user' | 'author' | 'moderator' | 'admin';

const RANK: Record<UserRole, number> = { user: 0, author: 1, moderator: 2, admin: 3 };

export const atLeast = (role: UserRole, min: UserRole) => RANK[role] >= RANK[min];

/** Manage tab sections, left to right. Everything after Players is admin-only. */
export const MANAGE_SECTIONS = [
  { key: 'games', label: 'Games', minRole: 'moderator' },
  { key: 'teams', label: 'Teams', minRole: 'moderator' },
  { key: 'rosters', label: 'Rosters', minRole: 'moderator' },
  { key: 'tournaments', label: 'Tournaments', minRole: 'moderator' },
  { key: 'players', label: 'Players', minRole: 'moderator' },
  { key: 'seasons', label: 'Seasons', minRole: 'admin' },
  { key: 'videos', label: 'Videos', minRole: 'admin' },
  { key: 'events', label: 'Events', minRole: 'admin' },
  { key: 'leagues', label: 'Leagues', minRole: 'admin' },
  { key: 'roles', label: 'Roles', minRole: 'admin' },
  { key: 'activity', label: 'Activity', minRole: 'admin' },
  { key: 'import', label: 'Import', minRole: 'admin' },
  { key: 'merge', label: 'Merge', minRole: 'admin' },
  { key: 'search', label: 'Search', minRole: 'admin' },
] as const satisfies readonly { key: string; label: string; minRole: UserRole }[];

export type ManageSection = typeof MANAGE_SECTIONS[number]['key'];

export const DEFAULT_MANAGE_SECTION: ManageSection = 'games';

export function visibleSections(role: UserRole) {
  return MANAGE_SECTIONS.filter(s => atLeast(role, s.minRole));
}

export function canOpenSection(role: UserRole, section: ManageSection) {
  const s = MANAGE_SECTIONS.find(x => x.key === section);
  return !!s && atLeast(role, s.minRole);
}

/**
 * Every write the Manage tab can make. Mirrors firestore.rules: a moderator can add and edit the
 * five moderator sections, and every delete is the admin's, including taking a player off a roster.
 * Adding a game is the one exception: anyone signed in can add one from the Track tab, and the
 * rules hold an author to a new, untracked game in their own name.
 */
const ACTIONS = {
  'game.add': 'author',
  'game.edit': 'moderator',
  'game.delete': 'admin',

  'team.add': 'moderator',
  'team.edit': 'moderator',
  // Team managers can edit their own team's rosters (isTeamManager in the rules), so naming them
  // hands out access. That makes it an admin control.
  'team.editManagers': 'admin',
  'team.delete': 'admin',

  'roster.add': 'moderator',
  'roster.editPlayers': 'moderator',
  'roster.removePlayer': 'admin',
  'roster.delete': 'admin',

  'tournament.add': 'moderator',
  'tournament.edit': 'moderator',
  'tournament.delete': 'admin',

  'player.add': 'moderator',
  'player.edit': 'moderator',
  // Roster-eligibility gender is never displayed and never leaves the admin view.
  'player.editGender': 'admin',
  'player.hideFromStats': 'admin',
  'player.importCsv': 'admin',
  'player.delete': 'admin',

  'season.add': 'admin',
  'season.edit': 'admin',
  'season.delete': 'admin',

  'video.delete': 'admin',

  'league.add': 'admin',
  'league.edit': 'admin',
  'league.delete': 'admin',

  'role.grant': 'admin',
  'role.revoke': 'admin',

  'admin.events': 'admin',
  'admin.import': 'admin',
  'admin.merge': 'admin',
  'admin.migrate': 'admin',
} as const satisfies Record<string, UserRole>;

export type ManageAction = keyof typeof ACTIONS;

export function can(role: UserRole, action: ManageAction) {
  return atLeast(role, ACTIONS[action]);
}

export function requiredRole(action: ManageAction): UserRole {
  return ACTIONS[action];
}
