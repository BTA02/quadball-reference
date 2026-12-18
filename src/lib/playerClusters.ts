/**
 * Playstyle clustering: groups players by their box-score profile, with no archetypes
 * defined up front. Each player becomes a row of rate stats, the columns are z-scored
 * across the pool, k-means finds the groups, and each group is then described by the
 * stats where its average sits furthest from the pool's.
 *
 * Small data is the norm here (tens of players), so the module also says how much to
 * trust the groups:
 *  - silhouette per k (2..6), next to the same score on noise (every column shuffled on
 *    its own, which keeps each stat's spread but breaks any link between stats), and
 *  - bootstrap stability per group (Hennig's Jaccard: resample the players, re-cluster,
 *    and see how well each group is found again; above ~0.75 is a group, below ~0.5 isn't).
 *
 * Everything is deterministic (seeded), so the page shows the same answer on every load.
 */

/**
 * Per-minute stats need real minutes, and minutes come from tracked subs. A side whose subs
 * weren't tracked has only its starting lineup (about 7 sub_ins), so its starters look like
 * they played the whole video with almost no events. This keeps a side's player attribution
 * only when it has at least `minSubIns` sub_ins (lineup plus a few real subs); other sides
 * keep all their events, with no player attached.
 */
export function onlySidesWithTrackedSubs<T extends { gameId?: string; teamId?: string | null; playerId?: string | null; type: string }>(
  events: T[], minSubIns = 10
): { events: T[]; keptSides: number; droppedSides: number } {
  const subs = new Map<string, number>();
  const playerTeam = new Map<string, string>();
  for (const e of events) {
    if (e.playerId && e.teamId) playerTeam.set(`${e.gameId}|${e.playerId}`, e.teamId);
    if (e.type === 'sub_in' && e.teamId) subs.set(`${e.gameId}|${e.teamId}`, (subs.get(`${e.gameId}|${e.teamId}`) || 0) + 1);
  }
  const sides = new Set<string>();
  const out: T[] = [];
  for (const e of events) {
    const teamId = e.teamId || (e.playerId ? playerTeam.get(`${e.gameId}|${e.playerId}`) : undefined);
    if (!teamId) { out.push(e); continue; }
    const key = `${e.gameId}|${teamId}`;
    sides.add(key);
    if ((subs.get(key) || 0) >= minSubIns) { out.push(e); continue; }
    // Keep every event (possession counting for the other side reads this side's turnovers
    // and shots too), only without the player.
    out.push({ ...e, teamId, playerId: null });
  }
  let kept = 0;
  sides.forEach(k => { if ((subs.get(k) || 0) >= minSubIns) kept++; });
  return { events: out, keptSides: kept, droppedSides: sides.size - kept };
}

export interface ClusterFeature {
  key: string;
  label: string;        // short column label, e.g. G/20
  name: string;         // plain-language name, e.g. Goals per 20 min
  high: string;         // trait phrase when a group is well above average
  low: string;          // ... and well below
  format?: (v: number) => string;
}

export interface ClusterInputRow {
  id: string;
  name: string;
  minutes: number;
  values: Record<string, number | null>; // null = not enough sample; imputed to the pool mean
}

export interface ClusterMember {
  id: string;
  name: string;
  minutes: number;
  cluster: number;
  x: number;            // PCA coordinates
  y: number;
  distance: number;     // distance to own group centre (z units); smallest = most typical
  silhouette: number;
  z: number[];
  raw: (number | null)[];
}

/** A named archetype as a direction in z-space: +1 = well above the pool, -1 = well below. */
export interface ArchetypeTemplate {
  name: string;
  description: string;
  weights: Record<string, number>;
}

export interface ClusterProfile {
  index: number;
  /** Closest named archetype by cosine match of the group's centre (each name used once). */
  archetype: { name: string; description: string; match: number } | null;
  size: number;
  meanZ: number[];      // per feature
  meanRaw: number[];    // per feature
  traits: { feature: number; z: number }[]; // sorted by |z|, strongest first
  suggestedName: string;
  stability: number;    // mean bootstrap Jaccard, 0..1
  members: ClusterMember[]; // most typical first
}

