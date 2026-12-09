// An outdoor battle map of high plateaus split by chasms: flat sandstone tops a few hundred feet up, sheer walls,
// a rubble floor far below, and rope bridges across the narrows. The plateaus are Voronoi cells pulled apart, so
// every chasm is a lane between two of them, and the bridges are the shortest crossings, enough to join every
// plateau and one more, plus a broken one. Five to seven numbered spots, on the tops, on the bridges and on the
// floor, each with a line and a hook. In a virtual tabletop the boulders block sight and the campfire gives light;
// the chasms do not block sight, so they have no walls.

import { add, area, chaikin, contains, dist, inset, lerp, pt, sub, type Pt } from './geom';
import { DARK, LIGHT, el, f, g, type Node } from './render';
import { fork, int, makeNoise, makeRng, pick, range, shuffle, type Rng } from './rng';
import { voronoi } from './voronoi';
import { CHASM, GRASS, H, OUT_DARK, ROAD, ROCK, SQ, W, blob, dots, finishOutdoor, type Feature, type Outdoor, type OutdoorOptions, type OutdoorRenderOptions, type Spot, type SpotKind, type SpotText } from './outdoor';

export interface Bridge {
	/** its ends, resting half a square onto each plateau */
	a: Pt;
	b: Pt;
	/** the plateaus it joins, as indexes into `plateaus` */
	from: number;
	to: number;
	broken: boolean;
}

export interface ChasmData {
	/** each plateau's rim, a closed ring of points in squares */
	plateaus: Pt[][];
	bridges: Bridge[];
}

const FIRST = ['Riven', 'Windcut', 'Red', 'Split', 'Ochre', 'Thirsting', 'Hollow', 'Long', 'Cracked', 'Stair'];
const SECOND = ['Tablelands', 'Mesas', 'Steps', 'Heights', 'Shelves', 'Rifts'];

const TEXT: Partial<Record<SpotKind, SpotText>> = {
	camp: {
		names: ['The windbreak camp', 'The cold camp', "The scouts' fire"],
		label: 'Camp',
		lines: [
			'A fire in a scrape behind a lip of rock, out of the wind, with three packs set against the stone.',
			'A ring of flat stones and a low fire of dried scrub, the ash still warm. Someone has scratched a tally into the rock beside it.',
			'A camp on the highest ground, a tarp pegged against the wind and a water skin hung from a spear.',
		],
		hooks: [
			'The packs have not been opened in days, and the tally on the rock stops eleven marks ago.',
			'Whoever keeps this fire can see every bridge from here, and has a horn to blow when someone crosses.',
			'The water skin is full, and there is no water up here. Someone has found a way down and back.',
		],
	},
	span: {
		names: ['The rope bridge', 'The plank span', 'The long bridge'],
		label: 'Bridge',
		lines: [
			'Planks lashed between two ropes, pegged into the rock at each end. It sways with every step, and more in the wind.',
			'A narrow bridge of boards, one person wide, the ropes grey and furred with age.',
			'A newer bridge, the planks still pale and the knots tight. Someone keeps this crossing in repair.',
		],
		hooks: [
			'Halfway across, the wind picks up. Anyone fighting on the bridge must keep their footing or go over.',
			'Someone has cut a guide rope nearly through on the far side, and waits for the party to be halfway over.',
			'Heavy tracks lead to it from both sides. Something big crosses here at dusk, and the planks are cracked where it steps.',
		],
	},
	broken: {
		names: ['The broken bridge', 'The cut span', 'The fallen bridge'],
		label: 'Broken bridge',
		lines: [
			'Two stubs of bridge hang from opposite cliffs, the planks between them long gone to the floor below.',
			'A bridge cut at one end, its ropes trailing down the far wall like vines.',
			'What is left of a span: the anchor stakes, a few boards, and a gap too wide to jump.',
		],
		hooks: [
			'The ropes were cut, not frayed. Whoever did it wanted this side cut off, or wanted something kept on it.',
			'Climbing down the hanging ropes is the fastest way to the floor, if the old knots hold.',
			'Among the boards on the floor below lies a pack, still strapped shut.',
		],
	},
	cairn: {
		names: ['The cairn', 'The stone pile', 'The waymarker'],
		label: 'Cairn',
		lines: [
			'A pile of stones as tall as a child, each one carried up from somewhere else. The top stone is painted red.',
			'A cairn marking the way across, with a hollow left in its side for something to be put in.',
			'Stones stacked with care on the bare rock, and a strip of cloth tied round the top one.',
		],
		hooks: [
			'Inside the hollow is a message for someone who has not come yet, and it names the party.',
			'Every cairn on these heights points the way to the next. This one has been turned to point the wrong way.',
			'Under the bottom stone is a grave, and the dead here were buried with their coin.',
		],
	},
	boulders: {
		names: ['The wind stones', 'The tumbled rocks', 'The standing boulders'],
		label: 'Boulders',
		lines: [
			'Boulders shaped by the wind into fat mushrooms, narrow at the foot and wide on top.',
			'A cluster of rocks on the open top, the only cover for fifty feet in any direction.',
			'Great stones split off the plateau, leaning on one another, with gaps a person can crawl through.',
		],
		hooks: [
			'Archers have used these before: there are arrow scratches on the stone and a quiver wedged in a crack.',
			'Something has made a den in the gap under the largest stone, and it has dragged bones in.',
			'Carved on the sheltered side is a map of the plateaus, with one bridge drawn that is not there now.',
		],
	},
	descent: {
		names: ['The climbing rope', 'The way down', 'The stake and rope'],
		label: 'Way down',
		lines: [
			'An iron stake hammered into the rock at the edge, a knotted rope tied to it and hanging down the cliff.',
			'Handholds cut into the cliff below a worn notch in the rim, and a rope beside them for the nervous.',
			'A rope over the edge, rubbed pale where it runs across the rim, reaching all the way to the floor.',
		],
		hooks: [
			'The rope is new and the stake is old. Someone came up this way not long ago.',
			'Halfway down there is a ledge with a cave behind it, out of sight from above.',
			'Pulling the rope up would trap whoever is on the floor below. Someone up here is thinking about it.',
		],
	},
	pool: {
		names: ['The rain pool', 'The standing water', 'The floor pool'],
		label: 'Pool',
		lines: [
			'Rainwater pooled on the chasm floor, clear and cold, the only water for miles.',
			'A dark pool in the shade of the cliffs, green at the edges with moss that grows nowhere else here.',
			'Water caught in a hollow of the floor, its edge ringed with the tracks of everything that drinks.',
		],
		hooks: [
			'Things come here to drink at dusk. Not all of them are animals.',
			'Something glints at the bottom of the pool, deeper than the pool looks.',
			'When the rains come, this floor floods. The marks on the walls show how high.',
		],
	},
	bones: {
		names: ['The great bones', 'The rib cage', 'The old kill'],
		label: 'Bones',
		lines: [
			'The ribs of something huge rise from the chasm floor like the frame of a boat, bleached white.',
			'A spine as long as a wagon lies along the floor, the skull missing.',
			'Bones heaped against the wall of the chasm, big and small, all picked clean.',
		],
		hooks: [
			'The marks on these bones were made by teeth. Something bigger ate the thing that was this big.',
			'Inside the ribs someone has made a hide, with a bedroll and a crossbow.',
			'One bone has been carved into a horn, and it has been blown recently.',
		],
	},
};

