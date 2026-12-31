/**
 * Behavioural tests for firestore.rules — the Phase 0 permission model.
 *
 * Run:  npm run test:rules
 * (starts the Firestore emulator, which needs a JDK 21+ on PATH for firebase-tools 15)
 */
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, getDoc, deleteField, arrayUnion, arrayRemove } from 'firebase/firestore';

const PROJECT_ID = 'demo-rules-check';
const ADMIN_EMAIL = 'andrew.axtell@gmail.com';

const GAME_ID = 'game1';
const MOD_UID = 'mod-uid';
const AUTHOR_UID = 'author-uid';
const OTHER_UID = 'other-author-uid';
const ANON_UID = 'anon-uid';

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
});

// A Google sign-in. Anything that is not explicitly anonymous counts as an author.
const asAuthor = (uid = AUTHOR_UID) =>
  testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: 'google.com' } }).firestore();
// A silent anonymous session — may vote, may not author.
const asAnon = () =>
  testEnv.authenticatedContext(ANON_UID, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const asModerator = () =>
  testEnv.authenticatedContext(MOD_UID, { firebase: { sign_in_provider: 'google.com' } }).firestore();
const asAdmin = () =>
  testEnv.authenticatedContext('admin-uid', {
    email: ADMIN_EMAIL,
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

function makeEvent(overrides = {}) {
  return {
    id: 'e1',
    videoId: 'v1',
    gameId: GAME_ID,
    userId: AUTHOR_UID,
    type: 'goal',
    videoTime: 10,
    createdAt: '2026-01-01T00:00:00.000Z',
    votes: 0,
    upvotes: 0,
    downvotes: 0,
    upvoterIds: [],
    downvoterIds: [],
    status: 'unverified',
    ...overrides,
  };
}

async function seedEvents(events) {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'gameEvents', GAME_ID), { events });
  });
}

let passed = 0;
const failures = [];

async function it(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`FAIL  ${name}\n        ${err.message.split('\n')[0]}`);
  }
}

// Moderator list and a team, seeded past the rules.
await testEnv.withSecurityRulesDisabled(async ctx => {
  await setDoc(doc(ctx.firestore(), 'appConfig', 'roles'), { moderators: [MOD_UID] });
  await setDoc(doc(ctx.firestore(), 'teams', 'team1'), { name: 'Test Team', memberUids: [] });
});

console.log('\nauthoring events');

await it('an author may append their own event', async () => {
  await seedEvents([]);
  await assertSucceeds(updateDoc(doc(asAuthor(), 'gameEvents', GAME_ID), { events: [makeEvent()] }));
});

await it('an anonymous session may NOT append an event', async () => {
  await seedEvents([]);
  await assertFails(updateDoc(doc(asAnon(), 'gameEvents', GAME_ID), { events: [makeEvent({ userId: ANON_UID })] }));
});

await it('an author may edit their own unverified event', async () => {
  await seedEvents([makeEvent()]);
  await assertSucceeds(updateDoc(doc(asAuthor(), 'gameEvents', GAME_ID), { events: [makeEvent({ videoTime: 99 })] }));
});

await it('an author may NOT edit another author\'s event', async () => {
  await seedEvents([makeEvent({ userId: OTHER_UID })]);
  await assertFails(updateDoc(doc(asAuthor(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ userId: OTHER_UID, videoTime: 99 })],
  }));
});

await it('an author may delete their own unverified event', async () => {
  await seedEvents([makeEvent()]);
  await assertSucceeds(updateDoc(doc(asAuthor(), 'gameEvents', GAME_ID), { events: [] }));
});

console.log('\nverified is a latch');

await it('an author may NOT edit their own VERIFIED event', async () => {
  await seedEvents([makeEvent({ status: 'verified' })]);
  await assertFails(updateDoc(doc(asAuthor(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ status: 'verified', videoTime: 99 })],
  }));
});

await it('an author may NOT delete their own VERIFIED event', async () => {
  await seedEvents([makeEvent({ status: 'verified' })]);
  await assertFails(updateDoc(doc(asAuthor(), 'gameEvents', GAME_ID), { events: [] }));
});

await it('an author may NOT verify their own event', async () => {
  await seedEvents([makeEvent()]);
  await assertFails(updateDoc(doc(asAuthor(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ status: 'verified' })],
  }));
});