export interface KScore { k: number; silhouette: number; noise: number; noiseHigh: number }

export interface ClusterResult {
  features: ClusterFeature[];
  k: number;
  kScores: KScore[];
  silhouette: number;
  profiles: ClusterProfile[];
  members: ClusterMember[];
  axes: { varianceShare: number; loadings: number[] }[]; // PC1, PC2
  poolMeans: number[];
  poolSds: number[];
}

// ─── Seeded RNG ──────────────────────────────────────────────────────

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Linear algebra helpers ──────────────────────────────────────────

function dist2(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
  return s;
}

export function standardize(rows: (number | null)[][]): { z: number[][]; means: number[]; sds: number[] } {
  const d = rows[0]?.length ?? 0;
  const means: number[] = [];
  const sds: number[] = [];
  for (let j = 0; j < d; j++) {
    const vals = rows.map(r => r[j]).filter((v): v is number => v != null && Number.isFinite(v));
    const m = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
    const sd = vals.length > 1 ? Math.sqrt(vals.reduce((s, v) => s + (v - m) ** 2, 0) / (vals.length - 1)) : 0;
    means.push(m);
    sds.push(sd);
  }
  const z = rows.map(r => r.map((v, j) => (v == null || !Number.isFinite(v) || sds[j] === 0) ? 0 : (v - means[j]) / sds[j]));
  return { z, means, sds };
}

// ─── k-means (k-means++ seeding, best of several restarts) ──────────

export function kmeans(X: number[][], k: number, seed = 1, restarts = 12, maxIter = 100): { labels: number[]; centers: number[][]; inertia: number } {
  const n = X.length;
  const rand = mulberry32(seed);
  let best = { labels: new Array(n).fill(0), centers: [] as number[][], inertia: Infinity };
  if (n === 0 || k < 1) return best;
  k = Math.min(k, n);

  for (let r = 0; r < restarts; r++) {
    const centers: number[][] = [X[Math.floor(rand() * n)].slice()];
    while (centers.length < k) {
      const d = X.map(x => Math.min(...centers.map(c => dist2(x, c))));
      const total = d.reduce((s, v) => s + v, 0);
      let t = rand() * total;
      let pick = 0;
      for (; pick < n - 1; pick++) { t -= d[pick]; if (t <= 0) break; }
      centers.push(X[pick].slice());
    }
    const labels = new Array(n).fill(-1);
    for (let it = 0; it < maxIter; it++) {
      let changed = false;
      for (let i = 0; i < n; i++) {
        let bi = 0, bd = Infinity;
        for (let c = 0; c < k; c++) { const dd = dist2(X[i], centers[c]); if (dd < bd) { bd = dd; bi = c; } }
        if (labels[i] !== bi) { labels[i] = bi; changed = true; }
      }
      for (let c = 0; c < k; c++) {
        const pts = X.filter((_, i) => labels[i] === c);
        if (pts.length === 0) { centers[c] = X[Math.floor(rand() * n)].slice(); changed = true; continue; }
        centers[c] = pts[0].map((_, j) => pts.reduce((s, p) => s + p[j], 0) / pts.length);
      }
      if (!changed) break;
    }
    const inertia = X.reduce((s, x, i) => s + dist2(x, centers[labels[i]]), 0);
    if (inertia < best.inertia) best = { labels: labels.slice(), centers: centers.map(c => c.slice()), inertia };
  }
  return best;
}

export function silhouetteScores(X: number[][], labels: number[]): number[] {
  const n = X.length;
  const ks = Array.from(new Set(labels));
  if (ks.length < 2) return new Array(n).fill(0);
  const D = X.map(a => X.map(b => Math.sqrt(dist2(a, b))));
  return X.map((_, i) => {
    const own = labels[i];
    const byCluster = new Map<number, { s: number; c: number }>();
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const e = byCluster.get(labels[j]) || { s: 0, c: 0 };
      e.s += D[i][j]; e.c++;
      byCluster.set(labels[j], e);
    }
    const ownE = byCluster.get(own);
    if (!ownE || ownE.c === 0) return 0; // singleton
    const a = ownE.s / ownE.c;
    let b = Infinity;
    byCluster.forEach((e, c) => { if (c !== own) b = Math.min(b, e.s / e.c); });
    return (b - a) / Math.max(a, b);
  });
}

