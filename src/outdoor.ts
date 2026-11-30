// An outdoor battle map: a stretch of country at five feet a square, the size of one encounter. The first kind is
// a road through a wood: the road winds across, the trees close in and draw back, and five to seven numbered spots
// along it each have a line and a hook. In a virtual tabletop the edges of the woods and the big rocks block sight,
// and a campfire gives light.

import { add, chaikin, dist, pt, sub, type Pt } from './geom';
import { DARK, LIGHT, el, f, g, type Node } from './render';
import { fork, int, makeNoise, makeRng, pick, range, shuffle, type Rng } from './rng';

export type OutdoorKind = 'road';
export const OUTDOOR_KINDS: OutdoorKind[] = ['road'];

export interface OutdoorOptions {
	seed: string;
	kind: OutdoorKind;
	name?: string;
}
export const OUTDOOR_DEFAULTS: OutdoorOptions = { seed: 'mapsmith', kind: 'road' };

/** What a square is. Trees block sight; brush and rock are hard going. */
export const GRASS = 0, ROAD = 1, TRAIL = 2, TREE = 3, BRUSH = 4, ROCK = 5;

export type FeatureKind = 'log' | 'cart' | 'boulder' | 'campfire' | 'waystone' | 'stump';

export interface Feature {
	kind: FeatureKind;
	/** its middle, in squares */
	at: Pt;
	/** half its length and half its width, in squares, along `angle` (radians) */
	hl: number;
	hw: number;
	angle: number;
}

export type SpotKind = 'cart' | 'camp' | 'log' | 'boulders' | 'waystone' | 'hollow' | 'trail' | 'bend';

export interface Spot {
	n: number;
	kind: SpotKind;
	name: string;
	label: string;
	line: string;
	hook: string;
	at: Pt; // in squares
}

export interface Outdoor {
	opts: OutdoorOptions;
	name: string;
	w: number; // squares
	h: number;
	cells: Uint8Array; // w * h, row by row
	road: Pt[]; // the middle of the road, in squares
	roadW: number; // squares
	trail: Pt[] | null;
	trees: { x: number; y: number; r: number }[];
	brush: { x: number; y: number; r: number }[];
	features: Feature[];
	spots: Spot[];
}

/** Pixels a square in the drawing. */
export const SQ = 40;
const W = 36, H = 24;

const ROAD_NAMES = ['Old', "King's", 'Low', 'Salt', "Drover's", "Pilgrim's", 'Long', 'Mill', 'Hollow', "Tinker's", 'Grey', 'North'];
const WOOD_NAMES = ['Ash', 'Thorn', 'Elder', 'Raven', 'Hart', 'Wolf', 'Bramble', 'Oak', 'Yew', 'Briar', 'Fern', 'Moss'];

interface SpotText {
	names: string[];
	label: string;
	lines: string[];
	hooks: string[];
}

const TEXT: Record<SpotKind, SpotText> = {
	cart: {
		names: ['The overturned cart', 'The broken wagon', 'The abandoned cart'],
		label: 'Wreck',
		lines: [
			'A cart on its side, one wheel still turning in the wind. The mule is gone; the traces were cut, not snapped.',
			'A wagon with a broken axle, its load of barrels half rolled into the ditch.',
			'A pedlar\'s cart, its canvas slashed. Pots and ribbons lie in the mud.',
		],
		hooks: [
			'The driver is hiding in the trees and will not come out until he is sure the party are not the ones who did this.',
			'One barrel is heavier than the rest, and something inside it knocks back.',
			'The tracks of the thing that pulled the mule away lead off the road, and they are not a wolf\'s.',
		],
	},
	camp: {
		names: ['The campfire', 'The cold camp', 'The woodcutters\' fire'],
		label: 'Camp',
		lines: [
			'A ring of stones round a fire still warm, three bedrolls and a pot of something gone cold.',
			'A small clearing off the road, a fire banked low, and boots set to dry beside it.',
			'A fire someone left in a hurry: a spit with a rabbit still on it, and a pack left behind.',
		],
		hooks: [
			'The bedrolls are for four. Only three people come back to them.',
			'The pack holds a map of this road with an X on a spot the party passed an hour ago.',
			'Whoever sits at this fire is watching the road, and has a bow within reach.',
		],
	},
	log: {
		names: ['The fallen oak', 'The windfall', 'The felled tree'],
		label: 'Fallen tree',
		lines: [
			'A great oak down across the way, its roots torn up out of the bank. No cart gets past it.',
			'A tree brought down in a storm, its crown full of dead leaves and good cover.',
			'A trunk across the road, and the stump beside it cut clean with an axe.',
		],
		hooks: [
			'It was felled on purpose. The axe marks are fresh, and so are the boot prints behind it.',
			'Something nests in the hollow end of the trunk, and it does not like being climbed over.',
			'Moving it takes an hour and four strong backs; going round it means the trees.',
		],
	},
	boulders: {
		names: ['The grey stones', 'The tumbled rocks', 'The giant\'s marbles'],
		label: 'Boulders',
		lines: [
			'Boulders as tall as a man, mossed on the north side, standing where no hill dropped them.',
			'A spill of rocks off the high ground, good to hide behind and hard to climb.',
			'Three big stones in a rough line, one cracked in half.',
		],
		hooks: [
			'Old marks are scratched on the cracked stone. They match a seal the party has seen before.',
			'Someone has wedged a sack into the gap under the biggest rock and covered it with leaves.',
			'Local folk will not stop here after dark, and none of them will say why.',
		],
	},
	waystone: {
		names: ['The waystone', 'The milestone', 'The marker stone'],
		label: 'Waystone',
		lines: [
			'A worn stone at the roadside giving the miles to the next town, the number chipped away.',
			'A milestone with a little shelf cut in it, where travellers leave a coin for luck.',
			'An old marker, older than the road, with a carved face no one recognises.',
		],
		hooks: [
			'The coins on the shelf are all from a country that fell a hundred years ago.',
			'A message is scratched on the back, fresh, in a code the party\'s contact uses.',
			'Whoever takes a coin from it will meet the toll-keeper before nightfall.',
		],
	},
	hollow: {
		names: ['The hollow tree', 'The split elm', 'The old beech'],
		label: 'Hollow tree',
		lines: [
			'A dead tree at the edge of the wood, hollow enough for a child to stand inside.',
			'An elm split by lightning, black inside, and something has been sleeping in it.',
			'A beech carved with names going back years, its roots wide enough to sit in.',
		],
		hooks: [
			'A bundle of letters is tucked inside, tied with a ribbon, never sent.',
			'The newest name carved in the bark is one of the party\'s.',
			'Smugglers use it as a drop. Something is due to be left here tonight.',
		],
	},
	trail: {
		names: ['The game trail', 'The deer path', 'The narrow track'],
		label: 'Trail',
		lines: [
			'A narrow track off the road into the trees, single file and no more.',
			'A path worn by deer and later by boots, heading deeper into the wood.',
			'A gap in the trees with a track beyond it, the brambles cut back recently.',
		],
		hooks: [
			'It leads to a camp of outlaws who would rather pay the party than fight them.',
			'Fresh blood on the brambles a few steps in, and drag marks.',
			'The track is a shortcut to the next village, if the party trust the wood.',
		],
	},
	bend: {
		names: ['The narrow bend', 'The dark mile', 'The close turn'],
		label: 'Ambush spot',
		lines: [
			'Here the trees come right to the road on both sides, and the branches meet overhead.',
			'A bend where no one can see far in either direction, and the birds have gone quiet.',
			'The road dips and narrows; anyone in the trees here has the high ground.',
		],
		hooks: [
			'Two bandits wait in the trees on either side. A third is behind the party already.',
			'A tripwire runs across the road at ankle height, tied to a bell somewhere in the wood.',
			'Carters say a toll is taken here, by people who are not the lord\'s men.',
		],
	},
};

