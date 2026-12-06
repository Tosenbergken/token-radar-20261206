// Comparable-sales value model for the token launch radar.
// Node 22, standard library only, erasable TypeScript (strip-types).

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  min_comps: number;
  min_tvl_comp: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  fresh_weight: number;
  age_cap_days: number;
  unknown_age_days: number;
  mult_floor: number;
  mult_cap: number;
  min_value: number;
}

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface RowModel {
  category_multiple: number;
  comps: number;
  fallback: boolean;
  growth_pct: number;
  growth_multiplier: number;
  fresh_multiplier: number;
  age_days: number | null;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: string;
  age_days: number | null;
  implied_value_usd: number;
  model: RowModel;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  comps: number;
  fallback: boolean;
  category_multiple: number;
  growth_pct: number;
  growth_multiplier: number;
  fresh_multiplier: number;
}

export interface Radar {
  as_of: string;
  source: string;
  floor_usd: number;
  model: string;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  market_multiple: number;
  comp_sizes: Record<string, number>;
  pool_medians: Record<string, number>;
  rows: RadarRow[];
  live: LiveRow[];
}

export const MODEL: ModelConstants = {
  min_comps: 3,
  min_tvl_comp: 20000000,
  growth_weight: 0.35,
  growth_floor: -50,
  growth_cap: 100,
  fresh_weight: 0.45,
  age_cap_days: 730,
  unknown_age_days: 240,
  mult_floor: 0.004,
  mult_cap: 4,
  min_value: 1,
};

export const MODEL_VERSION = 'comps-2';
export const EARLY_ROWS = 200;
export const LIVE_ROWS = 30;

// ------------------------------------------------------------------ helpers

export function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const n = v.length;
  if (n === 0) return NaN;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days between the snapshot's as_of date and the protocol's listed_at date, 0-clamped; null when listed_at is missing. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const from = Date.parse(listedAt);
  const to = Date.parse(asOf);
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  return Math.max(0, Math.floor((to - from) / DAY_MS));
}

const VERSION_MARKER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category === 'CEX') return false;
  if (p.name && VERSION_MARKER.test(p.name)) return false;
  return true;
}

// -------------------------------------------------------- category families

// Family tags, most specific matching priority first (order matters: the first
// family with enough comps in the pools is the one used).
const FAMILY_RULES: Array<[string, RegExp]> = [
  ['__managed', /curator|allocator|yield|vault/i],
  ['__credit', /lend|cdp|collateral|credit/i],
  ['__trading', /dex|swap|liquidity/i],
  ['__rwa', /rwa|tokenization|treasury/i],
  ['__bridge', /bridge|wrapped/i],
  ['__staking', /staking|restak/i],
];

/** The protocol's own category followed by its family tags, in priority order. */
export function categoryFamilies(category: string | null): string[] {
  const out: string[] = [];
  if (category !== null && category !== undefined && category !== '') out.push(category);
  if (category) {
    for (const [tag, re] of FAMILY_RULES) {
      if (re.test(category)) out.push(tag);
    }
  }
  return out;
}

export const MARKET_POOL = '__market';

export interface CompPools {
  pools: Map<string, number[]>;
}

/** Pools of mcap/tvl multiples: one per category, one per family tag, one market-wide. */
export function compPools(snapshot: Snapshot, model: ModelConstants): CompPools {
  const pools = new Map<string, number[]>();
  const push = (key: string, mult: number): void => {
    let arr = pools.get(key);
    if (!arr) {
      arr = [];
      pools.set(key, arr);
    }
    arr.push(mult);
  };
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null) continue;
    if (p.category === null || p.category === 'CEX') continue;
    if (p.tvl_usd < model.min_tvl_comp) continue;
    const mult = p.mcap_usd / p.tvl_usd;
    for (const fam of categoryFamilies(p.category)) push(fam, mult);
    push(MARKET_POOL, mult);
  }
  return { pools };
}

// -------------------------------------------------------------- implied value

export interface Implied extends RowModel {
  value: number;
}

/**
 * The comparable-sales implied value of a pre-token protocol: its TVL times the
 * median mcap/TVL multiple of the tightest comparable pool it belongs to,
 * adjusted for 7d growth and for how long it has existed without a token.
 */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  pools: CompPools,
  model: ModelConstants,
): Implied {
  const age = ageDays(asOf, p.listed_at);
  let mult = 0;
  let comps = 0;
  let fallback = true;
  let chosen = MARKET_POOL;
  for (const fam of categoryFamilies(p.category)) {
    const arr = pools.pools.get(fam);
    if (arr && arr.length >= model.min_comps) {
      chosen = fam;
      comps = arr.length;
      mult = median(arr);
      fallback = false;
      break;
    }
  }
  if (fallback) {
    const arr = pools.pools.get(MARKET_POOL) ?? [];
    comps = arr.length;
    mult = median(arr);
  }
  const categoryMultiple = round4(clamp(Number.isFinite(mult) ? mult : model.mult_floor, model.mult_floor, model.mult_cap));
  const growthPct = clamp(p.change_7d ?? 0, model.growth_floor, model.growth_cap);
  const growthMult = round4(1 + (growthPct / 100) * model.growth_weight);
  const freshMult = round4(1 + (Math.min(age ?? model.unknown_age_days, model.age_cap_days) / model.age_cap_days) * model.fresh_weight);
  const value = Math.max(model.min_value, Math.round(p.tvl_usd * categoryMultiple * growthMult * freshMult));
  return {
    value,
    category_multiple: categoryMultiple,
    comps,
    fallback,
    growth_pct: growthPct,
    growth_multiplier: growthMult,
    fresh_multiplier: freshMult,
    age_days: age,
  };
}