const mean = (v: number[]) => v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;

/** Silhouette of the same k on noise: each column shuffled independently. Mean and ~90th pct. */
function noiseSilhouette(X: number[][], k: number, seed: number, reps = 12): { mean: number; high: number } {
  const rand = mulberry32(seed);
  const d = X[0].length;
  const scores: number[] = [];
  for (let r = 0; r < reps; r++) {
    const cols = Array.from({ length: d }, (_, j) => {
      const c = X.map(x => x[j]);
      for (let i = c.length - 1; i > 0; i--) { const t = Math.floor(rand() * (i + 1)); [c[i], c[t]] = [c[t], c[i]]; }
      return c;
    });
    const Y = X.map((_, i) => cols.map(c => c[i]));
    const { labels } = kmeans(Y, k, seed + r + 1, 6);
    scores.push(mean(silhouetteScores(Y, labels)));
  }
  scores.sort((a, b) => a - b);
  return { mean: mean(scores), high: scores[Math.min(scores.length - 1, Math.floor(scores.length * 0.9))] };
}

/** Hennig-style bootstrap stability: per original cluster, mean best-match Jaccard. */
function bootstrapStability(X: number[][], labels: number[], k: number, seed: number, reps = 40): number[] {
  const n = X.length;
  const rand = mulberry32(seed);
  const sums = new Array(k).fill(0);
  for (let r = 0; r < reps; r++) {
    const idx = Array.from({ length: n }, () => Math.floor(rand() * n));
    const uniq = Array.from(new Set(idx));
    const sample = idx.map(i => X[i]);
    const res = kmeans(sample, k, seed + 100 + r, 6);
    // label each unique original point by the cluster its first bootstrap copy got
    const bootLabel = new Map<number, number>();
    idx.forEach((orig, pos) => { if (!bootLabel.has(orig)) bootLabel.set(orig, res.labels[pos]); });
    for (let c = 0; c < k; c++) {
      const A = new Set(uniq.filter(i => labels[i] === c));
      if (A.size === 0) continue; // original group absent from this resample: skip, not a miss
      let bestJ = 0;
      for (let b = 0; b < k; b++) {
        const B = new Set(uniq.filter(i => bootLabel.get(i) === b));
        let inter = 0;
        A.forEach(i => { if (B.has(i)) inter++; });
        const uni = A.size + B.size - inter;
        if (uni > 0) bestJ = Math.max(bestJ, inter / uni);
      }
      sums[c] += bestJ;
    }
  }
  return sums.map(s => s / reps);
}

/** Top-2 principal components by power iteration on the covariance of z. */
function pca2(X: number[][], seed: number): { coords: number[][]; axes: { varianceShare: number; loadings: number[] }[] } {
  const n = X.length;
  const d = X[0].length;
  const C = Array.from({ length: d }, (_, a) => Array.from({ length: d }, (_, b) => X.reduce((s, x) => s + x[a] * x[b], 0) / Math.max(1, n - 1)));
  const total = C.reduce((s, row, i) => s + row[i], 0) || 1;
  const rand = mulberry32(seed);
  const comps: { vec: number[]; val: number }[] = [];
  const M = C.map(r => r.slice());
  for (let c = 0; c < Math.min(2, d); c++) {
    let v = Array.from({ length: d }, () => rand() - 0.5);
    for (let it = 0; it < 300; it++) {
      const w = M.map(row => row.reduce((s, x, j) => s + x * v[j], 0));
      const norm = Math.sqrt(w.reduce((s, x) => s + x * x, 0)) || 1;
      v = w.map(x => x / norm);
    }
    const val = M.map(row => row.reduce((s, x, j) => s + x * v[j], 0)).reduce((s, x, i) => s + x * v[i], 0);
    // Sign convention: the largest loading is positive, so the axis reads "more of X" to the right.
    const big = v.reduce((bi, x, i) => Math.abs(x) > Math.abs(v[bi]) ? i : bi, 0);
    if (v[big] < 0) v = v.map(x => -x);
    comps.push({ vec: v, val });
    for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) M[a][b] -= val * v[a] * v[b];
  }
  while (comps.length < 2) comps.push({ vec: new Array(d).fill(0), val: 0 });
  const coords = X.map(x => comps.map(c => c.vec.reduce((s, w, j) => s + w * x[j], 0)));
  return { coords, axes: comps.map(c => ({ varianceShare: c.val / total, loadings: c.vec })) };
}