/** How many map squares a plateau needs to have spots and bridges. Smaller ones are spires. */
const PLAYABLE = 20;

const idx = (x: number, y: number) => y * W + x;
const mid = (x: number, y: number) => pt(x + 0.5, y + 0.5);

/** A straight-sided ring made ragged, so the rim looks broken off rather than cut. */
function ragged(p: Pt[], noise: (x: number, y: number) => number, k: number, r: Rng): Pt[] {
	let c = pt(0, 0);
	for (const q of p) c = add(c, q);
	c = pt(c.x / p.length, c.y / p.length);
	const out: Pt[] = [];
	for (let i = 0; i < p.length; i++) {
		const a = p[i] as Pt, b = p[(i + 1) % p.length] as Pt;
		const n = Math.max(2, Math.ceil(dist(a, b) / 0.5));
		for (let s = 0; s < n; s++) {
			const q = lerp(a, b, s / n);
			const d = sub(q, c), l = Math.hypot(d.x, d.y) || 1;
			const amt = (noise(q.x * 0.33 + k * 7.1, q.y * 0.33 + k * 3.3) - 0.5) * 1.2 + range(r, -0.1, 0.1);
			out.push(pt(q.x + (d.x / l) * amt, q.y + (d.y / l) * amt));
		}
	}
	return chaikin(out, 2, true);
}