await it('a moderator may verify an event', async () => {
  await seedEvents([makeEvent()]);
  await assertSucceeds(updateDoc(doc(asModerator(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ status: 'verified' })],
  }));
});

await it('a moderator may edit a verified event', async () => {
  await seedEvents([makeEvent({ status: 'verified' })]);
  await assertSucceeds(updateDoc(doc(asModerator(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ status: 'verified', videoTime: 99 })],
  }));
});

console.log('\nvoting');

await it('an anonymous session may upvote', async () => {
  await seedEvents([makeEvent()]);
  await assertSucceeds(updateDoc(doc(asAnon(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ upvoterIds: [ANON_UID], upvotes: 1, votes: 1 })],
  }));
});

await it('an anonymous session may vote on a VERIFIED event', async () => {
  await seedEvents([makeEvent({ status: 'verified' })]);
  await assertSucceeds(updateDoc(doc(asAnon(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ status: 'verified', downvoterIds: [ANON_UID], downvotes: 1, votes: -1 })],
  }));
});

await it('a voter may NOT stuff someone else\'s uid into the vote arrays', async () => {
  await seedEvents([makeEvent()]);
  await assertFails(updateDoc(doc(asAnon(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ upvoterIds: ['someone-else'], upvotes: 1, votes: 1 })],
  }));
});

await it('a voter may NOT remove another voter', async () => {
  await seedEvents([makeEvent({ upvoterIds: [OTHER_UID], upvotes: 1, votes: 1 })]);
  await assertFails(updateDoc(doc(asAnon(), 'gameEvents', GAME_ID), { events: [makeEvent()] }));
});

await it('a vote may NOT smuggle an edit to another field', async () => {
  await seedEvents([makeEvent()]);
  await assertFails(updateDoc(doc(asAnon(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ upvoterIds: [ANON_UID], upvotes: 1, votes: 1, playerId: 'injected' })],
  }));
});

await it('a vote may NOT smuggle a status change', async () => {
  await seedEvents([makeEvent()]);
  await assertFails(updateDoc(doc(asAnon(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ upvoterIds: [ANON_UID], upvotes: 1, votes: 1, status: 'verified' })],
  }));
});

console.log('\nmoderator-only collections');