// ---------------------------------------------------------------- farm plan

interface Action {
  verb: string;
  time: string;
}

function categoryAction(category: string | null): Action {
  const c = (category ?? '').toLowerCase();
  if (/lend|cdp|collateral|credit/.test(c)) return { verb: 'Supply USDC into the lending market', time: '20 min' };
  if (/dex|swap|liquidity|perpetual|derivatives|basis/.test(c)) return { verb: 'Provide liquidity in a balanced pair', time: '30 min' };
  if (/yield|vault|curator|allocator/.test(c)) return { verb: 'Deposit into a vault through the allocator', time: '25 min' };
  if (/bridge|wrapped/.test(c)) return { verb: 'Bridge a small amount between the listed chains', time: '25 min' };
  if (/staking|restak/.test(c)) return { verb: 'Stake the native asset through the pool', time: '20 min' };
  if (/perpetual|margin/.test(c)) return { verb: 'Open a small hedged margin position', time: '30 min' };
  if (/prediction/.test(c)) return { verb: 'Take a small position on one market', time: '15 min' };
  if (/curator|allocator/.test(c)) return { verb: 'Deposit through the curator vault', time: '25 min' };
  if (/stable/.test(c)) return { verb: 'Mint the stablecoin against collateral', time: '30 min' };
  if (/rwa|tokenization|treasury/.test(c)) return { verb: 'Mint a small tokenized position', time: '30 min' };
  if (/insurance/.test(c)) return { verb: 'Buy a small cover position', time: '15 min' };
  return { verb: 'Deposit USDC into the main product', time: '20 min' };
}

function cadenceFor(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (/curator|allocator|vault/.test(c)) return 'deposit or rebalance every few days';
  if (/rwa|tokenization|treasury/.test(c)) return 'mint, hold and redeem weekly';
  if (/lend|cdp|collateral|credit/.test(c)) return 'deposit weekly and borrow-repay fortnightly';
  if (/dex|swap|liquidity/.test(c)) return 'swap twice a week and add or remove liquidity';
  return 'deposit, swap or vote weekly';
}

function capitalFor(tvl: number): number {
  if (tvl >= 5e9) return 250;
  if (tvl >= 1e9) return 150;
  if (tvl >= 1e8) return 100;
  return 50;
}

function holdDays(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const cap = capitalFor(p.tvl_usd);
  const action = categoryAction(p.category);
  const hold = holdDays(age);
  const steps: Array<[string, string, string]> = [
    [
      `Set up a fresh wallet used only for ${p.name}, funded from a clean source`,
      'gas only',
      '15 min',
    ],
    [
      `${action.verb} on ${p.name} as the opening position`,
      `$${cap} in USDC`,
      action.time,
    ],
    [
      `Check whether ${p.name} runs a points program on its own documentation site before adding more`,
      '0',
      '30 min',
    ],
    [
      `Keep the cadence going: ${cadenceFor(p.category)} on ${p.name}`,
      `$${Math.round(cap / 4)} top-ups`,
      '1 h weekly',
    ],
    [
      `Hold the position through the full vesting window, about ${hold} days from today`,
      '0 new capital',
      `${hold} days`,
    ],
    [
      `Claim rewards only from ${p.name}'s own page and keep a farm log of dates, sizes and tx hashes`,
      'gas only',
      '10 min',
    ],
  ];
  return steps.map(([text, cost, time]) => ({ text, cost, time }));
}

export function stepText(steps: FarmStep[]): string {
  const joined = steps
    .map((s) => `${s.text} Cost: ${s.cost}. Time: ${s.time}.`)
    .join(' ')
    .slice(0, 600);
  return joined.length > 20 ? joined : joined.padEnd(21, ' ');
}

// ------------------------------------------------------------------- board

export interface Board {
  rows: BoardRow[];
}

export function buildBoard(snapshot: Snapshot): Board {
  const model = MODEL;
  const pools = compPools(snapshot, model);
  const watchlist = new Set(snapshot.watchlist);
  const early = snapshot.protocols
    .filter((p) => isRankable(p) && !watchlist.has(p.slug) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, EARLY_ROWS);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) {
    if (watchlist.has(p.slug)) chosen.set(p.slug, p);
  }
  for (const p of early) {
    if (!chosen.has(p.slug)) chosen.set(p.slug, p);
  }
  const rows: BoardRow[] = [];
  for (const p of chosen.values()) {
    const imp = impliedValue(p, snapshot.as_of, pools, model);
    const steps = farmSteps(p, imp.age_days);
    rows.push({
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: isPreToken(p) ? 'pre-token' : 'token',
      age_days: imp.age_days,
      implied_value_usd: imp.value,
      model: {
        category_multiple: imp.category_multiple,
        comps: imp.comps,
        fallback: imp.fallback,
        growth_pct: imp.growth_pct,
        growth_multiplier: imp.growth_multiplier,
        fresh_multiplier: imp.fresh_multiplier,
        age_days: imp.age_days,
      },
      farm_steps: steps.map((s) => `${s.text} Cost: ${s.cost}. Time: ${s.time}.`).map((t) => (t.length > 600 ? t.slice(0, 600) : t.length > 20 ? t : t.padEnd(21, ' '))),
    });
  }
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return { rows };
}