export function generateChasm(opts: OutdoorOptions): Outdoor {
	const r = makeRng(`${opts.seed}:outdoor:chasm`);
	const name = opts.name ?? `The ${pick(fork(r, 'name'), FIRST)} ${pick(fork(r, 'name2'), SECOND)}`;

	// sites on a jittered grid over the map and a margin round it, so plateaus run off every edge
	const PAD = 3, BW = W + PAD * 2, BH = H + PAD * 2;
	const sr = fork(r, 'sites');
	const cols = int(sr, 3, 4), rows = cols === 4 ? 2 : int(sr, 2, 3);
	const sites: Pt[] = [];
	for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) sites.push(pt(((x + range(sr, 0.2, 0.8)) * BW) / cols, ((y + range(sr, 0.2, 0.8)) * BH) / rows));
	const G = voronoi(sites, BW, BH);

	// half the width of the chasm between each pair, the same from both sides
	const wr = fork(r, 'widths');
	const half = new Map<string, number>();
	const hw = (i: number, j: number) => {
		const k = i < j ? `${i},${j}` : `${j},${i}`;
		if (!half.has(k)) half.set(k, range(wr, 1, 2.1));
		return half.get(k) as number;
	};
	const rr = fork(r, 'rims');
	const noise = makeNoise(rr);
	const rims: (Pt[] | null)[] = G.cells.map((c) => {
		const p = inset(c.poly, c.nbrs.map((j) => (j < 0 ? 0 : hw(c.i, j))));
		if (p.length < 3 || Math.abs(area(p)) < 6) return null;
		return ragged(p.map((q) => pt(q.x - PAD, q.y - PAD)), noise, c.i, rr);
	});

	// the squares: plateau tops are open ground, the rest is chasm
	const cells = new Uint8Array(W * H).fill(CHASM);
	const owner = new Int16Array(W * H).fill(-1);
	const boxes = rims.map((p) => (p ? { x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) } : null));
	const plateauAt = (q: Pt) => rims.findIndex((p, k) => {
		const b = boxes[k];
		return !!p && !!b && q.x >= b.x0 && q.x <= b.x1 && q.y >= b.y0 && q.y <= b.y1 && contains(p, q);
	});
	const size = new Array<number>(rims.length).fill(0);
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const k = plateauAt(mid(x, y));
			if (k < 0) continue;
			cells[idx(x, y)] = GRASS;
			owner[idx(x, y)] = k;
			size[k] = (size[k] as number) + 1;
		}
	const playable = (k: number) => (size[k] as number) >= PLAYABLE;

	// bridges: for each pair of neighbouring plateaus, the shortest straight crossing inside the map that passes
	// over nothing but chasm
	const inMap = (q: Pt) => q.x >= 1 && q.x <= W - 1 && q.y >= 2.5 && q.y <= H - 1;
	const cands: Bridge[] = [];
	const seen = new Set<string>();
	for (const c of G.cells)
		for (const j of c.nbrs) {
			const i = c.i;
			if (j < 0 || !playable(i) || !playable(j) || seen.has(`${Math.min(i, j)},${Math.max(i, j)}`)) continue;
			seen.add(`${Math.min(i, j)},${Math.max(i, j)}`);
			const A = rims[i] as Pt[], B = rims[j] as Pt[];
			let best: Bridge | null = null, bl = Infinity;
			for (const a of A) {
				if (!inMap(a)) continue;
				for (const b of B) {
					const l = dist(a, b);
					if (l >= bl || l < 1.6 || !inMap(b)) continue;
					let clear = true;
					for (let s = 1; s < 8 && clear; s++) {
						const k = plateauAt(lerp(a, b, s / 8));
						if (k >= 0) clear = false;
					}
					if (clear) [best, bl] = [{ a, b, from: i, to: j, broken: false }, l];
				}
			}
			if (best) cands.push(best);
		}
	cands.sort((p, q) => dist(p.a, p.b) - dist(q.a, q.b));
	// enough bridges to join every plateau, short ones first, then one more, then a broken one
	const root = rims.map((_, k) => k);
	const find = (k: number): number => (root[k] === k ? k : (root[k] = find(root[k] as number)));
	const bridges: Bridge[] = [];
	const spare: Bridge[] = [];
	// join every plateau, passing over a crossing that crowds one already built until nothing else will do
	const midOf = (b: Bridge) => lerp(b.a, b.b, 0.5);
	const crowded = (b: Bridge, gap: number) => bridges.some((o) => dist(midOf(o), midOf(b)) < gap);
	const short = cands.filter((b) => dist(b.a, b.b) <= 7.5);
	for (const gap of [4.5, 0])
		for (const b of short) {
			const x = find(b.from), y = find(b.to);
			if (x !== y && !crowded(b, gap)) {
				root[x] = y;
				bridges.push(b);
			}
		}
	for (const b of short) if (!bridges.includes(b)) spare.push(b);
	const br = fork(r, 'bridges');
	const usable = shuffle(br, spare);
	const extra = () => {
		const i = usable.findIndex((b) => !crowded(b, 6));
		return i < 0 ? null : (usable.splice(i, 1)[0] as Bridge);
	};
	const one = extra();
	if (one) bridges.push(one);
	const two = extra();
	if (two) bridges.push({ ...two, broken: true });
	// each end rests half a square on the rock
	for (const b of bridges) {
		const d = sub(b.b, b.a), l = Math.hypot(d.x, d.y);
		b.a = pt(b.a.x - (d.x / l) * 0.5, b.a.y - (d.y / l) * 0.5);
		b.b = pt(b.b.x + (d.x / l) * 0.5, b.b.y + (d.y / l) * 0.5);
	}
	const segDist = (q: Pt, a: Pt, b: Pt) => {
		const d = sub(b, a), l2 = d.x * d.x + d.y * d.y;
		const t = Math.max(0, Math.min(1, ((q.x - a.x) * d.x + (q.y - a.y) * d.y) / l2));
		return dist(q, pt(a.x + d.x * t, a.y + d.y * t));
	};
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++)
			if (cells[idx(x, y)] === CHASM && bridges.some((b) => !b.broken && segDist(mid(x, y), b.a, b.b) < 0.55)) cells[idx(x, y)] = ROAD;

	// how far each top square is from the rim, and each floor square from the foot of the wall
	const tops: number[] = [], floor: number[] = [];
	for (let i = 0; i < W * H; i++) (cells[i] === GRASS ? tops : floor).push(i);
	const toEdge = new Float32Array(W * H);
	for (const i of tops) {
		let m = Infinity;
		for (const j of floor) m = Math.min(m, Math.hypot((i % W) - (j % W), Math.floor(i / W) - Math.floor(j / W)));
		toEdge[i] = m;
	}
	for (const j of floor) {
		let m = Infinity;
		for (const i of tops) m = Math.min(m, Math.hypot((i % W) - (j % W), Math.floor(i / W) - Math.floor(j / W)));
		toEdge[j] = m;
	}

	// the spots: the camp on the biggest plateau and a bridge always, then three to five more, spread out
	const sp = fork(r, 'spots');
	const placed: Pt[] = [];
	const spotAt = new Map<SpotKind, Pt>();
	const ok = (q: Pt) => q.x >= 2 && q.x <= W - 2 && q.y >= 2.5 && q.y <= H - 1.5;
	const spread = (q: Pt) => Math.min(9, ...placed.map((p) => dist(p, q)), 9);
	const choose = (list: Pt[], pref: (q: Pt) => number = () => 0) => {
		let best: Pt | null = null, bs = -Infinity;
		for (const q of list) {
			if (!ok(q)) continue;
			const s = spread(q) + pref(q) + sp() * 0.6;
			if (s > bs) [best, bs] = [q, s];
		}
		return best;
	};
	const squares = (test: (i: number) => boolean) => {
		const out: Pt[] = [];
		// never under the title or against the bottom edge
		for (let i = 3 * W; i < (H - 2) * W; i++) if (test(i)) out.push(mid(i % W, Math.floor(i / W)));
		return out;
	};
	const at = (q: Pt) => idx(Math.floor(q.x), Math.floor(q.y));
	let biggest = 0;
	for (let k = 0; k < rims.length; k++) if ((size[k] as number) > (size[biggest] as number)) biggest = k;
	const campAt = choose(squares((i) => owner[i] === biggest && Math.floor(i / W) >= 3 && Math.floor(i / W) <= H - 4), (q) => Math.min(3, toEdge[at(q)] as number) * 3) as Pt;
	placed.push(campAt);
	spotAt.set('camp', campAt);
	const whole = bridges.filter((b) => !b.broken);
	const spanAt = choose(whole.map((b) => lerp(b.a, b.b, 0.5)).filter((q) => q.y >= 3 && q.y <= H - 2));
	if (spanAt) {
		placed.push(spanAt);
		spotAt.set('span', spanAt);
	}
	const brokenBridge = bridges.find((b) => b.broken);
	const brokenAt = brokenBridge && lerp(brokenBridge.a, brokenBridge.b, 0.5).y >= 3 && ok(lerp(brokenBridge.a, brokenBridge.b, 0.5)) ? lerp(brokenBridge.a, brokenBridge.b, 0.5) : null;
	const more = shuffle(sp, ['cairn', 'boulders', 'descent', 'pool', 'bones', ...(brokenAt ? ['broken'] : [])] as SpotKind[]);
	const total = int(sp, 5, 7);
	const onTop = (min: number, max = 99) => squares((i) => cells[i] === GRASS && playable(owner[i] as number) && (toEdge[i] as number) >= min && (toEdge[i] as number) <= max);
	const onFloor = (min: number) => squares((i) => cells[i] === CHASM && (toEdge[i] as number) >= min);
	for (const k of more) {
		if (spotAt.size >= total) break;
		const q =
			k === 'broken' ? brokenAt
			: k === 'cairn' ? choose(onTop(1.5))
			: k === 'boulders' ? choose(onTop(2.2))
			: k === 'descent' ? choose(onTop(1, 1.5))
			: k === 'pool' ? choose(onFloor(1), (p) => (toEdge[at(p)] as number) * 2)
			: choose(onFloor(1), (p) => (toEdge[at(p)] as number) * 2);
		if (!q) continue;
		placed.push(q);
		spotAt.set(k, q);
	}

	// things on the ground
	const fr = fork(r, 'features');
	const features: Feature[] = [];
	features.push({ kind: 'campfire', at: campAt, hl: 0.5, hw: 0.5, angle: 0 });
	features.push({ kind: 'log', at: add(campAt, pt(range(fr, -0.8, 0.8), 1.4)), hl: 1.1, hw: 0.26, angle: range(fr, -0.4, 0.4) });
	const bouldersAt = spotAt.get('boulders');
	if (bouldersAt) {
		const n = int(fr, 3, 5);
		for (let k = 0; k < n; k++) {
			const a = (k / n) * Math.PI * 2 + range(fr, -0.4, 0.4), d = k ? range(fr, 1.1, 1.8) : 0;
			const p = add(bouldersAt, pt(Math.cos(a) * d, Math.sin(a) * d));
			if (cells[at(p)] !== GRASS && cells[at(p)] !== ROCK) continue;
			const big = k ? range(fr, 0.45, 0.75) : range(fr, 0.8, 1.05);
			features.push({ kind: 'boulder', at: p, hl: big, hw: big * range(fr, 0.75, 0.95), angle: fr() * Math.PI });
			cells[at(p)] = ROCK;
		}
	}
	const cairnAt = spotAt.get('cairn');
	if (cairnAt) features.push({ kind: 'cairn', at: cairnAt, hl: 0.45, hw: 0.45, angle: fr() * Math.PI });
	const downAt = spotAt.get('descent');
	if (downAt) {
		// the rope goes over toward the nearest floor square
		let near = downAt, nd = Infinity;
		for (const j of floor) {
			const q = mid(j % W, Math.floor(j / W)), d = dist(q, downAt);
			if (d < nd && cells[j] === CHASM) [near, nd] = [q, d];
		}
		features.push({ kind: 'stake', at: downAt, hl: 0.2, hw: 0.2, angle: Math.atan2(near.y - downAt.y, near.x - downAt.x) });
	}
	// a floor shape keeps clear of every plateau: try angles, and shrink it until its ends and sides are all on the floor
	const fits = (c: Pt, hl: number, hw: number, a: number) => {
		const u = pt(Math.cos(a), Math.sin(a)), v = pt(-u.y, u.x);
		for (const [s, t] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7], [0.5, 0], [-0.5, 0]] as const)
			if (plateauAt(pt(c.x + u.x * hl * s + v.x * hw * t, c.y + u.y * hl * s + v.y * hw * t)) >= 0) return false;
		return true;
	};
	const settle = (c: Pt, hl: number, hw: number) => {
		const a0 = fr() * Math.PI;
		for (let sc = 1; sc > 0.35; sc -= 0.1)
			for (let k = 0; k < 16; k++) {
				const a = a0 + (k * Math.PI) / 16;
				if (fits(c, hl * sc * 1.15, hw * sc * 1.3, a)) return { hl: hl * sc, hw: hw * sc, angle: a };
			}
		return { hl: hl * 0.35, hw: hw * 0.35, angle: a0 };
	};
	const poolAt = spotAt.get('pool');
	if (poolAt) features.push({ kind: 'pool', at: poolAt, ...settle(poolAt, 1.5, 0.95) });
	const bonesAt = spotAt.get('bones');
	if (bonesAt) features.push({ kind: 'bones', at: bonesAt, ...settle(bonesAt, 1.5, 0.7) });

	const tx = fork(r, 'text');
	const spots: Spot[] = [...spotAt]
		.sort((a, b) => a[1].x - b[1].x)
		.map(([k, q], i) => {
			const t = TEXT[k] as SpotText;
			return { n: i + 1, kind: k, name: pick(tx, t.names), label: t.label, line: pick(tx, t.lines), hook: pick(tx, t.hooks), at: q };
		});

	return {
		opts, name, w: W, h: H, cells, road: [], roadW: 0, trail: null, trees: [], brush: [], features, spots,
		river: null, riverW: 0, crossing: null, crossAt: null, reeds: [],
		chasm: { plateaus: rims.filter((p): p is Pt[] => !!p), bridges: bridges.map((b) => ({ ...b, from: rims.slice(0, b.from).filter(Boolean).length, to: rims.slice(0, b.to).filter(Boolean).length })) },
	};
}