for (const [name, payload] of [
  ['games', { id: 'g2', seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2', authorTeamId: null, isVerified: false, createdAt: null }],
  ['players', { firstName: 'A', lastName: 'B', preferredName: null, nickname: null, gender: null, createdAt: null }],
  ['teams', { name: 'New Team', createdAt: null }],
  ['videos', { videoId: 'v9', gameId: GAME_ID, youtubeId: 'yt1', title: 'T', createdAt: null }],
]) {
  await it(`an author may NOT create ${name}`, async () => {
    await assertFails(setDoc(doc(asAuthor(), name, 'new-doc'), payload));
  });
  await it(`a moderator may create ${name}`, async () => {
    await assertSucceeds(setDoc(doc(asModerator(), name, `mod-${name}`), payload));
  });
}

console.log('\nManage tab: admin-only controls (src/lib/permissions.ts)');

await it('a moderator may NOT create a season', async () => {
  await assertFails(setDoc(doc(asModerator(), 'seasons', 'mod-season'), { name: 'Season 1', createdAt: null }));
});

await it('the admin may create a season', async () => {
  await assertSucceeds(setDoc(doc(asAdmin(), 'seasons', 'admin-season'), { name: 'Season 1', createdAt: null }));
});

await it('a moderator may NOT delete a season', async () => {
  await assertFails(deleteDoc(doc(asModerator(), 'seasons', 'admin-season')));
});

await it('a moderator may rename a team', async () => {
  await assertSucceeds(updateDoc(doc(asModerator(), 'teams', 'team1'), { name: 'Renamed Team' }));
});

await it('a moderator may NOT change a team\'s managers', async () => {
  await assertFails(updateDoc(doc(asModerator(), 'teams', 'team1'), { memberUids: [MOD_UID] }));
});

await it('a moderator may NOT create a team with managers', async () => {
  await assertFails(setDoc(doc(asModerator(), 'teams', 'team-with-managers'), { name: 'T', memberUids: [MOD_UID] }));
});

await it('the admin may change a team\'s managers', async () => {
  await assertSucceeds(updateDoc(doc(asAdmin(), 'teams', 'team1'), { memberUids: [AUTHOR_UID] }));
});

await it('a moderator may NOT delete a team', async () => {
  await assertFails(deleteDoc(doc(asModerator(), 'teams', 'team1')));
});

await it('a moderator may NOT set a player\'s gender', async () => {
  await assertFails(setDoc(doc(asModerator(), 'players', 'p-gender'), { firstName: 'A', lastName: 'B', gender: 'W', createdAt: null }));
});

await it('a moderator may rename a player without touching gender', async () => {
  await assertSucceeds(setDoc(doc(asAdmin(), 'players', 'p-edit'), { firstName: 'A', lastName: 'B', preferredName: null, nickname: null, gender: 'W', createdAt: null }));
  await assertSucceeds(updateDoc(doc(asModerator(), 'players', 'p-edit'), { firstName: 'Alex' }));
  await assertFails(updateDoc(doc(asModerator(), 'players', 'p-edit'), { gender: 'M' }));
});

await it('a moderator may NOT delete a player, game or video', async () => {
  await assertFails(deleteDoc(doc(asModerator(), 'players', 'p-edit')));
  await assertFails(deleteDoc(doc(asModerator(), 'games', 'mod-games')));
  await assertFails(deleteDoc(doc(asModerator(), 'videos', 'mod-videos')));
});

await it('a moderator may NOT take a player off a roster; the admin may', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'rosters', 'r1'), { teamId: 'team1', seasonId: 's1' });
    await setDoc(doc(ctx.firestore(), 'rosters', 'r1', 'players', 'p1'), { playerId: 'p1', number: '7' });
  });
  await assertFails(deleteDoc(doc(asModerator(), 'rosters', 'r1', 'players', 'p1')));
  await assertSucceeds(deleteDoc(doc(asAdmin(), 'rosters', 'r1', 'players', 'p1')));
});

await it('a moderator may NOT add a league or grant a role', async () => {
  await assertFails(setDoc(doc(asModerator(), 'leagues', 'l1'), { name: 'L' }));
  await assertFails(setDoc(doc(asModerator(), 'appConfig', 'roles'), { moderators: [MOD_UID, AUTHOR_UID] }));
});

await it('a moderator may set per-team completion on a game', async () => {
  await assertSucceeds(setDoc(doc(asModerator(), 'games', 'completion-ok'), {
    id: 'completion-ok', seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2', authorTeamId: null,
    isVerified: false, homeCompletion: 'complete', awayCompletion: 'complete_no_subs', createdAt: null,
  }));
});

await it('a game may NOT carry an unknown completion value', async () => {
  await assertFails(setDoc(doc(asModerator(), 'games', 'completion-bad'), {
    id: 'completion-bad', seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2', authorTeamId: null,
    isVerified: false, homeCompletion: 'mostly', awayCompletion: 'none', createdAt: null,
  }));
});

// Marking a side complete is an *update*, and on an update request.resource.data is the whole
// merged document — so isValidGame() sees fields the patch never touched, including ones the
// stored game may simply not have. Reading an absent key is an evaluation error in rules, so
// these games were unwritable by anyone, admin included, until isValidGame() switched to
// get(key, null). Each shape below is one that really occurs: imports predate authorTeamId,
// and a game moved to a tournament has its seasonId deleted.
const PARTIAL_GAME_SHAPES = [
  ['a fully-populated game', { id: 'g', seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2', authorTeamId: null, isVerified: false, createdAt: null }],
  ['a game with no authorTeamId', { id: 'g', seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2', isVerified: false }],
  ['a tournament game with no seasonId', { id: 'g', homeTeamId: 'team1', awayTeamId: 'team2', tournamentId: 'tour1' }],
  ['a legacy game with no id field', { seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2' }],
];

for (const [label, stored] of PARTIAL_GAME_SHAPES) {
  for (const [who, db] of [['an admin', asAdmin], ['a moderator', asModerator]]) {
    await it(`${who} may mark a side complete on ${label}`, async () => {
      const id = `complete-${label.replace(/\W+/g, '-')}-${who.replace(/\W+/g, '-')}`;
      await testEnv.withSecurityRulesDisabled(async ctx => {
        await setDoc(doc(ctx.firestore(), 'games', id), stored);
      });
      await assertSucceeds(updateDoc(doc(db(), 'games', id), {
        homeCompletion: 'complete', isVerified: false,
      }));
    });
  }
}

await it('an author may NOT mark a side complete', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'games', 'completion-author'), { id: 'completion-author', seasonId: 's1' });
  });
  await assertFails(updateDoc(doc(asAuthor(), 'games', 'completion-author'), { homeCompletion: 'complete' }));
});

await it('moving a game to a tournament may delete its seasonId', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'games', 'to-tournament'), {
      id: 'to-tournament', seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2',
    });
  });
  await assertSucceeds(updateDoc(doc(asModerator(), 'games', 'to-tournament'), {
    tournamentId: 'tour1', seasonId: deleteField(),
  }));
});