/** A short working name from a group's two strongest traits. Andrew names them for real. */
function suggestName(features: ClusterFeature[], traits: { feature: number; z: number }[]): string {
  const strong = traits.filter(t => Math.abs(t.z) >= 0.5).slice(0, 2);
  if (strong.length === 0) return 'Average profile';
  return strong.map(t => t.z > 0 ? features[t.feature].high : features[t.feature].low).join(', ');
}

/** Match each group's centre to at most one template, best matches first; below 0.5, or missing a core trait, stays unnamed. */
function matchTemplates(centers: number[][], features: ClusterFeature[], templates: ArchetypeTemplate[]) {
  const pairs: { c: number; t: number; match: number }[] = [];
  centers.forEach((center, c) => templates.forEach((tpl, t) => {
    let dot = 0, nc = 0, nt = 0, overlap = 0, missesCore = false;
    features.forEach((f, j) => {
      const w = tpl.weights[f.key] ?? 0;
      if (w !== 0) overlap++;
      // A core trait (weight 1) has to actually show, at least a quarter SD the right way:
      // a Slasher with average assists isn't a Slasher, however well the rest lines up.
      if (Math.abs(w) >= 1 && w * center[j] < 0.25) missesCore = true;
      dot += w * center[j]; nc += center[j] ** 2; nt += w * w;
    });
    if (overlap < 2 || missesCore || nc === 0 || nt === 0) return;
    pairs.push({ c, t, match: dot / Math.sqrt(nc * nt) });
  }));
  pairs.sort((a, b) => b.match - a.match);
  const out: ({ name: string; description: string; match: number } | null)[] = centers.map(() => null);
  const usedT = new Set<number>();
  for (const p of pairs) {
    if (p.match < 0.5) break;
    if (out[p.c] || usedT.has(p.t)) continue;
    out[p.c] = { name: templates[p.t].name, description: templates[p.t].description, match: p.match };
    usedT.add(p.t);
  }
  return out;
}

export function clusterPlayers(rows: ClusterInputRow[], features: ClusterFeature[], kChoice: number | 'auto', seed = 7, templates: ArchetypeTemplate[] = []): ClusterResult | null {
  if (rows.length < 6 || features.length < 2) return null;
  const raw = rows.map(r => features.map(f => {
    const v = r.values[f.key];
    return v == null || !Number.isFinite(v) ? null : v;
  }));
  const { z, means, sds } = standardize(raw);

  const maxK = Math.min(6, Math.floor(rows.length / 3));
  const kScores: KScore[] = [];
  const fits = new Map<number, ReturnType<typeof kmeans>>();
  for (let k = 2; k <= maxK; k++) {
    const fit = kmeans(z, k, seed + k);
    fits.set(k, fit);
    const noise = noiseSilhouette(z, k, seed * 31 + k);
    kScores.push({ k, silhouette: mean(silhouetteScores(z, fit.labels)), noise: noise.mean, noiseHigh: noise.high });
  }
  if (kScores.length === 0) return null;

  // Auto: the k whose silhouette beats its own noise baseline by the most; a bigger k has to
  // win by more than 0.02 to be picked, so near-ties go to fewer, simpler groups.
  const k = kChoice === 'auto'
    ? kScores.reduce((b, s) => (s.silhouette - s.noise) > (b.silhouette - b.noise) + 0.02 ? s : b).k
    : Math.max(2, Math.min(maxK, kChoice));
  const fit = fits.get(k)!;

  // Order groups biggest first so colours stay put when the data barely moves.
  const order = Array.from({ length: k }, (_, c) => c)
    .sort((a, b) => fit.labels.filter(l => l === b).length - fit.labels.filter(l => l === a).length);
  const relabel = new Map(order.map((c, i) => [c, i]));
  const labels = fit.labels.map(l => relabel.get(l)!);
  const centers = order.map(c => fit.centers[c]);

  const sil = silhouetteScores(z, labels);
  const stability = bootstrapStability(z, labels, k, seed * 17);
  const { coords, axes } = pca2(z, seed);
  const named = matchTemplates(centers, features, templates);

  const members: ClusterMember[] = rows.map((r, i) => ({
    id: r.id, name: r.name, minutes: r.minutes,
    cluster: labels[i],
    x: coords[i][0], y: coords[i][1],
    distance: Math.sqrt(dist2(z[i], centers[labels[i]])),
    silhouette: sil[i],
    z: z[i], raw: raw[i],
  }));

  const profiles: ClusterProfile[] = centers.map((center, c) => {
    const ms = members.filter(m => m.cluster === c).sort((a, b) => a.distance - b.distance);
    const meanRaw = features.map((_, j) => {
      const vals = ms.map(m => m.raw[j]).filter((v): v is number => v != null);
      return vals.length ? mean(vals) : means[j];
    });
    const traits = center.map((zv, j) => ({ feature: j, z: zv })).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    return {
      index: c, size: ms.length, meanZ: center, meanRaw, traits,
      archetype: named[c],
      suggestedName: suggestName(features, traits),
      stability: stability[c],
      members: ms,
    };
  });

  return {
    features, k, kScores,
    silhouette: mean(sil),
    profiles, members, axes,
    poolMeans: means, poolSds: sds,
  };
}