const idx = (x: number, y: number) => y * W + x;

/** The road's middle line, left to right, in squares. */
function roadLine(r: Rng): Pt[] {
	const y0 = range(r, H * 0.35, H * 0.65);
	const amp = range(r, 2.5, 5.5), freq = range(r, 0.12, 0.22), ph = r() * Math.PI * 2;
	const drift = range(r, -0.12, 0.12);
	const n = makeNoise(fork(r, 'road'));
	const out: Pt[] = [];
	for (let x = -2; x <= W + 2; x += 1) {
		const y = y0 + drift * (x - W / 2) + amp * Math.sin(x * freq + ph) + (n(x * 0.15, 3.7) - 0.5) * 3;
		out.push(pt(x, Math.max(3.5, Math.min(H - 3.5, y))));
	}
	return chaikin(out, 2);
}

/** Squares from a point to the nearest part of a line. */
function nearLine(q: Pt, line: Pt[]): number {
	let best = Infinity;
	for (let i = 0; i + 1 < line.length; i++) {
		const a = line[i] as Pt, b = line[i + 1] as Pt;
		const d = sub(b, a), l2 = d.x * d.x + d.y * d.y;
		const t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * d.x + (q.y - a.y) * d.y) / l2)) : 0;
		best = Math.min(best, dist(q, add(a, pt(d.x * t, d.y * t))));
	}
	return best;
}

/** The point on a line nearest x, by x alone (the road runs left to right). */
function atX(line: Pt[], x: number): Pt {
	for (let i = 0; i + 1 < line.length; i++) {
		const a = line[i] as Pt, b = line[i + 1] as Pt;
		if (a.x <= x && b.x >= x) {
			const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
			return pt(x, a.y + (b.y - a.y) * t);
		}
	}
	return line[line.length - 1] as Pt;
}