await it('a game field may NOT be updated to the wrong type', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'games', 'wrong-type'), { id: 'wrong-type', seasonId: 's1' });
  });
  await assertFails(updateDoc(doc(asModerator(), 'games', 'wrong-type'), { seasonId: 42 }));
  await assertFails(updateDoc(doc(asModerator(), 'games', 'wrong-type'), { isVerified: 'yes' }));
});

await it('a game may NOT be created without an id', async () => {
  await assertFails(setDoc(doc(asModerator(), 'games', 'no-id'), {
    seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2',
  }));
  await assertFails(setDoc(doc(asModerator(), 'games', 'empty-id'), {
    id: '', seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2',
  }));
});

await it('an author may NOT write aggregated data', async () => {
  await assertFails(setDoc(doc(asAuthor(), 'aggregated', 'games'), { data: [] }));
});

console.log('\nauthors adding a game (Track tab)');

const authorGame = (id, overrides = {}) => ({
  id, seasonId: 's1', homeTeamId: 'team1', awayTeamId: 'team2', isVerified: false,
  homeCompletion: 'none', awayCompletion: 'none', authorId: AUTHOR_UID, authorTeamId: '', ...overrides,
});

await it('an author may create a new, untracked game in their own name', async () => {
  await assertSucceeds(setDoc(doc(asAuthor(), 'games', 'author-game'), authorGame('author-game')));
});

await it('an anonymous session may NOT create a game', async () => {
  await assertFails(setDoc(doc(asAnon(), 'games', 'anon-game'), authorGame('anon-game', { authorId: ANON_UID })));
});

await it('an author may NOT create a game in someone else\'s name', async () => {
  await assertFails(setDoc(doc(asAuthor(), 'games', 'other-game'), authorGame('other-game', { authorId: OTHER_UID })));
});

await it('an author may NOT create a game already marked complete', async () => {
  await assertFails(setDoc(doc(asAuthor(), 'games', 'done-game'), authorGame('done-game', { homeCompletion: 'complete' })));
  await assertFails(setDoc(doc(asAuthor(), 'games', 'done-game'), authorGame('done-game', { isVerified: true })));
});

await it('an author may NOT claim a team they do not manage', async () => {
  await assertFails(setDoc(doc(asAuthor(), 'games', 'team-game'), authorGame('team-game', { authorTeamId: 'team1' })));
});

await it('an author may NOT create a game whose id does not match its document', async () => {
  await assertFails(setDoc(doc(asAuthor(), 'games', 'doc-a'), authorGame('doc-b')));
});

await it('an author may NOT edit a game, even their own', async () => {
  await assertFails(updateDoc(doc(asAuthor(), 'games', 'author-game'), { tag: 'Final' }));
});

await it('an author may create a video, in their own name, for a game that exists', async () => {
  await assertSucceeds(setDoc(doc(asAuthor(), 'videos', 'author-video'), { videoId: 'author-video', gameId: 'author-game', authorId: AUTHOR_UID, youtubeId: 'yt-author', title: 'T', createdAt: null }));
});

await it('an author may NOT create a video in someone else\'s name', async () => {
  await assertFails(setDoc(doc(asAuthor(), 'videos', 'stolen-video'), { videoId: 'stolen-video', gameId: 'author-game', authorId: OTHER_UID, youtubeId: 'yt-s', title: 'T', createdAt: null }));
});

