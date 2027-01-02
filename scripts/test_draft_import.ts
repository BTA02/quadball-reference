// Checks for turning a tracker's output into drafts (src/lib/draftImport.ts). No network, no data.
//   npx tsx scripts/test_draft_import.ts
import assert from 'node:assert/strict';
import { buildImport, type GameEventsDoc } from '../src/lib/draftImport';
import { isDraftEvent, withoutDrafts } from '../src/lib/draftEvents';
import { parsePredictions } from '../src/lib/subPredictions';
import type { GameEvent } from '../src/App';

const sides = {
  home: { id: 'H', name: 'Home', subsComplete: false, roster: [{ playerId: 'h7', number: '7' }, { playerId: 'h8', number: '8' }] },
  away: { id: 'A', name: 'Away', subsComplete: false, roster: [{ playerId: 'a3', number: '3' }] },
};
const file = (events: object[]) => parsePredictions({ version: 1, videoId: 'v1', source: 'onfield', events })!;
const run = (events: object[], now: GameEventsDoc = { events: [], temps: [] }, more = {}) =>
  buildImport(file(events), { now, video: { id: 'v1', gameId: 'g1' }, userId: 'u', sides, skipComplete: true, includeUnnamed: true, ...more });
const named = (d: GameEventsDoc, from: string, to: string): GameEventsDoc =>
  ({ events: d.events.map(e => (e.playerId === from ? { ...e, playerId: to } : e)), temps: d.temps.filter(t => t.id !== from) });

const sub = [
  { type: 'sub_out', t: 50, team: 'home', person: 'p1', playerId: 'h7', pair: 'x', confidence: 0.9 },
  { type: 'sub_in', t: 50, team: 'home', person: 'p2', pair: 'x', position: 'beater', confidence: 0.9 },
  { type: 'sub_out', t: 90, team: 'home', person: 'p2', confidence: 0.9 },
];
const tests: Record<string, () => void> = {
  'named people keep their player, unnamed ones get one temp each'() {
    const r = run(sub);
    assert.equal(r.added.length, 3);
    assert.equal(r.newTemps.length, 1);
    const [out, inn, later] = r.added;
    assert.equal(out.playerId, 'h7');
    assert.equal(inn.playerId, r.newTemps[0].id);
    assert.equal(later.playerId, inn.playerId);
    assert.equal(inn.relatedEventId, out.id);
    assert.equal(inn.position, 'beater');
  },
  'drafts never count'() {
    const r = run(sub);
    assert.ok(r.added.every(isDraftEvent));
    assert.equal(withoutDrafts(r.next.events).length, 0);
  },
  'sending again replaces the last drafts instead of doubling them'() {
    const a = run(sub), b = run(sub, a.next);
    assert.equal(b.replaced.length, 3);
    assert.equal(b.next.events.length, 3);
    assert.equal(b.next.temps.length, 1);
  },
  'a name given on the site survives sending again'() {
    const a = run(sub), b = run(sub, named(a.next, a.newTemps[0].id, 'h8'));
    assert.equal(b.newTemps.length, 0);
    assert.deepEqual(b.added.map(e => e.playerId), ['h7', 'h8', 'h8']);
  },
  'confirmed events stay, and are not drafted a second time'() {
    const a = run(sub);
    const now = { ...a.next, events: a.next.events.map((e, i) => (i < 2 ? { ...e, draft: undefined, draftInfo: undefined } as GameEvent : e)) };
    const b = run(sub, now);
    assert.equal(b.next.events.length, 3);
    assert.equal(withoutDrafts(b.next.events).length, 2);
    assert.equal(b.added[0].playerId, a.newTemps[0].id, 'the person confirmed as a temp is still that temp');
  },
  'other events and other videos are untouched'() {
    const goal = { id: 'goal', videoId: 'v1', type: 'goal', videoTime: 50, teamId: 'H', playerId: 'h7' } as unknown as GameEvent;
    const other = { ...run(sub).added[0], id: 'o', videoId: 'v2' } as GameEvent;
    const r = run(sub, { events: [goal, other], temps: [] });
    assert.ok(r.next.events.includes(goal) && r.next.events.includes(other));
  },
  'a side whose subs are complete is skipped'() {
    const r = run(sub, undefined, { sides: { ...sides, home: { ...sides.home, subsComplete: true } } });
    assert.equal(r.added.length, 0);
  },
  'shirt numbers match the roster when nobody was picked'() {
    assert.equal(run([{ type: 'sub_in', t: 9, team: 'away', person: 'q', number: '03' }]).added[0].playerId, 'a3');
  },
  'starters are marked'() {
    assert.ok(run([{ type: 'sub_in', t: 2, team: 'away', person: 'q', starter: true }]).added[0].draftInfo?.starter);
  },
};
let bad = 0;
for (const [name, f] of Object.entries(tests)) try { f(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n' + (e as Error).message); }
process.exit(bad ? 1 : 0);