export function generateOutdoor(input: Partial<OutdoorOptions> = {}): Outdoor {
	const opts: OutdoorOptions = { ...OUTDOOR_DEFAULTS, ...input };
	const r = makeRng(`${opts.seed}:outdoor:${opts.kind}`);
	const name = opts.name ?? `The ${pick(fork(r, 'name'), ROAD_NAMES)} Road through ${pick(fork(r, 'wood'), WOOD_NAMES)}wood`;
	const road = roadLine(fork(r, 'line'));
	const roadW = range(r, 2, 2.6);
	const cells = new Uint8Array(W * H);
	const mid = (x: number, y: number) => pt(x + 0.5, y + 0.5);

	// how far each square is from the road
	const off = new Float32Array(W * H);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) off[idx(x, y)] = nearLine(mid(x, y), road);

	// the order the spots go along the road, and where each one stands
	const sr = fork(r, 'spots');
	const kinds = shuffle(sr, ['cart', 'log', 'boulders', 'waystone', 'hollow', 'trail', 'bend'] as SpotKind[]);
	const count = int(sr, 5, 7);
	const picked: SpotKind[] = ['camp', ...kinds.slice(0, count - 1)];
	// spread them across the map: each gets a slice of the road from left to right
	// the fallen oak's crown spreads past its slice, so it is not laid next to the cart or the camp (the cart above all)
	const apart = (o: SpotKind[], k: SpotKind) => !o.includes('log') || !o.includes(k) || Math.abs(o.indexOf('log') - o.indexOf(k)) > 1;
	let order = shuffle(sr, picked.slice());
	for (let t = 0; t < 60 && !(apart(order, 'cart') && (t >= 30 || apart(order, 'camp'))); t++) order = shuffle(sr, picked.slice());
	const slot = (i: number) => 3 + ((i + 0.5 + range(sr, -0.2, 0.2)) * (W - 6)) / order.length;
	const slots = new Map<SpotKind, number>(order.map((k, i) => [k, slot(i)]));
	const side = new Map<SpotKind, number>(order.map((k) => [k, sr() < 0.5 ? -1 : 1]));
	const roadAt = (k: SpotKind) => atX(road, slots.get(k) as number);
	const offRoad = (k: SpotKind, d: number) => {
		const p = roadAt(k);
		return pt(p.x, Math.max(1.5, Math.min(H - 1.5, p.y + (side.get(k) as number) * d)));
	};

	// clearings the woods keep out of: round the camp and the boulders; the bend has trees close in instead
	const clear: { at: Pt; r: number }[] = [];
	const campAt = offRoad('camp', roadW / 2 + range(sr, 3.5, 5));
	clear.push({ at: campAt, r: 4.2 });
	const bouldersAt = picked.includes('boulders') ? offRoad('boulders', roadW / 2 + range(sr, 2.5, 4)) : null;
	if (bouldersAt) clear.push({ at: bouldersAt, r: 3 });
	const bendAt = picked.includes('bend') ? roadAt('bend') : null;
	// the fallen oak's crown needs open ground on its side of the road, or the canopy hides it
	if (picked.includes('log')) clear.push({ at: offRoad('log', roadW / 2 + 2.6), r: 4.2 });

	// the woods: noise, thinned near the road and the clearings, thickened at the bend
	const nr = fork(r, 'woods');
	const noise = makeNoise(nr), noise2 = makeNoise(nr);
	const sc = range(nr, 0.09, 0.14), cover = range(nr, 0.42, 0.5);
	const wood = new Float32Array(W * H);
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const q = mid(x, y), i = idx(x, y);
			let v = noise(x * sc + 11, y * sc + 7);
			const near = (off[i] as number) - roadW / 2;
			v += Math.max(0, 1 - near / 6) * -0.16 + Math.min(near, 8) * 0.012;
			for (const c of clear) v -= Math.max(0, 1 - dist(q, c.at) / c.r) * 0.6;
			if (bendAt && Math.abs(q.x - bendAt.x) < 4) v += 0.4 * (1 - Math.abs(q.x - bendAt.x) / 4);
			wood[i] = v;
		}
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const i = idx(x, y);
			const near = (off[i] as number) - roadW / 2;
			const atBend = !!bendAt && Math.abs(x + 0.5 - bendAt.x) < 3.2;
			if (near < 0) cells[i] = ROAD;
			else if (near < (atBend ? 0.4 : 1.2)) cells[i] = GRASS; // the verge, all but gone at the bend
			else if ((wood[i] as number) > cover) cells[i] = TREE;
			// at the bend the trees come right to the verge on both sides
			else if (atBend && near < 7) cells[i] = TREE;
			else if ((wood[i] as number) > cover - 0.07 || noise2(x * 0.3, y * 0.3) > 0.7) cells[i] = BRUSH;
		}
	// smooth the woods: a lone tree square goes, a gap inside the wood fills
	for (let pass = 0; pass < 2; pass++) {
		const next = cells.slice();
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				const i = idx(x, y), c = cells[i];
				if (c === ROAD) continue;
				let n = 0;
				for (let dy = -1; dy <= 1; dy++)
					for (let dx = -1; dx <= 1; dx++) {
						if (!dx && !dy) continue;
						const xx = x + dx, yy = y + dy;
						// off the map counts as wood, so the woods run off the edge
						if (xx < 0 || yy < 0 || xx >= W || yy >= H) n += c === TREE ? 1 : 0;
						else if (cells[idx(xx, yy)] === TREE) n++;
					}
				if (c === TREE && n < 3) next[i] = BRUSH;
				else if (c !== TREE && n >= 6 && (off[i] as number) - roadW / 2 > (bendAt && Math.abs(x + 0.5 - bendAt.x) < 3.2 ? 0.4 : 1.2)) next[i] = TREE;
			}
		cells.set(next);
	}

	// a trail off the road into the trees, to the top or bottom edge
	let trail: Pt[] | null = null;
	if (picked.includes('trail')) {
		const tr = fork(r, 'trail');
		const s = roadAt('trail'), dir = side.get('trail') as number;
		const end = pt(s.x + range(tr, -6, 6), dir < 0 ? -1 : H + 1);
		const pts: Pt[] = [];
		for (let k = 0; k <= 8; k++) {
			const t = k / 8;
			pts.push(pt(s.x + (end.x - s.x) * t + (k && k < 8 ? range(tr, -1.2, 1.2) : 0), s.y + (end.y - s.y) * t));
		}
		trail = chaikin(pts, 2);
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				const i = idx(x, y);
				if (cells[i] !== ROAD && nearLine(mid(x, y), trail) < 0.75) cells[i] = TRAIL;
			}
	}

	// things on the ground
	const fr = fork(r, 'features');
	const features: Feature[] = [];
	const spotAt = new Map<SpotKind, Pt>();
	const roadDir = (x: number) => {
		const a = atX(road, x - 0.5), b = atX(road, x + 0.5);
		return Math.atan2(b.y - a.y, b.x - a.x);
	};
	const mark = (p: Pt, rad: number, kind: number) => {
		for (let y = Math.floor(p.y - rad); y <= Math.ceil(p.y + rad); y++)
			for (let x = Math.floor(p.x - rad); x <= Math.ceil(p.x + rad); x++) {
				if (x < 0 || y < 0 || x >= W || y >= H) continue;
				if (dist(mid(x, y), p) <= rad) cells[idx(x, y)] = kind;
			}
	};
	const clearAround = (p: Pt, rad: number) => {
		for (let y = Math.floor(p.y - rad); y <= Math.ceil(p.y + rad); y++)
			for (let x = Math.floor(p.x - rad); x <= Math.ceil(p.x + rad); x++) {
				if (x < 0 || y < 0 || x >= W || y >= H) continue;
				const i = idx(x, y);
				if (dist(mid(x, y), p) <= rad && cells[i] !== ROAD && cells[i] !== TRAIL) cells[i] = GRASS;
			}
	};

	clearAround(campAt, 2.6);
	features.push({ kind: 'campfire', at: campAt, hl: 0.5, hw: 0.5, angle: 0 });
	features.push({ kind: 'log', at: add(campAt, pt(range(fr, -1, 1), (side.get('camp') as number) * 1.4)), hl: 1.2, hw: 0.28, angle: range(fr, -0.4, 0.4) });
	spotAt.set('camp', campAt);

	if (picked.includes('cart')) {
		const p = offRoad('cart', roadW / 2 - 0.2);
		const a = roadDir(p.x) + range(fr, 0.4, 0.9) * (fr() < 0.5 ? -1 : 1);
		features.push({ kind: 'cart', at: p, hl: 1.4, hw: 0.75, angle: a });
		spotAt.set('cart', p);
	}
	if (picked.includes('log')) {
		const p = roadAt('log');
		let a = roadDir(p.x) + Math.PI / 2 + range(fr, -0.5, 0.5);
		let hl = roadW / 2 + range(fr, 1.8, 3);
		// the crown lies on the side the woods were cleared for it; the stump stands in the trees opposite
		if (Math.sign(-Math.sin(a)) !== (side.get('log') as number)) a += Math.PI;
		clearAround(pt(p.x - Math.cos(a) * (roadW / 2 + 2.4), p.y - Math.sin(a) * (roadW / 2 + 2.4)), 3.2);
		// and the crown stays out where it can be seen: shorter where the far woods come close
		// tree tops reach a square or more past their cells, so any wood square within 1.5 of the crown counts
		const inTrees = (u: number) => {
			const cx = p.x - Math.cos(a) * u, cy = p.y - Math.sin(a) * u;
			for (let y = Math.floor(cy - 1.5); y <= Math.floor(cy + 1.5); y++)
				for (let x = Math.floor(cx - 1.5); x <= Math.floor(cx + 1.5); x++) {
					if (x < 0 || y < 0 || x >= W || y >= H || cells[idx(x, y)] !== TREE) continue;
					if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= 1.5) return true;
				}
			return false;
		};
		while (hl > roadW / 2 + 0.8 && (inTrees(hl) || inTrees(hl + 0.8))) hl -= 0.25;
		features.push({ kind: 'log', at: p, hl, hw: range(fr, 0.38, 0.5), angle: a });
		features.push({ kind: 'stump', at: add(p, pt(Math.cos(a) * (hl + 0.6), Math.sin(a) * (hl + 0.6))), hl: 0.45, hw: 0.45, angle: 0 });
		spotAt.set('log', p);
	}
	if (bouldersAt) {
		clearAround(bouldersAt, 2.6);
		const n = int(fr, 3, 5);
		for (let k = 0; k < n; k++) {
			const a = (k / n) * Math.PI * 2 + range(fr, -0.4, 0.4), d = k ? range(fr, 1.1, 1.9) : 0;
			const p = add(bouldersAt, pt(Math.cos(a) * d, Math.sin(a) * d));
			const big = k ? range(fr, 0.45, 0.75) : range(fr, 0.8, 1.05);
			features.push({ kind: 'boulder', at: p, hl: big, hw: big * range(fr, 0.75, 0.95), angle: fr() * Math.PI });
			mark(p, big * 0.8, ROCK);
		}
		spotAt.set('boulders', bouldersAt);
	}
	if (picked.includes('waystone')) {
		const p = offRoad('waystone', roadW / 2 + 0.6);
		features.push({ kind: 'waystone', at: p, hl: 0.3, hw: 0.22, angle: roadDir(p.x) });
		spotAt.set('waystone', p);
	}
	if (picked.includes('hollow')) {
		// the edge of the wood nearest its slot
		const s = roadAt('hollow');
		let best: Pt | null = null, bd = Infinity;
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				if (cells[idx(x, y)] !== TREE) continue;
				const q = mid(x, y), d = Math.abs(q.x - s.x) * 1.5 + Math.abs(q.y - s.y);
				if (d < bd) [best, bd] = [q, d];
			}
		spotAt.set('hollow', best ?? offRoad('hollow', roadW / 2 + 2));
	}
	if (trail) spotAt.set('trail', trail[Math.min(trail.length - 1, 6)] as Pt);
	if (bendAt) spotAt.set('bend', bendAt);

	// trees: crowns on the wood squares, thicker inside, a few loners in the open
	const tr = fork(r, 'trees');
	const trees: Outdoor['trees'] = [];
	const brush: Outdoor['brush'] = [];
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const c = cells[idx(x, y)];
			if (c === TREE) {
				const k = tr() < 0.7 ? 1 : 2;
				for (let j = 0; j < k; j++) trees.push({ x: x + range(tr, 0.1, 0.9), y: y + range(tr, 0.1, 0.9), r: range(tr, 0.75, 1.25) });
			} else if (c === BRUSH) {
				const k = int(tr, 1, 3);
				for (let j = 0; j < k; j++) brush.push({ x: x + range(tr, 0, 1), y: y + range(tr, 0, 1), r: range(tr, 0.3, 0.55) });
			}
		}
	// keep the crowns off the camp and the boulders, which stand in the open
	const open = [{ at: campAt, r: 2.6 }, ...(bouldersAt ? [{ at: bouldersAt, r: 2.6 }] : [])];
	for (let i = trees.length - 1; i >= 0; i--) {
		const t = trees[i] as Outdoor['trees'][number];
		if (open.some((c) => dist(pt(t.x, t.y), c.at) < c.r + t.r * 0.9)) trees.splice(i, 1);
	}
	for (let i = brush.length - 1; i >= 0; i--) {
		const t = brush[i] as Outdoor['brush'][number];
		if (open.some((c) => dist(pt(t.x, t.y), c.at) < c.r)) brush.splice(i, 1);
	}
	const hollow = spotAt.get('hollow');
	if (hollow) trees.push({ x: hollow.x, y: hollow.y, r: 1.35 });
	// big trees first, so the small ones sit on top and the canopy has depth
	trees.sort((a, b) => b.r - a.r);

	const tx = fork(r, 'text');
	const spots: Spot[] = picked
		.map((k) => ({ k, at: spotAt.get(k) as Pt }))
		.filter((s) => !!s.at)
		.sort((a, b) => a.at.x - b.at.x)
		.map((s, i) => {
			const t = TEXT[s.k];
			return { n: i + 1, kind: s.k, name: pick(tx, t.names), label: t.label, line: pick(tx, t.lines), hook: pick(tx, t.hooks), at: s.at };
		});

	return { opts, name, w: W, h: H, cells, road, roadW, trail, trees, brush, features, spots };
}