await it('an author may NOT create a video for a game that does not exist', async () => {
  await assertFails(setDoc(doc(asAuthor(), 'videos', 'orphan-video'), { videoId: 'orphan-video', gameId: 'no-such-game', authorId: AUTHOR_UID, youtubeId: 'yt-x', title: 'T', createdAt: null }));
});

const existingAgg = { id: 'old-game', homeTeamId: 'team1', awayTeamId: 'team2', homeCompletion: 'complete', awayCompletion: 'complete' };
await testEnv.withSecurityRulesDisabled(async ctx => {
  await setDoc(doc(ctx.firestore(), 'aggregated', 'games'), { data: [existingAgg] });
  await setDoc(doc(ctx.firestore(), 'aggregated', 'videos'), { data: [{ id: 'old-video', gameId: 'old-game' }] });
});

await it('an author may append their new game to the aggregated games list', async () => {
  await assertSucceeds(updateDoc(doc(asAuthor(), 'aggregated', 'games'), { data: arrayUnion(authorGame('author-game')) }));
});

await it('an author may append a video for an existing game to the aggregated videos list', async () => {
  await assertSucceeds(updateDoc(doc(asAuthor(), 'aggregated', 'videos'), { data: arrayUnion({ id: 'author-video', gameId: 'author-game', authorId: AUTHOR_UID }) }));
});

await it('an author may NOT append a video in someone else\'s name', async () => {
  await assertFails(updateDoc(doc(asAuthor(), 'aggregated', 'videos'), { data: arrayUnion({ id: 'v-other', gameId: 'author-game', authorId: OTHER_UID }) }));
});

await it('an author may NOT append a game that does not exist, or one marked complete', async () => {
  await assertFails(updateDoc(doc(asAuthor(), 'aggregated', 'games'), { data: arrayUnion(authorGame('ghost-game')) }));
  await assertFails(updateDoc(doc(asAuthor(), 'aggregated', 'games'), { data: arrayUnion(authorGame('author-game', { homeCompletion: 'complete' })) }));
});

await it('an author may NOT remove or rewrite aggregated entries', async () => {
  await assertFails(updateDoc(doc(asAuthor(), 'aggregated', 'games'), { data: arrayRemove(existingAgg) }));
  await assertFails(updateDoc(doc(asAuthor(), 'aggregated', 'games'), { data: [authorGame('author-game'), { ...existingAgg, homeCompletion: 'none' }] }));
});

await it('an author may NOT append to any other aggregated doc', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'aggregated', 'players'), { data: [] });
  });
  await assertFails(updateDoc(doc(asAuthor(), 'aggregated', 'players'), { data: arrayUnion({ id: 'p-new' }) }));
});

console.log('\nroles');

await it('appConfig/roles is publicly readable (uids only, no addresses)', async () => {
  await assertSucceeds(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'appConfig', 'roles')));
});

await it('a moderator may NOT grant moderator access', async () => {
  await assertFails(updateDoc(doc(asModerator(), 'appConfig', 'roles'), { moderators: [MOD_UID, AUTHOR_UID] }));
});

await it('the admin may grant moderator access', async () => {
  await assertSucceeds(updateDoc(doc(asAdmin(), 'appConfig', 'roles'), { moderators: [MOD_UID, AUTHOR_UID] }));
});

console.log('\nplayer opt-out');

await it('appConfig/hiddenPlayers is publicly readable (the front end filters on it)', async () => {
  await assertSucceeds(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'appConfig', 'hiddenPlayers')));
});

await it('a moderator may NOT hide a player from the stat pages', async () => {
  await assertFails(setDoc(doc(asModerator(), 'appConfig', 'hiddenPlayers'), { playerIds: ['p1'] }));
});

await it('the admin may hide a player from the stat pages', async () => {
  await assertSucceeds(setDoc(doc(asAdmin(), 'appConfig', 'hiddenPlayers'), { playerIds: ['p1'] }));
});

console.log('\nteams');

await it('a non-member may NOT edit a team', async () => {
  await assertFails(updateDoc(doc(asAuthor(OTHER_UID), 'teams', 'team1'), { name: 'Hijacked' }));
});