// -------------------------------------------------------------------- live

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      multiple: round4((p.mcap_usd as number) / p.tvl_usd),
    }));
}

// ------------------------------------------------------------------- radar

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    comps: row.model.comps,
    fallback: row.model.fallback,
    category_multiple: row.model.category_multiple,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    fresh_multiplier: row.model.fresh_multiplier,
  };
}

export function buildRadar(snapshot: Snapshot): { board: Board; radar: Radar } {
  const model = MODEL;
  const compPoolsResult = compPools(snapshot, model);
  const board = buildBoard(snapshot);
  const compSizes: Record<string, number> = {};
  const poolMedians: Record<string, number> = {};
  for (const [key, arr] of compPoolsResult.pools) {
    compSizes[key] = arr.length;
    poolMedians[key] = round4(median(arr));
  }
  const market = poolMedians[MARKET_POOL] ?? 0;
  const live = liveRows(snapshot);
  const radar: Radar = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: 'comparable-sales',
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.rows.length,
    early_size: Math.min(EARLY_ROWS, board.rows.length - snapshot.watchlist.length),
    live_size: live.length,
    market_multiple: market,
    comp_sizes: compSizes,
    pool_medians: poolMedians,
    rows: board.rows.map(radarRow),
    live,
  };
  return { board, radar };
}

// ------------------------------------------------------------------ parsing

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new SnapshotError(`snapshot is not valid JSON: ${(err as Error).message}`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot must be a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string') throw new SnapshotError('snapshot.as_of must be a string');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.source must be a string');
  if (typeof o.floor_usd !== 'number' || !Number.isFinite(o.floor_usd)) throw new SnapshotError('snapshot.floor_usd must be a number');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.protocols must be an array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.watchlist must be an array of strings');
  }
  const protocols: SnapshotProtocol[] = o.protocols.map((p, i) => {
    if (typeof p !== 'object' || p === null) throw new SnapshotError(`protocols[${i}] must be an object`);
    const q = p as Record<string, unknown>;
    const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    if (typeof q.slug !== 'string') throw new SnapshotError(`protocols[${i}].slug must be a string`);
    if (typeof q.name !== 'string') throw new SnapshotError(`protocols[${i}].name must be a string`);
    if (typeof q.tvl_usd !== 'number' || !Number.isFinite(q.tvl_usd)) throw new SnapshotError(`protocols[${i}].tvl_usd must be a number`);
    const chains = Array.isArray(q.chains) ? q.chains.filter((c): c is string => typeof c === 'string') : [];
    return {
      slug: q.slug,
      name: q.name,
      category: str(q.category),
      chains,
      tvl_usd: q.tvl_usd,
      change_7d: num(q.change_7d),
      mcap_usd: num(q.mcap_usd),
      listed_at: str(q.listed_at),
      gecko_id: str(q.gecko_id),
      symbol: str(q.symbol),
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

// ------------------------------------------------------------ board checks

export function boardIssue(board: Board, snapshot: Snapshot): string | null {
  const rows = board.rows;
  if (rows.length === 0) return 'board has no rows';
  const slugs = new Set(rows.map((r) => r.slug));
  for (const w of snapshot.watchlist) {
    if (!slugs.has(w)) return `watchlist slug missing from board: ${w}`;
  }
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.rank !== i + 1) return `row ${i} has rank ${rows[i]!.rank}, expected ${i + 1}`;
  }
  for (let i = 1; i < rows.length; i++) {
    if (rows[i - 1]!.implied_value_usd < rows[i]!.implied_value_usd) {
      return `implied_value_usd increases between ranks ${i} and ${i + 1}`;
    }
  }
  if (rows[0]!.implied_value_usd === rows[rows.length - 1]!.implied_value_usd) {
    return 'all implied values are equal';
  }
  for (const r of rows) {
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `row ${r.slug} has ${r.farm_steps.length} farm steps, expected 3..12`;
    }
    for (const s of r.farm_steps) {
      if (typeof s !== 'string' || s.length < 20 || s.length > 600) {
        return `row ${r.slug} has a farm step of length ${typeof s === 'string' ? s.length : 'non-string'}, expected 20..600`;
      }
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      return `row ${r.slug} implied_value_usd is not a positive safe integer`;
    }
  }
  return null;
}

// ------------------------------------------------------------------ data.js

export function dataScript(radar: Radar): string {
  return `window.RADAR=${JSON.stringify(radar)};`;
}