// ---- drawing ----

export interface OutdoorPalette {
	ground: string;
	ground2: string;
	verge: string;
	road: string;
	roadEdge: string;
	rut: string;
	trail: string;
	brush: string;
	brushDark: string;
	tree: string;
	treeDark: string;
	treeLight: string;
	shadow: string;
	rock: string;
	rockLight: string;
	rockInk: string;
	wood: string;
	woodDark: string;
	fire: string;
	fireCore: string;
	grid: string;
	ink: string;
	label: string;
	badge: string;
	badgeInk: string;
}

export const OUT_LIGHT: OutdoorPalette = {
	ground: '#a9b873',
	ground2: '#97a862',
	verge: '#b9c486',
	road: '#c9ab7c',
	roadEdge: '#8f7650',
	rut: '#a88c62',
	trail: '#b9a274',
	brush: '#6f8a45',
	brushDark: '#4f6a32',
	tree: '#5d7d3c',
	treeDark: '#2f4a22',
	treeLight: '#86a35a',
	shadow: 'rgba(20,30,10,0.35)',
	rock: '#9a958a',
	rockLight: '#c4bfb2',
	rockInk: '#3e3a33',
	wood: '#8a6440',
	woodDark: '#4e3720',
	fire: '#e07a2c',
	fireCore: '#ffd36a',
	grid: 'rgba(30,40,20,0.18)',
	ink: LIGHT.ink,
	label: LIGHT.label,
	badge: LIGHT.badge,
	badgeInk: LIGHT.badgeInk,
};

export const OUT_DARK: OutdoorPalette = {
	...OUT_LIGHT,
	ground: '#3e4a2c',
	ground2: '#354127',
	verge: '#48552f',
	road: '#6e5d43',
	roadEdge: '#3c3122',
	rut: '#5c4d37',
	trail: '#625440',
	brush: '#34472a',
	brushDark: '#24331d',
	tree: '#2f4524',
	treeDark: '#162414',
	treeLight: '#476236',
	shadow: 'rgba(0,0,0,0.45)',
	rock: '#6c6961',
	rockLight: '#8f8b80',
	rockInk: '#1a1815',
	wood: '#6b4c31',
	woodDark: '#33241a',
	grid: 'rgba(0,0,0,0.25)',
	ink: DARK.wall,
	label: DARK.label,
	badge: DARK.badge,
	badgeInk: DARK.badgeInk,
};

export interface OutdoorPaint {
	grass: string;
	dirt: string;
	rock: string;
	strength: number;
}

export interface OutdoorRenderOptions {
	palette?: OutdoorPalette;
	labels?: boolean; // the numbered spots
	title?: boolean;
	grid?: boolean;
	paint?: OutdoorPaint;
}

const line = (p: Pt[]) => (p.length ? `M${p.map((q) => `${f(q.x * SQ)} ${f(q.y * SQ)}`).join('L')}` : '');

function blob(c: { x: number; y: number }, rx: number, ry: number, angle: number, r: Rng, bumps = 9): string {
	const pts: Pt[] = [];
	for (let i = 0; i < bumps; i++) {
		const a = (i / bumps) * Math.PI * 2, k = range(r, 0.82, 1.08);
		const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
		pts.push(pt(c.x + x * Math.cos(angle) - y * Math.sin(angle), c.y + x * Math.sin(angle) + y * Math.cos(angle)));
	}
	const sm = chaikin(pts, 2, true);
	return `M${sm.map((q) => `${f(q.x * SQ)} ${f(q.y * SQ)}`).join('L')}Z`;
}

// Round dots for many crowns, a few paths instead of hundreds of circles (as the town draws its trees).
function dots(list: { x: number; y: number; r: number }[], color: string, k: number, dx: number, dy: number, op = 1): Node {
	const by = new Map<number, string[]>();
	for (const c of list) {
		const w = Math.max(1, Math.round(c.r * k * SQ));
		by.set(w, [...(by.get(w) ?? []), `M${f((c.x + c.r * dx) * SQ)} ${f((c.y + c.r * dy) * SQ)}h0`]);
	}
	return g({ fill: 'none', stroke: color, 'stroke-linecap': 'round', opacity: op }, [...by].map(([w, ds]) => el('path', { d: ds.join(''), 'stroke-width': w })));
}

function corners(ft: Feature, grow = 0): Pt[] {
	const c = Math.cos(ft.angle), s = Math.sin(ft.angle), l = ft.hl + grow, w = ft.hw + grow;
	return [pt(-l, -w), pt(l, -w), pt(l, w), pt(-l, w)].map((q) => pt(ft.at.x + q.x * c - q.y * s, ft.at.y + q.x * s + q.y * c));
}

/** A footpath worn into the grass: patchy dirt with a ragged edge, wider where it leaves the road, a darker
 *  line down the middle where most feet go, and grass growing in at the sides. */