/** Plain-language read of how real the groups are. */
export function clusterVerdict(res: ClusterResult): { level: 'strong' | 'some' | 'weak'; text: string } {
  const ks = res.kScores.find(s => s.k === res.k)!;
  const gap = ks.silhouette - ks.noise;
  const stable = res.profiles.filter(p => p.stability >= 0.75).length;
  if (ks.silhouette > ks.noiseHigh && gap >= 0.05 && stable >= Math.ceil(res.k / 2)) {
    return { level: 'strong', text: `The groups are clearer than shuffled noise, and ${stable} of ${res.k} come back when the players are resampled.` };
  }
  if (ks.silhouette > ks.noiseHigh || stable >= 1) {
    return { level: 'some', text: `Some structure: ${stable} of ${res.k} groups hold up under resampling, but the split is only a little clearer than shuffled noise. Read the traits, not the borders.` };
  }
  return { level: 'weak', text: `No clearer than shuffled noise yet. With this many players the groups are a way to sort, not proof of distinct playstyles.` };
}

// ─── Feature sets ────────────────────────────────────────────────────

const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);
const pct = (v: number) => `${Math.round(v)}%`;

export const QUADBALL_CLUSTER_FEATURES: (ClusterFeature & { defaultOn: boolean })[] = [
  { key: 'g20', label: 'G/20', name: 'Goals per 20 min', high: 'Finisher', low: 'Rarely scores', format: f2, defaultOn: true },
  { key: 'a20', label: 'A/20', name: 'Assists per 20 min', high: 'Playmaker', low: 'Few assists', format: f2, defaultOn: true },
  { key: 'm20', label: 'M/20', name: 'Misses per 20 min (shot volume that didn\'t score)', high: 'Shoots a lot', low: 'Rarely misses', format: f2, defaultOn: true },
  { key: 'sc', label: 'SC%', name: 'Scoring % (goals / (goals + misses)), shrunk toward the pool for small samples', high: 'Efficient', low: 'Low-percentage', format: pct, defaultOn: true },
  { key: 'to20', label: 'TO/20', name: 'Turnovers per 20 min', high: 'Turnover-prone', low: 'Ball-secure', format: f2, defaultOn: true },
  { key: 'usg', label: 'USG%', name: 'Usage: share of team events they\'re in while on pitch', high: 'High usage', low: 'Off-ball', format: pct, defaultOn: true },
  { key: 'kpr', label: 'KPR%', name: 'Share of their minutes played at keeper', high: 'Keeper', low: 'Chaser', format: pct, defaultOn: true },
  { key: 'mpg', label: 'MIN/GP', name: 'Minutes per game played', high: 'Heavy minutes', low: 'Rotation minutes', format: f1, defaultOn: true },
  { key: 'ortg', label: 'ORTG', name: 'Team goals per 25 possessions while on pitch', high: 'Team scores with them on', low: 'Team stalls with them on', format: f1, defaultOn: false },
  { key: 'drtg', label: 'DRTG', name: 'Opponent goals per 25 possessions while on pitch (lower is better)', high: 'Leaky defense on', low: 'Stingy defense on', format: f1, defaultOn: false },
  { key: 'pm20', label: '+/- /20', name: 'Plus-minus per 20 min', high: 'Big plus-minus', low: 'Negative plus-minus', format: f1, defaultOn: false },
  { key: 'dunk', label: 'DUNK%', name: 'Share of tagged goals that were dunks (needs 3+ tagged goals)', high: 'Dunker', low: 'Shooter', format: pct, defaultOn: false },
];