// ---- drawing ----

interface ChasmPalette {
	floor: string;
	floor2: string;
	deep: string;
	rubble: string;
	rubbleDark: string;
	shadow: string;
	cliff: string;
	cliffDark: string;
	top: string;
	top2: string;
	rim: string;
	crack: string;
	scrub: string;
	scrubDark: string;
	rope: string;
	plank: string;
	plankDark: string;
	rock: string;
	rockLight: string;
	rockInk: string;
	fire: string;
	fireCore: string;
	water: string;
	waterLight: string;
	bone: string;
	boneInk: string;
	grid: string;
	ink: string;
	label: string;
	badge: string;
	badgeInk: string;
}

const CH_LIGHT: ChasmPalette = {
	floor: '#5a4636',
	floor2: '#4d3b2e',
	deep: '#24180f',
	rubble: '#7d6650',
	rubbleDark: '#3a2c21',
	shadow: 'rgba(30,15,5,0.45)',
	cliff: '#9a5f3c',
	cliffDark: '#6a3d24',
	top: '#d2a26e',
	top2: '#c08d5a',
	rim: '#efcf9c',
	crack: '#8d6440',
	scrub: '#8a8c4c',
	scrubDark: '#565c2e',
	rope: '#d8bd84',
	plank: '#9a7046',
	plankDark: '#4e3720',
	rock: '#b28a66',
	rockLight: '#dcb98e',
	rockInk: '#3e2a1c',
	fire: '#e07a2c',
	fireCore: '#ffd36a',
	water: '#5e8d98',
	waterLight: '#cfe4e3',
	bone: '#efe5cc',
	boneInk: '#6d5d45',
	grid: 'rgba(40,20,10,0.2)',
	ink: LIGHT.ink,
	label: LIGHT.label,
	badge: LIGHT.badge,
	badgeInk: LIGHT.badgeInk,
};