function drawTrail(trail: Pt[], P: OutdoorPalette, r: Rng, dirt: string | undefined, dirtOp: number): Node[] {
	const wob = makeNoise(fork(r, 'wobble'));
	const along: { p: Pt; n: Pt; t: number }[] = [];
	let total = 0;
	for (let i = 1; i < trail.length; i++) total += dist(trail[i - 1] as Pt, trail[i] as Pt);
	let run = 0;
	for (let i = 1; i < trail.length; i++) {
		const a = trail[i - 1] as Pt, b = trail[i] as Pt, l = dist(a, b) || 1, d = sub(b, a);
		const n = pt(-d.y / l, d.x / l);
		for (let u = 0; u < l; u += 0.22) along.push({ p: pt(a.x + (d.x * u) / l, a.y + (d.y * u) / l), n, t: (run + u) / total });
		run += l;
	}
	const blobs: { x: number; y: number; r: number }[] = [];
	const edge: { x: number; y: number; r: number }[] = [];
	const mid: Pt[] = [];
	along.forEach(({ p, n, t }, i) => {
		const flare = t < 0.1 ? 1 + (0.1 - t) * 6 : 1; // it opens out where it meets the road
		const sway = wob(i * 0.05, 1.7) - 0.5;
		const c = pt(p.x + n.x * sway * 0.35, p.y + n.y * sway * 0.35);
		const w = (0.3 + 0.12 * wob(i * 0.13, 4.1)) * flare;
		blobs.push({ x: c.x + n.x * range(r, -0.08, 0.08), y: c.y + n.y * range(r, -0.08, 0.08), r: w });
		// worn patches spill past the edge here and there
		if (r() < 0.22) {
			const s = r() < 0.5 ? -1 : 1, o = w * range(r, 0.6, 1.0);
			edge.push({ x: c.x + n.x * s * o, y: c.y + n.y * s * o, r: w * range(r, 0.35, 0.6) });
		}
		mid.push(pt(c.x + n.x * (wob(i * 0.09, 7.3) - 0.5) * 0.18, c.y + n.y * (wob(i * 0.09, 7.3) - 0.5) * 0.18));
	});
	const all = [...blobs, ...edge];
	const out: Node[] = [
		dots(all.map((b) => ({ ...b, r: b.r * 1.25 })), P.verge, 2, 0, 0, 0.5),
		dots(all.map((b) => ({ ...b, r: b.r * 1.08 })), P.roadEdge, 2, 0, 0, 0.35),
		dots(all, P.trail, 2, 0, 0),
	];
	if (dirt && dirtOp > 0) out.push(dots(all, dirt, 2, 0, 0, dirtOp));
	out.push(el('path', { d: line(chaikin(mid, 2)), fill: 'none', stroke: P.rut, 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.55 }));
	// grass leaning in over the edges
	const tufts: string[] = [];
	for (let i = 0; i < along.length; i += 2) {
		const { n } = along[i] as (typeof along)[number], b = blobs[i] as (typeof blobs)[number];
		for (const s of [-1, 1]) {
			if (r() < 0.45) continue;
			const px = (b.x + n.x * s * b.r * 0.9) * SQ, py = (b.y + n.y * s * b.r * 0.9) * SQ;
			tufts.push(`M${f(px - 3)} ${f(py)}l2 -6M${f(px)} ${f(py)}l0 -7M${f(px + 3)} ${f(py)}l-2 -6`);
		}
	}
	out.push(el('path', { d: tufts.join(''), fill: 'none', stroke: P.ground2, 'stroke-width': 1.4, 'stroke-linecap': 'round' }));
	// a few stones kicked to the side
	const st: Node[] = [];
	for (let k = 0; k < along.length / 6; k++) {
		const b = blobs[Math.floor(r() * blobs.length)] as (typeof blobs)[number];
		st.push(el('ellipse', { cx: f((b.x + range(r, -b.r, b.r)) * SQ), cy: f((b.y + range(r, -b.r, b.r)) * SQ), rx: f(range(r, 1.5, 3)), ry: f(range(r, 1.2, 2.2)), fill: P.roadEdge, opacity: 0.6 }));
	}
	out.push(g({}, st));
	return out;
}

/** A log. A long one is a fallen oak: it tapers from a splintered break at the stump to a crown of dead branches
 *  still in brown leaf. A short one is a cut log to sit on, sawn at both ends. Drawn along x, then turned. */