export const BEATER_CLUSTER_FEATURES: (ClusterFeature & { defaultOn: boolean })[] = [
  { key: 'ctrl', label: 'CTRL%', name: 'Share of their minutes with bludger control', high: 'Holds control', low: 'Plays without control', format: pct, defaultOn: true },
  { key: 'chg', label: 'CHG/MIN', name: 'Control changes per minute while on pitch', high: 'Chaotic control', low: 'Settled control', format: f2, defaultOn: true },
  { key: 'evt', label: 'EVT/MIN', name: 'Goals for + against per minute while on pitch (pace)', high: 'High-event', low: 'Low-event', format: f2, defaultOn: true },
  { key: 'pmw', label: '+/- W/CTRL', name: 'Plus-minus per minute with control', high: 'Converts control', low: 'Wastes control', format: f2, defaultOn: true },
  { key: 'pmn', label: '+/- NO CTRL', name: 'Plus-minus per minute without control', high: 'Survives without control', low: 'Exposed without control', format: f2, defaultOn: true },
  { key: 'mpg', label: 'MIN/GP', name: 'Minutes per game played', high: 'Heavy minutes', low: 'Rotation minutes', format: f1, defaultOn: true },
  { key: 'bva', label: 'BVA', name: 'Beater value added', high: 'High value', low: 'Low value', format: f2, defaultOn: false },
];

/**
 * Scoring styles, from the shot/dunk goal tags and shot/drive/KO miss tags. Only games where
 * nearly every chance is tagged count (see the component), so a rate here means what it says.
 */
export const SCORING_CLUSTER_FEATURES: (ClusterFeature & { defaultOn: boolean })[] = [
  // Style mix: shares, so a player's volume doesn't decide their style. Shrunk toward the pool
  // (4 pseudo-chances) so a player with 6 chances doesn't read as 100% anything.
  { key: 'shotShare', label: 'SHOT MIX', name: 'Share of their chances (goals + misses) that were shots rather than drives', high: 'Shoots first', low: 'Drives first', format: pct, defaultOn: true },
  { key: 'astShare', label: 'AST MIX', name: 'Assists as a share of assists + goals', high: 'Pass-first', low: 'Finishes own chances', format: pct, defaultOn: true },
  { key: 'driveFin', label: 'SD%', name: 'Drive finishing: dunks / (dunks + drive and KO misses)', high: 'Finishes drives', low: 'Drives get stopped', format: pct, defaultOn: true },
  { key: 'shotFin', label: 'SS%', name: 'Shot finishing: shot goals / (shot goals + shot misses)', high: 'Accurate shooter', low: 'Shots miss', format: pct, defaultOn: true },
  { key: 'vol20', label: 'VOL/20', name: 'Goals + misses + assists per 20 min', high: 'High volume', low: 'Low volume', format: f2, defaultOn: true },
  // Raw rates, for volume-aware runs.
  { key: 'gs20', label: 'GS/20', name: 'Goals tagged Shot per 20 min', high: 'Shooter', low: 'Rarely shoots in', format: f2, defaultOn: false },
  { key: 'gd20', label: 'GD/20', name: 'Goals tagged Dunk per 20 min', high: 'Dunker', low: 'Rarely dunks', format: f2, defaultOn: false },
  { key: 'ms20', label: 'MS/20', name: 'Misses tagged Shot per 20 min', high: 'Takes many shots', low: 'Few missed shots', format: f2, defaultOn: false },
  { key: 'md20', label: 'MD/20', name: 'Misses tagged Drive or KO per 20 min (failed drives)', high: 'Drives get stopped often', low: 'Few failed drives', format: f2, defaultOn: false },
  { key: 'a20', label: 'A/20', name: 'Assists per 20 min', high: 'Playmaker', low: 'Few assists', format: f2, defaultOn: false },
  { key: 'to20', label: 'TO/20', name: 'Turnovers per 20 min', high: 'Turnover-prone', low: 'Ball-secure', format: f2, defaultOn: false },
  { key: 'usg', label: 'USG%', name: 'Usage: share of team events they\'re in while on pitch', high: 'High usage', low: 'Off-ball', format: pct, defaultOn: false },
  { key: 'kpr', label: 'KPR%', name: 'Share of their minutes played at keeper', high: 'Keeper', low: 'Chaser', format: pct, defaultOn: false },
];