const CH_DARK: ChasmPalette = {
	...CH_LIGHT,
	floor: '#2a1f18',
	floor2: '#231a14',
	deep: '#0c0806',
	rubble: '#4a3b2e',
	rubbleDark: '#1a120c',
	shadow: 'rgba(0,0,0,0.55)',
	cliff: '#5e3a26',
	cliffDark: '#3d2416',
	top: '#7d6046',
	top2: '#6e523b',
	rim: '#9d7e5e',
	crack: '#4f3828',
	scrub: '#4b5130',
	scrubDark: '#2c3019',
	rope: '#9c8760',
	plank: '#6b4c31',
	plankDark: '#33241a',
	rock: '#6f5a47',
	rockLight: '#8d7660',
	rockInk: '#1a120c',
	water: '#2f5560',
	waterLight: '#7fa3a8',
	bone: '#b9ad94',
	boneInk: '#3a3125',
	grid: 'rgba(0,0,0,0.28)',
	ink: DARK.wall,
	label: DARK.label,
	badge: DARK.badge,
	badgeInk: DARK.badgeInk,
};

const ring = (p: Pt[]) => `M${p.map((q) => `${f(q.x * SQ)} ${f(q.y * SQ)}`).join('L')}Z`;

/** A rope bridge seen from above: two ropes, planks across them, a post at each corner. A broken one keeps a stub
 *  of planks at each end and its ropes hang loose. */