await it('a team manager may edit their team', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'teams', 'team1'), { name: 'Test Team', memberUids: [AUTHOR_UID] });
  });
  await assertSucceeds(updateDoc(doc(asAuthor(), 'teams', 'team1'), { name: 'Renamed' }));
});

console.log('\nsuggestions: creating');

// The admin test above promoted AUTHOR_UID to moderator — reset to a clean single-moderator
// roster so the suggestion tests are not accidentally exercising moderator rights.
await testEnv.withSecurityRulesDisabled(async ctx => {
  await setDoc(doc(ctx.firestore(), 'appConfig', 'roles'), { moderators: [MOD_UID] });
  await setDoc(doc(ctx.firestore(), 'gameEvents', GAME_ID), {
    events: [makeEvent({ id: 'e1', userId: OTHER_UID })],
  });
});

function makeSuggestion(overrides = {}) {
  return {
    gameId: GAME_ID,
    videoId: 'v1',
    kind: 'edit',
    targetEventId: 'e1',
    patch: { videoTime: 15 },
    baseline: { videoTime: 10 },
    authorId: AUTHOR_UID,
    status: 'open',
    upvoterIds: [],
    downvoterIds: [],
    score: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const suggDoc = (ctxDb, id = 'sugg1') => doc(ctxDb, 'gameEvents', GAME_ID, 'suggestions', id);

await it('an author may suggest an edit', async () => {
  await assertSucceeds(setDoc(suggDoc(asAuthor()), makeSuggestion()));
});

await it('an anonymous session may suggest an edit', async () => {
  await assertSucceeds(setDoc(suggDoc(asAnon(), 'sugg-anon'), makeSuggestion({ authorId: ANON_UID })));
});

await it('a suggestion may NOT be created under someone else\'s authorId', async () => {
  await assertFails(setDoc(suggDoc(asAuthor(), 'sugg-forged'), makeSuggestion({ authorId: OTHER_UID })));
});

await it('a suggestion may NOT arrive pre-voted', async () => {
  await assertFails(setDoc(suggDoc(asAuthor(), 'sugg-prevoted'), makeSuggestion({ upvoterIds: [AUTHOR_UID] })));
});

// No free text anywhere in this document — `reason` is a closed set of four fixed strings,
// required only for 'delete' and forbidden everywhere else.
await it('a "delete" suggestion needs a reason', async () => {
  await assertFails(setDoc(suggDoc(asAuthor(), 'sugg-del-noreason'), makeSuggestion({ kind: 'delete', targetEventId: 'e1', patch: {}, baseline: {} })));
});

await it('a "delete" suggestion with an arbitrary reason string is rejected', async () => {
  await assertFails(setDoc(suggDoc(asAuthor(), 'sugg-del-freetext'), makeSuggestion({ kind: 'delete', targetEventId: 'e1', patch: {}, baseline: {}, reason: 'wrong player was credited here' })));
});

await it('a "delete" suggestion with a reason from the closed set succeeds', async () => {
  await assertSucceeds(setDoc(suggDoc(asAuthor(), 'sugg-del-ok'), makeSuggestion({ kind: 'delete', targetEventId: 'e1', patch: {}, baseline: {}, reason: 'did_not_happen' })));
});

await it('an "edit" suggestion may NOT carry a reason field at all', async () => {
  await assertFails(setDoc(suggDoc(asAuthor(), 'sugg-edit-reason'), makeSuggestion({ reason: 'did_not_happen' })));
});

await it('an unrecognised extra field is rejected', async () => {
  await assertFails(setDoc(suggDoc(asAuthor(), 'sugg-extra'), { ...makeSuggestion(), weight: 5 }));
});

console.log('\nsuggestions: voting');

await it('an anonymous session may upvote a suggestion', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertSucceeds(updateDoc(suggDoc(asAnon()), { upvoterIds: [ANON_UID], score: 1 }));
});

await it('a voter may NOT stuff another uid into a suggestion\'s vote arrays', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertFails(updateDoc(suggDoc(asAnon()), { upvoterIds: ['someone-else'], score: 1 }));
});

await it('a vote may NOT smuggle a patch change alongside it', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertFails(updateDoc(suggDoc(asAnon()), { upvoterIds: [ANON_UID], score: 1, patch: { videoTime: 999 } }));
});