/**
 * Andrew's named archetypes (2026-12-18), as directions over the scoring-style stats. Each
 * lists both the mix stats and the raw rates, so a name still fits whichever are ticked.
 */
export const SCORING_ARCHETYPES: ArchetypeTemplate[] = [
  { name: 'Shooter', description: 'Scores from range: most chances are shots, few drives, and they take their own chances.', weights: { shotShare: 1, astShare: -0.5, gs20: 1, ms20: 1, gd20: -0.5 } },
  { name: 'Dunker', description: 'Finishes at the hoop: most chances are drives, and they score their own.', weights: { shotShare: -1, astShare: -0.5, vol20: 0.5, gd20: 1, gs20: -0.5 } },
  { name: 'Slasher', description: 'Attacks the hoop and creates: lots of assists and dunks, few shots.', weights: { astShare: 1, shotShare: -1, driveFin: 0.5, vol20: 0.5, a20: 1, gd20: 1, ms20: -1 } },
  { name: 'Off-ball cutter', description: 'Gets the ball in close and finishes: dunks, few assists, rarely stopped on a drive.', weights: { shotShare: -1, astShare: -1, driveFin: 1, vol20: -0.5, gd20: 1, a20: -1, md20: -1, usg: -0.5 } },
  { name: 'Playmaker', description: 'Assists are a big share of their output, and they finish efficiently when they do go.', weights: { astShare: 1, driveFin: 0.5, shotFin: 0.5, a20: 1 } },
  { name: 'Distributor', description: 'Moves the ball rather than scoring: assists are most of their output.', weights: { astShare: 1, vol20: -0.5, a20: 1, gs20: -1, gd20: -1 } },
  { name: 'Volume scorer', description: 'Takes and makes a lot of everything.', weights: { vol20: 1, gs20: 1, gd20: 1, ms20: 1, md20: 1, usg: 0.5 } },
  { name: 'Struggling finisher', description: 'Chances don\'t go in, on shots or drives.', weights: { driveFin: -1, shotFin: -1 } },
];

/** Broad roles over the main box-score stats. */
export const QUADBALL_ARCHETYPES: ArchetypeTemplate[] = [
  { name: 'Ball-dominant', description: 'The offense runs through them: high usage, goals and assists.', weights: { usg: 1, g20: 1, a20: 1 } },
  { name: 'Off-ball', description: 'Low usage, rarely the one finishing a possession.', weights: { usg: -1, g20: -1, a20: -1, m20: -0.5 } },
  { name: 'Volume shooter', description: 'Takes a lot of chances at a low percentage.', weights: { m20: 1, sc: -1 } },
  { name: 'Keeper-distributor', description: 'Plays keeper and sets up others.', weights: { kpr: 1, a20: 1, g20: -0.5 } },
  { name: 'Finisher', description: 'Scores efficiently without many assists.', weights: { g20: 1, sc: 1, a20: -0.5 } },
];