function drawBridge(b: Bridge, P: ChasmPalette, r: Rng): Node[] {
	const d = sub(b.b, b.a), L = Math.hypot(d.x, d.y), u = pt(d.x / L, d.y / L), n = pt(-u.y, u.x);
	const S = (q: Pt) => `${f(q.x * SQ)} ${f(q.y * SQ)}`;
	const at = (t: number, s: number) => pt(b.a.x + u.x * t + n.x * s, b.a.y + u.y * t + n.y * s);
	const keep = (t: number) => !b.broken || t < L * 0.3 || t > L * 0.72;
	const planks: string[] = [];
	for (let t = 0.2; t < L - 0.1; t += 0.3) {
		if (!keep(t) || (b.broken && r() < 0.2)) continue;
		const w = range(r, -0.04, 0.04);
		planks.push(`M${S(at(t + w, -0.42))}L${S(at(t - w, 0.42))}`);
	}
	const ropes: string[] = [];
	for (const s of [-0.45, 0.45]) {
		if (!b.broken) ropes.push(`M${S(at(0, s))}L${S(at(L, s))}`);
		else {
			// the ropes run out to the end of each stub and hang down the wall
			ropes.push(`M${S(at(0, s))}L${S(at(L * 0.33, s))}Q${S(at(L * 0.4, s * 0.6))} ${S(at(L * 0.38, s * 0.2))}`);
			ropes.push(`M${S(at(L, s))}L${S(at(L * 0.69, s))}Q${S(at(L * 0.6, s * 0.6))} ${S(at(L * 0.63, s * 0.2))}`);
		}
	}
	const line = { fill: 'none', 'stroke-linecap': 'round' };
	const out: Node[] = [];
	if (!b.broken) out.push(el('path', { ...line, d: `M${S(b.a)}L${S(b.b)}`, stroke: P.shadow, 'stroke-width': f(0.9 * SQ), transform: `translate(${f(0.3 * SQ)} ${f(0.55 * SQ)})` }));
	out.push(el('path', { ...line, d: planks.join(''), stroke: P.plankDark, 'stroke-width': f(0.24 * SQ + 3), 'stroke-linecap': 'butt' }));
	out.push(el('path', { ...line, d: planks.join(''), stroke: P.plank, 'stroke-width': f(0.24 * SQ), 'stroke-linecap': 'butt' }));
	out.push(el('path', { ...line, d: ropes.join(''), stroke: P.plankDark, 'stroke-width': 4.5 }));
	out.push(el('path', { ...line, d: ropes.join(''), stroke: P.rope, 'stroke-width': 2.5 }));
	const posts = [at(0, -0.45), at(0, 0.45), at(L, -0.45), at(L, 0.45)];
	out.push(g({ fill: P.plankDark }, posts.map((q) => el('circle', { cx: f(q.x * SQ), cy: f(q.y * SQ), r: 4.5 }))));
	return out;
}