console.log('\nsuggestions: resolving');

await it('the suggestion\'s own author may NOT accept it', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertFails(updateDoc(suggDoc(asAuthor()), { status: 'accepted', resolvedBy: AUTHOR_UID }));
});

await it('the target event\'s author may NOT accept a suggestion on their own event', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  // e1 is authored by OTHER_UID; confirm even the event's own author has no special path in.
  await assertFails(updateDoc(suggDoc(asAuthor(OTHER_UID)), { status: 'accepted', resolvedBy: OTHER_UID }));
});

await it('a moderator may accept a suggestion', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertSucceeds(updateDoc(suggDoc(asModerator()), { status: 'accepted', resolvedBy: MOD_UID, resolvedAt: '2026-01-02T00:00:00.000Z' }));
});

await it('a moderator may reject a suggestion', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertSucceeds(updateDoc(suggDoc(asModerator()), { status: 'rejected', resolvedBy: MOD_UID, resolvedAt: '2026-01-02T00:00:00.000Z' }));
});

console.log('\nsuggestions: withdrawing / removing');

await it('the author may withdraw their own OPEN suggestion', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertSucceeds(deleteDoc(suggDoc(asAuthor())));
});

await it('the author may NOT withdraw it once it is no longer open', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion({ status: 'rejected' })); });
  await assertFails(deleteDoc(suggDoc(asAuthor())));
});

await it('another author may NOT delete someone else\'s suggestion', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertFails(deleteDoc(suggDoc(asAuthor(OTHER_UID))));
});

await it('a moderator may NOT delete someone else\'s suggestion; the admin may', async () => {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(suggDoc(ctx.firestore()), makeSuggestion()); });
  await assertFails(deleteDoc(suggDoc(asModerator())));
  await assertSucceeds(deleteDoc(suggDoc(asAdmin())));
});

console.log('\nrevisions');

const revDoc = (ctxDb, id = 'rev1') => doc(ctxDb, 'gameEvents', GAME_ID, 'revisions', id);
const makeRevision = () => ({
  gameId: GAME_ID, targetEventId: 'e1', before: { videoTime: 10 }, after: { videoTime: 15 },
  suggestionId: 'sugg1', suggestedBy: AUTHOR_UID, resolvedBy: MOD_UID, createdAt: '2026-01-02T00:00:00.000Z',
});

await it('an author may NOT write a revision', async () => {
  await assertFails(setDoc(revDoc(asAuthor()), makeRevision()));
});

await it('a moderator may write a revision', async () => {
  await assertSucceeds(setDoc(revDoc(asModerator()), makeRevision()));
});

await it('revisions are publicly readable', async () => {
  await assertSucceeds(getDoc(revDoc(testEnv.unauthenticatedContext().firestore())));
});

console.log('\nfilm bookmarks');

const markDoc = (ctxDb, uid = AUTHOR_UID) => doc(ctxDb, 'filmBookmarks', uid, 'videos', 'v_vid1');
const marks = { items: [{ id: '1', t: 12.5, note: 'hoop open' }], label: 'A vs B' };

await it('a signed-in user may save and read their own bookmarks', async () => {
  await assertSucceeds(setDoc(markDoc(asAuthor()), marks));
  await assertSucceeds(getDoc(markDoc(asAuthor())));
});

await it('nobody else may read them, not even an admin', async () => {
  await assertFails(getDoc(markDoc(asAuthor(OTHER_UID))));
  await assertFails(getDoc(markDoc(asAdmin())));
  await assertFails(getDoc(markDoc(testEnv.unauthenticatedContext().firestore())));
});

await it('nobody may write into someone else\'s bookmarks', async () => {
  await assertFails(setDoc(markDoc(asAuthor(OTHER_UID)), marks));
});

await it('an anonymous session may NOT save bookmarks to the server', async () => {
  await assertFails(setDoc(markDoc(asAnon(), ANON_UID), marks));
});

await it('bookmark docs reject unknown fields', async () => {
  await assertFails(setDoc(markDoc(asAuthor()), { ...marks, owner: 'x' }));
});

await testEnv.cleanup();

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  failures.forEach(f => console.log(`  - ${f}`));
  process.exit(1);
}