function drawLog(ft: Feature, P: OutdoorPalette, r: Rng): Node[] {
	const cx = ft.at.x * SQ, cy = ft.at.y * SQ, L = ft.hl * SQ, Wd = ft.hw * SQ;
	const rot = `rotate(${f((ft.angle * 180) / Math.PI)} ${f(cx)} ${f(cy)})`;
	const fallen = ft.hl > 2;
	const half = (x: number) => Wd * (fallen ? 0.42 + 0.58 * ((x + L) / (2 * L)) : 0.9 + 0.1 * ((x + L) / (2 * L)));
	const n = 14, top: Pt[] = [], bot: Pt[] = [];
	for (let i = 0; i <= n; i++) {
		const x = -L + (2 * L * i) / n, h = half(x);
		top.push(pt(cx + x, cy - h * range(r, 0.94, 1.04)));
		bot.push(pt(cx + x, cy + h * range(r, 0.94, 1.04)));
	}
	const pts: Pt[] = [...top];
	if (fallen) {
		// the break: splinters sticking out past the end
		const hb = half(L);
		for (let k = 1; k < 6; k++) pts.push(pt(cx + L + (k % 2 ? range(r, 6, 13) : range(r, -2, 3)), cy - hb + (2 * hb * k) / 6));
	}
	pts.push(...bot.reverse());
	const outline = `M${pts.map((q) => `${f(q.x)} ${f(q.y)}`).join('L')}Z`;
	const out: Node[] = [];
	const kids: Node[] = [];
	if (fallen) {
		// the crown: branches fanning out toward the top end, forking into twigs, leaves bunched along them so
		// they run together into one ragged mass, and the bare twigs showing through it
		const br: string[] = [], tw: string[] = [], leaves: { x: number; y: number; r: number }[] = [];
		const leaf = (x: number, y: number, k: number) => {
			for (let j = 0; j < k; j++) leaves.push({ x: (x + range(r, -0.4, 0.4) * SQ) / SQ, y: (y + range(r, -0.4, 0.4) * SQ) / SQ, r: range(r, 0.2, 0.36) });
		};
		// the limbs all leave the top third of the trunk, so the crown reads as one tree head, not a fishbone
		const nb = int(r, 7, 9);
		for (let k = 0; k < nb; k++) {
			const s = k % 2 ? 1 : -1;
			const x0 = -L + (0.02 + (0.3 * k) / nb) * 2 * L;
			const a = k < 2 ? range(r, 0.1, 0.4) : range(r, 0.35, 1.2); // the first two carry on past the top
			const len = range(r, 1.3, 2.3) * SQ;
			const sx = cx + x0, sy = cy + s * half(x0) * 0.5;
			const ex = sx - Math.cos(a) * len, ey = sy + s * Math.sin(a) * len;
			const bx = (sx + ex) / 2 + range(r, -6, 6), by = (sy + ey) / 2 + range(r, -6, 6);
			br.push(`M${f(sx)} ${f(sy)}Q${f(bx)} ${f(by)} ${f(ex)} ${f(ey)}`);
			leaf(ex, ey, 6);
			for (let j = 0; j < 3; j++) {
				const u = range(r, 0.4, 0.85);
				const tx = sx + (ex - sx) * u, ty = sy + (ey - sy) * u;
				const ta = a + range(r, -0.9, 0.6), tl = range(r, 0.4, 0.8) * SQ;
				const tex = tx - Math.cos(ta) * tl, tey = ty + s * Math.sin(ta) * tl;
				tw.push(`M${f(tx)} ${f(ty)}L${f(tex)} ${f(tey)}`);
				leaf(tex, tey, 3);
			}
		}
		// the top of the trunk ends in the thickest of it
		leaf(cx - L - 0.4 * SQ, cy, 9);
		const ink = { fill: 'none', 'stroke-linecap': 'round' };
		out.push(g({ transform: rot }, [
			dots(leaves, P.shadow, 2.1, 0.25, 0.32),
			el('path', { ...ink, d: br.join(''), stroke: P.woodDark, 'stroke-width': 7 }),
			el('path', { ...ink, d: br.join(''), stroke: P.wood, 'stroke-width': 3.5 }),
			el('path', { ...ink, d: tw.join(''), stroke: P.woodDark, 'stroke-width': 3 }),
			dots(leaves, '#4c3d1d', 2.1, 0.04, 0.05),
			dots(leaves, '#86703a', 1.85, 0, 0),
			dots(leaves.filter(() => r() < 0.7), '#a48d4b', 0.8, -0.35, -0.38, 0.85),
			// bare twig ends poking through
			el('path', { ...ink, d: tw.join(''), stroke: P.woodDark, 'stroke-width': 1.4, opacity: 0.75 }),
		]));
	}
	kids.push(el('path', { d: outline, fill: P.shadow, transform: 'translate(5 7)' }));
	kids.push(el('path', { d: outline, fill: P.wood, stroke: P.woodDark, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
	// light along the upper side, dark along the lower
	kids.push(el('path', { d: `M${top.map((q) => `${f(q.x)} ${f(q.y + half(q.x - cx) * 0.35)}`).join('L')}`, fill: 'none', stroke: '#a98058', 'stroke-width': f(Wd * 0.35), 'stroke-linecap': 'round', opacity: 0.55 }));
	// bark: long wavy furrows and a few cross cracks
	const bark: string[] = [];
	for (const k of [-0.55, -0.15, 0.25, 0.6]) {
		const seg: string[] = [];
		let x = -L + range(r, 0, 0.15) * L;
		const stop = L - range(r, 0.05, 0.25) * L;
		while (x < stop) {
			const len = range(r, 0.4, 0.9) * SQ;
			const x2 = Math.min(stop, x + len);
			seg.push(`M${f(cx + x)} ${f(cy + k * half(x) + range(r, -1.5, 1.5))}Q${f(cx + (x + x2) / 2)} ${f(cy + k * half(x) + range(r, -3, 3))} ${f(cx + x2)} ${f(cy + k * half(x2))}`);
			x = x2 + range(r, 4, 10);
		}
		bark.push(seg.join(''));
	}
	for (let k = 0; k < (fallen ? 5 : 2); k++) {
		const x = -L + range(r, 0.15, 0.85) * 2 * L, h = half(x);
		bark.push(`M${f(cx + x)} ${f(cy - h * 0.5)}l${f(range(r, -2, 2))} ${f(h * range(r, 0.3, 0.6))}`);
	}
	kids.push(el('path', { d: bark.join(''), fill: 'none', stroke: P.woodDark, 'stroke-width': 1.4, 'stroke-linecap': 'round', opacity: 0.7 }));
	// a knot or two, and moss on the shady side
	const kx = cx + range(r, -0.3, 0.3) * L;
	kids.push(el('ellipse', { cx: f(kx), cy: f(cy + half(kx - cx) * 0.1), rx: f(Wd * 0.28), ry: f(Wd * 0.18), fill: 'none', stroke: P.woodDark, 'stroke-width': 1.5 }));
	const moss: { x: number; y: number; r: number }[] = [];
	for (let k = 0; k < (fallen ? 7 : 2); k++) {
		const x = -L + range(r, 0.1, 0.9) * 2 * L;
		moss.push({ x: (cx + x) / SQ, y: (cy + half(x) * range(r, 0.45, 0.8)) / SQ, r: range(r, 0.06, 0.12) });
	}
	kids.push(dots(moss, P.brush, 2, 0, 0, 0.85));
	if (fallen) {
		// the raw wood at the break
		const hb = half(L);
		kids.push(el('path', { d: `M${f(cx + L - 2)} ${f(cy - hb * 0.8)}L${f(cx + L + 7)} ${f(cy - hb * 0.3)}L${f(cx + L)} ${f(cy + hb * 0.1)}L${f(cx + L + 9)} ${f(cy + hb * 0.6)}`, fill: 'none', stroke: '#d9b98a', 'stroke-width': 3, 'stroke-linejoin': 'round' }));
	} else {
		// sawn ends with their rings
		for (const e of [-1, 1]) {
			const ex = cx + e * (L - half(e * L) * 0.3), h = half(e * L);
			kids.push(el('ellipse', { cx: f(ex), cy: f(cy), rx: f(h * 0.32), ry: f(h * 0.95), fill: '#d9b98a', stroke: P.woodDark, 'stroke-width': 1.5 }));
			kids.push(el('ellipse', { cx: f(ex), cy: f(cy), rx: f(h * 0.13), ry: f(h * 0.42), fill: 'none', stroke: P.woodDark, 'stroke-width': 1 }));
		}
	}
	out.push(g({ transform: rot }, kids));
	return out;
}

export function renderOutdoor(O: Outdoor, o: OutdoorRenderOptions = {}): Node {
	const P = o.palette ?? OUT_LIGHT;
	const r = makeRng(`${O.opts.seed}:outdoor-paint`);
	const PW = O.w * SQ, PH = O.h * SQ;
	const kids: Node[] = [];
	const id = `mo${(makeRng(`${O.opts.seed}:${O.name}`)() * 1e9).toString(36).replace('.', '')}`;
	const pats: Node[] = [];
	const tex = (name: string, uri: string, squares: number) => {
		const pid = `${id}-tx-${name}`, size = squares * SQ;
		pats.push(el('pattern', { id: pid, patternUnits: 'userSpaceOnUse', width: size, height: size }, [el('image', { href: uri, width: size, height: size, preserveAspectRatio: 'none' })]));
		return `url(#${pid})`;
	};
	const op = (x: number) => Math.round(x * (o.paint?.strength ?? 0) * 100) / 100;
	const fills = o.paint ? { grass: tex('grass', o.paint.grass, 6), dirt: tex('dirt', o.paint.dirt, 4), rock: tex('rock', o.paint.rock, 3) } : null;
	if (fills) kids.push(el('defs', {}, pats));

	// the ground: grass, a little patchy
	kids.push(el('rect', { x: 0, y: 0, width: PW, height: PH, fill: P.ground }));
	const patch = makeNoise(fork(r, 'patch'));
	const patches: { x: number; y: number; r: number }[] = [];
	for (let y = 0; y < O.h * 2; y++)
		for (let x = 0; x < O.w * 2; x++) if (patch(x * 0.12, y * 0.12) > 0.56) patches.push({ x: x / 2 + 0.25, y: y / 2 + 0.25, r: range(r, 0.5, 0.8) });
	kids.push(dots(patches, P.ground2, 2, 0, 0, 0.55));
	if (fills) kids.push(el('rect', { x: 0, y: 0, width: PW, height: PH, fill: fills.grass, opacity: op(0.55) }));
	// tufts of grass in the open, so the plain look isn't flat
	const tufts: string[] = [];
	for (let k = 0; k < O.w * O.h * 0.9; k++) {
		const x = r() * O.w, y = r() * O.h;
		const c = O.cells[Math.floor(y) * O.w + Math.floor(x)];
		if (c !== GRASS && c !== BRUSH) continue;
		const px = x * SQ, py = y * SQ;
		tufts.push(`M${f(px - 3)} ${f(py)}l2 -6M${f(px)} ${f(py)}l0 -7M${f(px + 3)} ${f(py)}l-2 -6`);
	}
	kids.push(el('path', { d: tufts.join(''), fill: 'none', stroke: P.ground2, 'stroke-width': 1.3, 'stroke-linecap': 'round', opacity: 0.9 }));

	// the trail goes under the road, so the road's edge runs clean across where it starts
	if (O.trail) kids.push(...drawTrail(O.trail, P, fork(r, 'trail'), fills?.dirt, op(0.5)));

	// the road: a darker edge, the dirt, and two ruts
	const roadD = line(O.road);
	const rd = { d: roadD, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
	kids.push(el('path', { ...rd, stroke: P.verge, 'stroke-width': f((O.roadW + 1.4) * SQ), opacity: 0.6 }));
	kids.push(el('path', { ...rd, stroke: P.roadEdge, 'stroke-width': f((O.roadW + 0.25) * SQ) }));
	kids.push(el('path', { ...rd, stroke: P.road, 'stroke-width': f(O.roadW * SQ) }));
	if (fills) kids.push(el('path', { ...rd, stroke: fills.dirt, 'stroke-width': f(O.roadW * SQ), opacity: op(0.5) }));
	for (const k of [-0.22, 0.22]) {
		const rut = O.road.map((q, i) => {
			const a = O.road[Math.max(0, i - 1)] as Pt, b = O.road[Math.min(O.road.length - 1, i + 1)] as Pt;
			const d = sub(b, a), l = Math.hypot(d.x, d.y) || 1;
			return pt(q.x - (d.y / l) * k * O.roadW, q.y + (d.x / l) * k * O.roadW);
		});
		kids.push(el('path', { ...rd, d: line(rut), stroke: P.rut, 'stroke-width': 5, opacity: 0.8 }));
	}
	// stones in the road
	const pebbles: Node[] = [];
	for (let k = 0; k < 40; k++) {
		const q = O.road[Math.floor(r() * O.road.length)] as Pt;
		const p = add(q, pt(range(r, -0.8, 0.8), range(r, -0.8, 0.8)));
		pebbles.push(el('ellipse', { cx: f(p.x * SQ), cy: f(p.y * SQ), rx: f(range(r, 1.5, 3.5)), ry: f(range(r, 1.2, 2.5)), fill: P.roadEdge, opacity: 0.55 }));
	}
	kids.push(g({}, pebbles));

	// brush: low clumps
	kids.push(dots(O.brush, P.brushDark, 2.3, 0.12, 0.15));
	kids.push(dots(O.brush, P.brush, 1.8, 0, 0));

	// things on the ground
	const fr = fork(r, 'features');
	const under: Node[] = [];
	const over: Node[] = [];
	for (const ft of O.features) {
		const cx = ft.at.x * SQ, cy = ft.at.y * SQ, deg = (ft.angle * 180) / Math.PI;
		const rot = `rotate(${f(deg)} ${f(cx)} ${f(cy)})`;
		const L = ft.hl * SQ, Wd = ft.hw * SQ;
		if (ft.kind === 'log') {
			under.push(...drawLog(ft, P, fr));
		} else if (ft.kind === 'stump') {
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: f(L), fill: '#d9b98a', stroke: P.woodDark, 'stroke-width': 2 }));
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: f(L * 0.55), fill: 'none', stroke: P.woodDark, 'stroke-width': 1, opacity: 0.7 }));
		} else if (ft.kind === 'cart') {
			const boards: string[] = [];
			for (let k = 1; k < 5; k++) boards.push(`M${f(cx - L + (k * L) / 2.5)} ${f(cy - Wd)}V${f(cy + Wd)}`);
			under.push(el('rect', { x: f(cx - L + 5), y: f(cy - Wd + 7), width: f(L * 2), height: f(Wd * 2), fill: P.shadow, transform: rot }));
			under.push(
				g({ transform: rot }, [
					el('path', { d: `M${f(cx + L)} ${f(cy - Wd * 0.35)}l${f(SQ * 0.9)} ${f(-Wd * 0.25)}M${f(cx + L)} ${f(cy + Wd * 0.35)}l${f(SQ * 0.9)} ${f(Wd * 0.25)}`, stroke: P.woodDark, 'stroke-width': 4, 'stroke-linecap': 'round' }),
					el('rect', { x: f(cx - L), y: f(cy - Wd), width: f(L * 2), height: f(Wd * 2), fill: P.wood, stroke: P.woodDark, 'stroke-width': 2.5 }),
					el('path', { d: boards.join(''), stroke: P.woodDark, 'stroke-width': 1.2, opacity: 0.7 }),
					el('rect', { x: f(cx - L * 0.45), y: f(cy + Wd - 4), width: f(L * 0.5), height: 9, rx: 2, fill: P.woodDark }),
					el('circle', { cx: f(cx - L * 0.2), cy: f(cy - Wd - 3), r: f(SQ * 0.32), fill: 'none', stroke: P.woodDark, 'stroke-width': 4 }),
					el('path', { d: `M${f(cx - L * 0.2 - SQ * 0.3)} ${f(cy - Wd - 3)}h${f(SQ * 0.6)}M${f(cx - L * 0.2)} ${f(cy - Wd - 3 - SQ * 0.3)}v${f(SQ * 0.6)}`, stroke: P.woodDark, 'stroke-width': 2 }),
				]),
			);
			// spilled load
			for (let k = 0; k < 4; k++)
				under.push(el('circle', { cx: f(cx + range(fr, -L, L) * 1.2), cy: f(cy + range(fr, -L, L)), r: f(range(fr, 5, 8)), fill: P.wood, stroke: P.woodDark, 'stroke-width': 1.5 }));
		} else if (ft.kind === 'boulder') {
			const d = blob(ft.at, ft.hl, ft.hw, ft.angle, fr, 8);
			over.push(el('path', { d, fill: P.shadow, transform: 'translate(6 8)' }));
			over.push(el('path', { d, fill: P.rock, stroke: P.rockInk, 'stroke-width': 2 }));
			if (fills) over.push(el('path', { d, fill: fills.rock, opacity: op(0.7) }));
			over.push(el('path', { d: blob(add(ft.at, pt(-ft.hl * 0.2, -ft.hw * 0.25)), ft.hl * 0.55, ft.hw * 0.45, ft.angle, fr, 7), fill: P.rockLight, opacity: 0.55 }));
			over.push(el('path', { d: `M${f(cx - L * 0.3)} ${f(cy + Wd * 0.1)}l${f(L * 0.25)} ${f(Wd * 0.3)}l${f(L * 0.3)} ${f(-Wd * 0.1)}`, fill: 'none', stroke: P.rockInk, 'stroke-width': 1.2, opacity: 0.6 }));
		} else if (ft.kind === 'campfire') {
			const stones: Node[] = [];
			for (let k = 0; k < 9; k++) {
				const a = (k / 9) * Math.PI * 2;
				stones.push(el('ellipse', { cx: f(cx + Math.cos(a) * SQ * 0.42), cy: f(cy + Math.sin(a) * SQ * 0.42), rx: 5, ry: 4, fill: P.rock, stroke: P.rockInk, 'stroke-width': 1 }));
			}
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: f(SQ * 1.6), fill: P.fireCore, opacity: 0.12 }));
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: f(SQ * 0.42), fill: '#3a2a1e' }));
			under.push(el('path', { d: `M${f(cx - 11)} ${f(cy - 7)}L${f(cx + 11)} ${f(cy + 7)}M${f(cx - 11)} ${f(cy + 7)}L${f(cx + 11)} ${f(cy - 7)}`, stroke: P.woodDark, 'stroke-width': 5, 'stroke-linecap': 'round' }));
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: 9, fill: P.fire }));
			under.push(el('circle', { cx: f(cx), cy: f(cy), r: 4.5, fill: P.fireCore }));
			under.push(g({}, stones));
			// bedrolls round the fire
			for (let k = 0; k < 3; k++) {
				const a = range(fr, 0, Math.PI * 2), d = SQ * 1.3;
				const bx = cx + Math.cos(a) * d, by = cy + Math.sin(a) * d;
				under.push(el('rect', { x: f(bx - 9), y: f(by - 18), width: 18, height: 36, rx: 6, fill: pick(fr, ['#7a5c4a', '#5f6b4f', '#7b6f5a']), stroke: P.woodDark, 'stroke-width': 1.2, transform: `rotate(${f((a * 180) / Math.PI + 90)} ${f(bx)} ${f(by)})` }));
			}
		} else if (ft.kind === 'waystone') {
			over.push(el('rect', { x: f(cx - L + 4), y: f(cy - Wd + 5), width: f(L * 2), height: f(Wd * 2), rx: 3, fill: P.shadow, transform: rot }));
			over.push(el('rect', { x: f(cx - L), y: f(cy - Wd), width: f(L * 2), height: f(Wd * 2), rx: 3, fill: P.rockLight, stroke: P.rockInk, 'stroke-width': 2, transform: rot }));
			over.push(el('path', { d: `M${f(cx - 4)} ${f(cy)}h8M${f(cx)} ${f(cy - 4)}v8`, stroke: P.rockInk, 'stroke-width': 1.5, transform: rot }));
		}
	}
	kids.push(g({}, under));

	// the woods: shadow cast down and right, a dark rim that runs together, the crowns, and a glint on each
	kids.push(dots(O.trees, P.shadow, 2.1, 0.22, 0.3));
	kids.push(dots(O.trees, P.treeDark, 2.05, 0.05, 0.06));
	kids.push(dots(O.trees, P.tree, 1.8, 0, 0));
	kids.push(dots(O.trees, P.treeLight, 0.6, -0.4, -0.42, 0.75));
	kids.push(g({}, over));

	if (o.grid !== false) {
		const gl: string[] = [];
		for (let x = 1; x < O.w; x++) gl.push(`M${x * SQ} 0V${PH}`);
		for (let y = 1; y < O.h; y++) gl.push(`M0 ${y * SQ}H${PW}`);
		kids.push(el('path', { d: gl.join(''), stroke: P.grid, 'stroke-width': 1, fill: 'none' }));
	}

	if (o.labels !== false) {
		const rad = 15;
		kids.push(
			g(
				{ 'font-family': 'Georgia, serif', 'font-size': 17, 'text-anchor': 'middle', 'font-weight': 'bold' },
				O.spots.map((s) => {
					// beside the thing it marks rather than on it
					const up = s.kind === 'cart' || s.kind === 'camp' || s.kind === 'waystone' || s.kind === 'boulders' ? (s.kind === 'boulders' ? 2.2 : 1.3) : 0;
					const c = pt(s.at.x * SQ, Math.max(0.6, s.at.y - up) * SQ);
					return g({ class: 'mapsmith-badge', 'data-place': s.n - 1 }, [
						el('circle', { class: 'mapsmith-ring', cx: f(c.x), cy: f(c.y), r: rad * 2.2, fill: 'none', stroke: P.badgeInk, 'stroke-width': 3, visibility: 'hidden', 'pointer-events': 'none' }),
						el('circle', { cx: f(c.x), cy: f(c.y), r: rad, fill: P.badge, stroke: P.badgeInk, 'stroke-width': 2 }),
						el('text', { x: f(c.x), y: f(c.y + 6), fill: P.badgeInk }, [String(s.n)]),
					]);
				}),
			),
		);
	}

	if (o.title !== false) {
		const tw = O.name.length * 14.5 + 40;
		kids.push(el('rect', { x: f(PW / 2 - tw / 2), y: 14, width: f(tw), height: 38, rx: 3, fill: P.badge, stroke: P.ink, 'stroke-width': 1.2, opacity: 0.95 }));
		kids.push(el('text', { x: PW / 2, y: 40, 'text-anchor': 'middle', 'font-family': 'Georgia, serif', 'font-size': 20, 'letter-spacing': 1.5, fill: P.label }, [O.name.toUpperCase()]));
		// a scale: two squares of five feet each
		const x0 = 24, y0 = PH - 26, bar: Node[] = [];
		for (let i = 0; i < 2; i++) bar.push(el('rect', { x: x0 + i * SQ * 2, y: y0, width: SQ * 2, height: 7, fill: i % 2 ? P.badge : P.ink, stroke: P.ink, 'stroke-width': 1 }));
		for (let i = 0; i <= 2; i++) bar.push(el('text', { x: x0 + i * SQ * 2, y: y0 - 7, 'text-anchor': 'middle' }, [String(i * 10)]));
		bar.push(el('text', { x: x0 + SQ * 4 + 12, y: y0 + 8 }, ['ft']));
		kids.push(g({ 'font-family': 'Georgia, serif', 'font-size': 15, fill: P.label, stroke: P.badge, 'stroke-width': 3, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, bar));
	}
	kids.push(el('rect', { x: 1, y: 1, width: PW - 2, height: PH - 2, fill: 'none', stroke: P.ink, 'stroke-width': 2 }));
	return el('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${PW} ${PH}`, class: 'mapsmith-svg' }, kids);
}

// ---- for a virtual tabletop ----

/** The edges of the woods as lines along the squares, run together where they meet, in squares from the top left.
 *  An edge along the side of the map is left open, so the woods are not walled off from the border. */
export function woodEdges(O: Outdoor): Pt[][] {
	const isTree = (x: number, y: number) => x >= 0 && y >= 0 && x < O.w && y < O.h && O.cells[y * O.w + x] === TREE;
	const key = (x: number, y: number) => `${x},${y}`;
	// each edge from one corner to the next, walked with the trees on the right
	const next = new Map<string, string[]>();
	const addEdge = (a: [number, number], b: [number, number]) => {
		const k = key(...a);
		next.set(k, [...(next.get(k) ?? []), key(...b)]);
	};
	for (let y = 0; y < O.h; y++)
		for (let x = 0; x < O.w; x++) {
			if (!isTree(x, y)) continue;
			if (y > 0 && !isTree(x, y - 1)) addEdge([x, y], [x + 1, y]);
			if (x < O.w - 1 && !isTree(x + 1, y)) addEdge([x + 1, y], [x + 1, y + 1]);
			if (y < O.h - 1 && !isTree(x, y + 1)) addEdge([x + 1, y + 1], [x, y + 1]);
			if (x > 0 && !isTree(x - 1, y)) addEdge([x, y + 1], [x, y]);
		}
	const into = new Map<string, number>();
	for (const outs of next.values()) for (const b of outs) into.set(b, (into.get(b) ?? 0) + 1);
	const take = (k: string) => {
		const outs = next.get(k);
		if (!outs?.length) return null;
		const b = outs.shift() as string;
		if (!outs.length) next.delete(k);
		into.set(b, (into.get(b) as number) - 1);
		return b;
	};
	const pts = (ks: string[]) => ks.map((k) => {
		const [x, y] = k.split(',').map(Number) as [number, number];
		return pt(x, y);
	});
	const out: Pt[][] = [];
	const walk = (start: string) => {
		const ks = [start];
		let k: string | null = start;
		while ((k = take(k))) {
			ks.push(k);
			if (k === start) break;
		}
		if (ks.length > 1) out.push(straighten(pts(ks)));
	};
	// open runs first, from a corner nothing leads into, then the closed loops
	for (const k of [...next.keys()]) if (!(into.get(k) ?? 0)) while (next.has(k)) walk(k);
	while (next.size) walk(next.keys().next().value as string);
	return out;
}

/** Drops the corners that lie on a straight run. */
function straighten(p: Pt[]): Pt[] {
	if (p.length < 3) return p;
	const out: Pt[] = [p[0] as Pt];
	for (let i = 1; i + 1 < p.length; i++) {
		const a = out[out.length - 1] as Pt, b = p[i] as Pt, c = p[i + 1] as Pt;
		if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) !== 0) out.push(b);
	}
	out.push(p[p.length - 1] as Pt);
	return out;
}

/** The shapes that block sight but stand alone: boulders and the cart. */
export function outdoorObstacles(O: Outdoor): Pt[][] {
	return O.features
		.filter((ft) => ft.kind === 'boulder' || ft.kind === 'cart')
		.map((ft) => {
			// a boulder can hang over the edge of the map; its wall stops at the edge
			const c = corners(ft, ft.kind === 'boulder' ? -0.1 : 0).map((q) => pt(Math.min(O.w, Math.max(0, q.x)), Math.min(O.h, Math.max(0, q.y))));
			return [...c, c[0] as Pt];
		});
}

export function outdoorPalette(dark: boolean): OutdoorPalette {
	return dark ? OUT_DARK : OUT_LIGHT;
}