export function renderChasm(O: Outdoor, o: OutdoorRenderOptions = {}): Node {
	const C = O.chasm as ChasmData;
	const P = o.palette === OUT_DARK ? CH_DARK : CH_LIGHT;
	const r = makeRng(`${O.opts.seed}:chasm-paint`);
	const PW = O.w * SQ, PH = O.h * SQ;
	const kids: Node[] = [];
	const id = `mc${(makeRng(`${O.opts.seed}:${O.name}`)() * 1e9).toString(36).replace('.', '')}`;
	const pats: Node[] = [];
	const tex = (name: string, uri: string, squares: number) => {
		const pid = `${id}-tx-${name}`, size = squares * SQ;
		pats.push(el('pattern', { id: pid, patternUnits: 'userSpaceOnUse', width: size, height: size }, [el('image', { href: uri, width: size, height: size, preserveAspectRatio: 'none' })]));
		return `url(#${pid})`;
	};
	const op = (x: number) => Math.round(x * (o.paint?.strength ?? 0) * 100) / 100;
	const fills = o.paint ? { dirt: tex('dirt', o.paint.dirt, 4), rock: tex('rock', o.paint.rock, 3) } : null;
	const defsAt = kids.length;
	const cell = (x: number, y: number) => O.cells[Math.floor(y) * O.w + Math.floor(x)];

	// the floor: dark, patchy, strewn with rubble fallen from the walls
	kids.push(el('rect', { x: 0, y: 0, width: PW, height: PH, fill: P.floor }));
	const patch = makeNoise(fork(r, 'patch'));
	const patches: { x: number; y: number; r: number }[] = [];
	for (let y = 0; y < O.h * 2; y++) for (let x = 0; x < O.w * 2; x++) if (patch(x * 0.15, y * 0.15) > 0.55) patches.push({ x: x / 2 + 0.25, y: y / 2 + 0.25, r: range(r, 0.5, 0.8) });
	kids.push(dots(patches, P.floor2, 2, 0, 0, 0.7));
	if (fills) kids.push(el('rect', { x: 0, y: 0, width: PW, height: PH, fill: fills.dirt, opacity: op(0.3) }));
	const rubble: { x: number; y: number; r: number }[] = [];
	for (let k = 0; k < O.w * O.h * 1.2; k++) {
		const x = r() * O.w, y = r() * O.h;
		if (cell(x, y) !== GRASS) rubble.push({ x, y, r: range(r, 0.06, 0.16) });
	}
	kids.push(dots(rubble, P.rubbleDark, 2.2, 0.2, 0.3));
	kids.push(dots(rubble, P.rubble, 2, 0, 0));
	const fallen = rubble.filter(() => r() < 0.04);
	for (const q of fallen) {
		const d = blob(q, range(r, 0.3, 0.55), range(r, 0.25, 0.45), r() * Math.PI, r, 7);
		kids.push(el('path', { d, fill: P.rubble, stroke: P.rubbleDark, 'stroke-width': 1.5 }));
	}

	const all = C.plateaus.map(ring).join('');
	const round = { 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
	// the floor is darkest at the foot of the walls
	kids.push(el('path', { ...round, d: all, fill: 'none', stroke: P.deep, 'stroke-width': f(2.4 * SQ), opacity: 0.3 }));
	kids.push(el('path', { ...round, d: all, fill: 'none', stroke: P.deep, 'stroke-width': f(1.2 * SQ), opacity: 0.4 }));
	// the plateaus: a shadow cast down and right, the cliff face showing below the rim, banded, then the top
	kids.push(el('path', { d: all, 'fill-rule': 'evenodd', fill: P.shadow, transform: `translate(${f(0.35 * SQ)} ${f(0.6 * SQ)})` }));
	kids.push(el('path', { ...round, d: all, 'fill-rule': 'evenodd', fill: P.cliff, stroke: P.ink, 'stroke-width': 2, transform: `translate(0 ${f(0.45 * SQ)})` }));
	for (const t of [0.15, 0.3]) kids.push(el('path', { ...round, d: all, fill: 'none', stroke: P.cliffDark, 'stroke-width': 2, opacity: 0.7, transform: `translate(0 ${f(t * SQ)})` }));
	kids.push(el('path', { d: all, 'fill-rule': 'evenodd', fill: P.top }));
	pats.push(el('clipPath', { id: `${id}-tops` }, C.plateaus.map((p) => el('path', { d: ring(p), 'clip-rule': 'evenodd' }))));
	const top: Node[] = [];
	const tp = makeNoise(fork(r, 'tops'));
	const blotches: { x: number; y: number; r: number }[] = [];
	for (let y = 0; y < O.h * 2; y++) for (let x = 0; x < O.w * 2; x++) if (tp(x * 0.2, y * 0.2) > 0.56) blotches.push({ x: x / 2 + 0.25, y: y / 2 + 0.25, r: range(r, 0.45, 0.75) });
	top.push(dots(blotches, P.top2, 2, 0, 0, 0.8));
	if (fills) top.push(el('rect', { x: 0, y: 0, width: PW, height: PH, fill: fills.rock, opacity: op(0.45) }));
	// cracks in the rock
	const cracks: string[] = [];
	for (let k = 0; k < O.w * O.h * 0.05; k++) {
		let x = r() * O.w, y = r() * O.h;
		if (cell(x, y) !== GRASS) continue;
		let a = r() * Math.PI * 2;
		const seg = [`M${f(x * SQ)} ${f(y * SQ)}`];
		for (let s = 0; s < int(r, 3, 6); s++) {
			a += range(r, -0.7, 0.7);
			x += Math.cos(a) * 0.35;
			y += Math.sin(a) * 0.35;
			seg.push(`L${f(x * SQ)} ${f(y * SQ)}`);
		}
		cracks.push(seg.join(''));
	}
	top.push(el('path', { ...round, d: cracks.join(''), fill: 'none', stroke: P.crack, 'stroke-width': 1.4, opacity: 0.7 }));
	// low scrub clinging to the tops, kept off the spots
	const scrub: { x: number; y: number; r: number }[] = [];
	const sn = makeNoise(fork(r, 'scrub'));
	for (let k = 0; k < O.w * O.h * 0.5; k++) {
		const x = r() * O.w, y = r() * O.h;
		if (cell(x, y) !== GRASS || sn(x * 0.25, y * 0.25) < 0.55 || O.spots.some((s) => dist(s.at, pt(x, y)) < 1.8)) continue;
		scrub.push({ x, y, r: range(r, 0.15, 0.32) });
	}
	top.push(dots(scrub, P.scrubDark, 2.3, 0.15, 0.2));
	top.push(dots(scrub, P.scrub, 1.8, 0, 0));
	// light along the rim, inside the edge
	top.push(el('path', { ...round, d: all, fill: 'none', stroke: P.rim, 'stroke-width': 7, opacity: 0.7 }));
	kids.push(g({ 'clip-path': `url(#${id}-tops)` }, top));
	kids.push(el('path', { ...round, d: all, fill: 'none', stroke: P.ink, 'stroke-width': 2 }));

	// bridges
	const br = fork(r, 'bridges');
	for (const b of C.bridges) kids.push(...drawBridge(b, P, br));

	// things on the ground
	const fr = fork(r, 'features');
	const under: Node[] = [];
	const over: Node[] = [];
	for (const ft of O.features) {
		const cx = ft.at.x * SQ, cy = ft.at.y * SQ, L = ft.hl * SQ, Wd = ft.hw * SQ;
		const rot = `rotate(${f((ft.angle * 180) / Math.PI)} ${f(cx)} ${f(cy)})`;
		if (ft.kind === 'campfire') {
			const stones: Node[] = [];
			for (let k = 0; k < 9; k++) {
				const a = (k / 9) * Math.PI * 2;
				stones.push(el('ellipse', { cx: f(cx + Math.cos(a) * SQ * 0.42), cy: f(cy + Math.sin(a) * SQ * 0.42), rx: 5, ry: 4, fill: P.rock, stroke: P.rockInk, 'stroke-width': 1 }));
			}
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: f(SQ * 1.6), fill: P.fireCore, opacity: 0.12 }));
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: f(SQ * 0.42), fill: '#3a2a1e' }));
			under.push(el('path', { d: `M${f(cx - 11)} ${f(cy - 7)}L${f(cx + 11)} ${f(cy + 7)}M${f(cx - 11)} ${f(cy + 7)}L${f(cx + 11)} ${f(cy - 7)}`, stroke: P.plankDark, 'stroke-width': 5, 'stroke-linecap': 'round' }));
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: 9, fill: P.fire }));
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: 4.5, fill: P.fireCore }));
			under.push(g({}, stones));
			// packs and bedrolls round the fire
			for (let k = 0; k < 3; k++) {
				const a = -Math.PI / 2 + (k - 1) * range(fr, 0.9, 1.3), d = SQ * 1.3;
				const bx = cx + Math.cos(a) * d, by = cy + Math.sin(a) * d;
				under.push(el('rect', { x: f(bx - 9), y: f(by - 18), width: 18, height: 36, rx: 6, fill: pick(fr, ['#7a5c4a', '#5f6b4f', '#7b6f5a']), stroke: P.plankDark, 'stroke-width': 1.2, transform: `rotate(${f((a * 180) / Math.PI + 90)} ${f(bx)} ${f(by)})` }));
			}
		} else if (ft.kind === 'log') {
			under.push(el('rect', { x: f(cx - L + 4), y: f(cy - Wd + 6), width: f(L * 2), height: f(Wd * 2), rx: f(Wd), fill: P.shadow, transform: rot }));
			under.push(el('rect', { x: f(cx - L), y: f(cy - Wd), width: f(L * 2), height: f(Wd * 2), rx: f(Wd), fill: P.plank, stroke: P.plankDark, 'stroke-width': 2, transform: rot }));
		} else if (ft.kind === 'boulder') {
			const d = blob(ft.at, ft.hl, ft.hw, ft.angle, fr, 8);
			over.push(el('path', { d, fill: P.shadow, transform: 'translate(6 8)' }));
			over.push(el('path', { d, fill: P.rock, stroke: P.rockInk, 'stroke-width': 2 }));
			if (fills) over.push(el('path', { d, fill: fills.rock, opacity: op(0.7) }));
			over.push(el('path', { d: blob(add(ft.at, pt(-ft.hl * 0.2, -ft.hw * 0.25)), ft.hl * 0.55, ft.hw * 0.45, ft.angle, fr, 7), fill: P.rockLight, opacity: 0.55 }));
		} else if (ft.kind === 'cairn') {
			// stones in a ring and stacked smaller to a top stone
			over.push(el('circle', { cx: f(cx + 5), cy: f(cy + 7), r: f(L), fill: P.shadow }));
			for (const [k, rad] of [[0, 1], [1, 0.7], [2, 0.4]] as const) {
				const n = k === 2 ? 1 : 7 - k * 2;
				for (let s = 0; s < n; s++) {
					const a = ft.angle + (s / n) * Math.PI * 2;
					const q = k === 2 ? pt(cx, cy) : pt(cx + Math.cos(a) * L * rad * 0.7, cy + Math.sin(a) * L * rad * 0.7);
					over.push(el('ellipse', { cx: f(q.x), cy: f(q.y), rx: f(7 - k * 1.2), ry: f(5.5 - k), fill: k === 2 ? '#a9442e' : P.rockLight, stroke: P.rockInk, 'stroke-width': 1.2 }));
				}
			}
		} else if (ft.kind === 'stake') {
			// the rope runs out over the rim and down the face
			const ex = cx + Math.cos(ft.angle) * SQ * 2.4, ey = cy + Math.sin(ft.angle) * SQ * 2.4;
			const mx = (cx + ex) / 2 - Math.sin(ft.angle) * 6, my = (cy + ey) / 2 + Math.cos(ft.angle) * 6;
			over.push(el('path', { d: `M${f(cx)} ${f(cy)}Q${f(mx)} ${f(my)} ${f(ex)} ${f(ey)}`, fill: 'none', stroke: P.plankDark, 'stroke-width': 4.5, 'stroke-linecap': 'round' }));
			over.push(el('path', { d: `M${f(cx)} ${f(cy)}Q${f(mx)} ${f(my)} ${f(ex)} ${f(ey)}`, fill: 'none', stroke: P.rope, 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-dasharray': '5 3' }));
			over.push(el('circle', { cx: f(cx), cy: f(cy), r: 6, fill: '#55524d', stroke: P.rockInk, 'stroke-width': 2 }));
			over.push(el('circle', { cx: f(ex), cy: f(ey), r: 4, fill: P.rope, stroke: P.plankDark, 'stroke-width': 1.5 }));
		} else if (ft.kind === 'pool') {
			const d = blob(ft.at, ft.hl, ft.hw, ft.angle, fr, 10);
			under.push(el('path', { d, fill: P.water, stroke: P.rubbleDark, 'stroke-width': 3 }));
			under.push(el('path', { d: blob(add(ft.at, pt(-ft.hl * 0.15, -ft.hw * 0.2)), ft.hl * 0.55, ft.hw * 0.4, ft.angle, fr, 8), fill: P.waterLight, opacity: 0.35 }));
		} else if (ft.kind === 'bones') {
			// a spine along its length, ribs curving off it, and a few loose bones
			const ribs: string[] = [];
			for (let k = 0; k < 7; k++) {
				const x = cx - L * 0.7 + (k * L * 1.4) / 6;
				for (const s of [-1, 1]) ribs.push(`M${f(x)} ${f(cy)}Q${f(x + 8)} ${f(cy + s * Wd * 0.9)} ${f(x - 2)} ${f(cy + s * Wd * 1.1)}`);
			}
			const bone = { fill: 'none', 'stroke-linecap': 'round', transform: rot };
			under.push(el('path', { ...bone, d: `M${f(cx - L)} ${f(cy)}L${f(cx + L)} ${f(cy)}${ribs.join('')}`, stroke: P.boneInk, 'stroke-width': 6, transform: `translate(4 6) ${rot}`, opacity: 0.6 }));
			under.push(el('path', { ...bone, d: `M${f(cx - L)} ${f(cy)}L${f(cx + L)} ${f(cy)}`, stroke: P.bone, 'stroke-width': 6 }));
			under.push(el('path', { ...bone, d: ribs.join(''), stroke: P.bone, 'stroke-width': 3.5 }));
			for (let k = 0; k < 3; k++) {
				const bx = cx + range(fr, -L, L), by = cy + range(fr, -L, L) * 0.8, a = fr() * Math.PI;
				under.push(el('path', { d: `M${f(bx - Math.cos(a) * 9)} ${f(by - Math.sin(a) * 9)}L${f(bx + Math.cos(a) * 9)} ${f(by + Math.sin(a) * 9)}`, stroke: P.bone, 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
			}
		}
	}
	kids.push(g({}, under));
	kids.push(g({}, over));

	const up = (s: Spot) => (s.kind === 'camp' ? 1.3 : s.kind === 'boulders' ? 2.2 : s.kind === 'cairn' ? 1 : 0);
	return finishOutdoor(O, o, P, kids, pats, defsAt, up);
}
