// An outdoor battle map: a stretch of country at five feet a square, the size of one encounter. The first kind is
// a road through a wood: the road winds across, the trees close in and draw back, and five to seven numbered spots
// along it each have a line and a hook. In a virtual tabletop the edges of the woods and the big rocks block sight,
// and a campfire gives light. The chasm kind (plateaus split by chasms, crossed by rope bridges) lives in chasm.ts.

import { add, chaikin, dist, pt, sub, type Pt } from './geom';
import { DARK, LIGHT, el, f, g, type Node } from './render';
import { fork, int, makeNoise, makeRng, pick, range, shuffle, type Rng } from './rng';
import { generateChasm, renderChasm, type ChasmData } from './chasm';

export type OutdoorKind = 'road' | 'river' | 'chasm';
export const OUTDOOR_KINDS: OutdoorKind[] = ['road', 'river', 'chasm'];

export interface OutdoorOptions {
	seed: string;
	kind: OutdoorKind;
	name?: string;
}
export const OUTDOOR_DEFAULTS: OutdoorOptions = { seed: 'mapsmith', kind: 'road' };

/** What a square is. Trees block sight; brush and rock are hard going. */
export const GRASS = 0, ROAD = 1, TRAIL = 2, TREE = 3, BRUSH = 4, ROCK = 5, WATER = 6, CHASM = 7;

export type FeatureKind = 'log' | 'cart' | 'boulder' | 'campfire' | 'waystone' | 'stump' | 'boat' | 'cairn' | 'stake' | 'bones' | 'pool';

export interface Feature {
	kind: FeatureKind;
	/** its middle, in squares */
	at: Pt;
	/** half its length and half its width, in squares, along `angle` (radians) */
	hl: number;
	hw: number;
	angle: number;
}

export type SpotKind = 'cart' | 'camp' | 'log' | 'boulders' | 'waystone' | 'hollow' | 'trail' | 'bend' | 'ford' | 'bridge' | 'boat' | 'reeds' | 'span' | 'broken' | 'cairn' | 'descent' | 'pool' | 'bones';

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
	/** a river crossing: the river's middle line top to bottom, its width, how the road crosses it and where */
	river: Pt[] | null;
	riverW: number;
	crossing: 'bridge' | 'ford' | null;
	crossAt: Pt | null;
	reeds: { x: number; y: number; r: number }[];
	/** plateaus and the bridges between them, on a chasm map */
	chasm?: ChasmData;
}

/** Pixels a square in the drawing. */
export const SQ = 40;
export const W = 36, H = 24;

const ROAD_NAMES = ['Old', "King's", 'Low', 'Salt', "Drover's", "Pilgrim's", 'Long', 'Mill', 'Hollow', "Tinker's", 'Grey', 'North'];
const RIVER_NAMES = ['Wend', 'Swale', 'Hollin', 'Tarrow', 'Lissen', 'Maddow', 'Brenna', 'Withy', 'Sorrel', 'Eddle', 'Rushmere', 'Coldwater'];
const WOOD_NAMES = ['Ash', 'Thorn', 'Elder', 'Raven', 'Hart', 'Wolf', 'Bramble', 'Oak', 'Yew', 'Briar', 'Fern', 'Moss'];

export interface SpotText {
	names: string[];
	label: string;
	lines: string[];
	hooks: string[];
}

const TEXT: Partial<Record<SpotKind, SpotText>> = {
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
	ford: {
		names: ['The ford', 'The shallows', 'The stepping stones'],
		label: 'Ford',
		lines: [
			'The road runs down into the river and out the far side. The water is knee deep and quick over the stones.',
			'A line of flat stones across the shallows, slick with weed. A cart can cross here; a man in armour should take care.',
			'The river spreads wide and shallow here, the road a pale stripe under the water.',
		],
		hooks: [
			'The river is up after rain in the hills. Halfway across it reaches the waist, and the current pulls.',
			'Something lives under the stones of the ford and takes a toll from anyone who crosses alone.',
			'Two riders wait on the far bank, and they are in no hurry to let the party out of the water.',
		],
	},
	bridge: {
		names: ['The old bridge', 'The plank bridge', 'The toll bridge'],
		label: 'Bridge',
		lines: [
			'A timber bridge on stone piers, its rails worn smooth by hands. One plank near the middle is new.',
			'A narrow bridge of planks over fast water, wide enough for one cart at a time.',
			'A bridge with a toll box nailed to the rail, its lid forced open.',
		],
		hooks: [
			'The new plank is sawn nearly through underneath. Whoever did it is watching from the reeds.',
			'The toll-keeper has not been seen for a week, and someone has been sleeping under the bridge.',
			'Fishermen say a body went off this bridge three nights ago and never came up downstream.',
		],
	},
	boat: {
		names: ['The rowboat', 'The beached skiff', 'The ferryman\'s boat'],
		label: 'Boat',
		lines: [
			'A rowboat pulled up on the bank, oars shipped, a coil of wet rope in the bottom.',
			'A skiff run up on the mud, half full of rainwater.',
			'A flat boat on the bank, the rope that tied it cut through.',
		],
		hooks: [
			'There is a bundle under the seat wrapped in oilcloth, and it is heavy.',
			'Its owner is in the reeds downstream, face down, and has not been there long.',
			'It is the only way downstream that does not pass the bridge-guards at dusk.',
		],
	},
	reeds: {
		names: ['The reed bed', 'The rushes', 'The sedge'],
		label: 'Reeds',
		lines: [
			'Reeds taller than a man along the bank, thick enough to hide a boat.',
			'A bed of rushes where the bank goes soft, loud with frogs until something comes near.',
			'Bulrushes and mud, and a path flattened through them to the water.',
		],
		hooks: [
			'Someone in the reeds is breathing through a hollow stem.',
			'Eels as long as a man feed here at dusk, and the frogs fall silent first.',
			'A heron stands here every day. Today there is a crossbow bolt in the mud where it stood.',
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

/** The river's middle line, top to bottom, in squares. */
function riverLine(r: Rng): Pt[] {
	const x0 = range(r, W * 0.4, W * 0.6);
	const amp = range(r, 2, 3.2), freq = range(r, 0.14, 0.24), ph = r() * Math.PI * 2;
	const drift = range(r, -0.15, 0.15);
	const n = makeNoise(fork(r, 'bends'));
	const out: Pt[] = [];
	for (let y = -2; y <= H + 2; y += 1) out.push(pt(x0 + drift * (y - H / 2) + amp * Math.sin(y * freq + ph) + (n(y * 0.15, 5.1) - 0.5) * 2.5, y));
	return chaikin(out, 2);
}

/** The point on a line nearest y, by y alone (the river runs top to bottom). */
function atY(line: Pt[], y: number): Pt {
	for (let i = 0; i + 1 < line.length; i++) {
		const a = line[i] as Pt, b = line[i + 1] as Pt;
		if (a.y <= y && b.y >= y) {
			const t = b.y === a.y ? 0 : (y - a.y) / (b.y - a.y);
			return pt(a.x + (b.x - a.x) * t, y);
		}
	}
	return line[line.length - 1] as Pt;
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
	if (opts.kind === 'chasm') return generateChasm(opts);
	const r = makeRng(`${opts.seed}:outdoor:${opts.kind}`);
	const isRiver = opts.kind === 'river';
	let name = isRiver ? '' : opts.name ?? `The ${pick(fork(r, 'name'), ROAD_NAMES)} Road through ${pick(fork(r, 'wood'), WOOD_NAMES)}wood`;
	const road = roadLine(fork(r, 'line'));
	const roadW = range(r, 2, 2.6);
	const cells = new Uint8Array(W * H);
	const mid = (x: number, y: number) => pt(x + 0.5, y + 0.5);

	// a river crossing: the river runs top to bottom and the road crosses it once, by a bridge or a ford
	let river: Pt[] | null = null, riverW = 0, crossing: 'bridge' | 'ford' | null = null, crossAt: Pt | null = null;
	if (isRiver) {
		const rr = fork(r, 'river');
		river = riverLine(rr);
		riverW = range(rr, 3, 4.5);
		crossing = rr() < 0.5 ? 'bridge' : 'ford';
		let bd = Infinity;
		for (const q of road) {
			if (q.x < 4 || q.x > W - 4) continue;
			const d = nearLine(q, river);
			if (d < bd) [crossAt, bd] = [q, d];
		}
		const nr = fork(r, 'name'), rv = pick(nr, RIVER_NAMES);
		name = opts.name ?? (crossing === 'bridge' ? `The ${pick(nr, ROAD_NAMES)} Bridge on the ${rv}` : `${pick(nr, WOOD_NAMES)}ford on the ${rv}`);
	}

	// how far each square is from the road, and from the river
	const off = new Float32Array(W * H);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) off[idx(x, y)] = nearLine(mid(x, y), road);
	const roff = new Float32Array(W * H).fill(99);
	if (river) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) roff[idx(x, y)] = nearLine(mid(x, y), river);
	const bankOf = (i: number) => (roff[i] as number) - riverW / 2; // below 0 is in the water
	// moves a point along x away from the river until it stands on dry ground this far from the middle
	const dry = (p: Pt, need: number) => {
		if (!river) return p;
		let q = p;
		for (let k = 0; k < 60 && nearLine(q, river) < need; k++) {
			const rx = atY(river, q.y).x;
			q = pt(Math.max(1.5, Math.min(W - 1.5, q.x + (q.x >= rx ? 0.3 : -0.3))), q.y);
		}
		return q;
	};

	// the order the spots go along the road, and where each one stands
	const sr = fork(r, 'spots');
	let picked: SpotKind[], order: SpotKind[];
	const slots = new Map<SpotKind, number>();
	if (!crossAt || !crossing) {
		const kinds = shuffle(sr, ['cart', 'log', 'boulders', 'waystone', 'hollow', 'trail', 'bend'] as SpotKind[]);
		const count = int(sr, 5, 7);
		picked = ['camp', ...kinds.slice(0, count - 1)];
		// spread them across the map: each gets a slice of the road from left to right
		// the fallen oak's crown spreads past its slice, so it is not laid next to the cart or the camp (the cart above all)
		const apart = (o: SpotKind[], k: SpotKind) => !o.includes('log') || !o.includes(k) || Math.abs(o.indexOf('log') - o.indexOf(k)) > 1;
		order = shuffle(sr, picked.slice());
		for (let t = 0; t < 60 && !(apart(order, 'cart') && (t >= 30 || apart(order, 'camp'))); t++) order = shuffle(sr, picked.slice());
		const n = order.length;
		const slot = (i: number) => 3 + ((i + 0.5 + range(sr, -0.2, 0.2)) * (W - 6)) / n;
		order.forEach((k, i) => slots.set(k, slot(i)));
	} else {
		// the crossing is always one; the boat and the reeds stand on the banks, the rest along the road on either side
		const pool = shuffle(sr, ['boat', 'reeds', 'cart', 'waystone', 'boulders', 'trail', 'hollow'] as SpotKind[]);
		picked = ['camp', crossing, ...pool.slice(0, int(sr, 5, 7) - 2)];
		const along = shuffle(sr, picked.filter((k) => k !== crossing && k !== 'boat' && k !== 'reeds'));
		order = along;
		const gap = riverW / 2 + 2.5, cx = crossAt.x;
		const L1 = Math.max(0, cx - gap - 3), L2 = Math.max(0, W - 3 - cx - gap);
		along.forEach((k, i) => {
			const t = ((i + 0.5 + range(sr, -0.2, 0.2)) * (L1 + L2)) / along.length;
			slots.set(k, t < L1 ? 3 + t : cx + gap + (t - L1));
		});
		slots.set(crossing, cx);
	}
	const side = new Map<SpotKind, number>(order.map((k) => [k, sr() < 0.5 ? -1 : 1]));
	const roadAt = (k: SpotKind) => atX(road, slots.get(k) as number);
	const offRoad = (k: SpotKind, d: number) => {
		const p = roadAt(k);
		let s = side.get(k) as number;
		// on a river map, a spot with no room on its side of the road goes to the other side, not under the title or off the edge
		if (isRiver && (p.y + s * d < 3.5 || p.y + s * d > H - 3.5)) side.set(k, (s = -s));
		return pt(p.x, Math.max(1.5, Math.min(H - 1.5, p.y + s * d)));
	};

	// clearings the woods keep out of: round the camp and the boulders; the bend has trees close in instead
	const clear: { at: Pt; r: number }[] = [];
	const campAt = dry(offRoad('camp', roadW / 2 + range(sr, 3.5, 5)), riverW / 2 + 3.2);
	clear.push({ at: campAt, r: 4.2 });
	const bouldersAt = picked.includes('boulders') ? dry(offRoad('boulders', roadW / 2 + range(sr, 2.5, 4)), riverW / 2 + 3) : null;
	if (bouldersAt) clear.push({ at: bouldersAt, r: 3 });
	// the boat and the reeds on the banks, up and down the river from the crossing: the boat where there is more room
	const bankSpots = new Map<SpotKind, Pt>();
	if (river && crossAt) {
		const rv = river, cy = crossAt.y;
		const dir = cy < H / 2 ? 1 : -1;
		const room = (d: number) => (d > 0 ? H - 1.5 - cy : cy - 1.5);
		const boatD = range(sr, 4.5, Math.min(7.5, room(dir)));
		const bank = sr() < 0.5 ? -1 : 1;
		const onBank = (y: number, s: number, o: number) => {
			const c = atY(rv, y);
			return pt(c.x + s * (riverW / 2 + o), y);
		};
		if (picked.includes('boat')) bankSpots.set('boat', onBank(cy + dir * boatD, bank, -0.15));
		if (picked.includes('reeds')) {
			const y = room(-dir) >= 5.5 ? cy - dir * range(sr, 3.8, Math.min(7, room(-dir))) : cy + dir * Math.min(room(dir), boatD + 3);
			bankSpots.set('reeds', onBank(y, -bank, 0.5));
		}
		for (const p of bankSpots.values()) clear.push({ at: p, r: 2.6 });
	}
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
			if (river) v += Math.max(0, 1 - bankOf(i) / 5) * -0.18;
			if (bendAt && Math.abs(q.x - bendAt.x) < 4) v += 0.4 * (1 - Math.abs(q.x - bendAt.x) / 4);
			wood[i] = v;
		}
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const i = idx(x, y);
			const near = (off[i] as number) - roadW / 2;
			const atBend = !!bendAt && Math.abs(x + 0.5 - bendAt.x) < 3.2;
			if (near < 0) cells[i] = ROAD;
			else if (bankOf(i) < 0) cells[i] = WATER;
			else if (bankOf(i) < 1) cells[i] = GRASS; // the bank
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
				if (c === ROAD || c === WATER) continue;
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
				else if (c !== TREE && n >= 6 && bankOf(i) >= 1 && (off[i] as number) - roadW / 2 > (bendAt && Math.abs(x + 0.5 - bendAt.x) < 3.2 ? 0.4 : 1.2)) next[i] = TREE;
			}
		cells.set(next);
	}

	// a trail off the road into the trees, to the top or bottom edge
	let trail: Pt[] | null = null;
	if (picked.includes('trail')) {
		const tr = fork(r, 'trail');
		const s = roadAt('trail'), dir = side.get('trail') as number;
		let end = pt(s.x + range(tr, -6, 6), dir < 0 ? -1 : H + 1);
		// by a river the trail keeps to its own bank
		if (river && crossAt) {
			const rx = atY(river, Math.max(0, Math.min(H, end.y))).x, lim = riverW / 2 + 2.5;
			end = pt(Math.max(1, Math.min(W - 1, s.x > crossAt.x ? Math.max(end.x, rx + lim) : Math.min(end.x, rx - lim))), end.y);
		}
		const pts: Pt[] = [];
		for (let k = 0; k <= 8; k++) {
			const t = k / 8;
			const q = pt(s.x + (end.x - s.x) * t + (k && k < 8 ? range(tr, -1.2, 1.2) : 0), s.y + (end.y - s.y) * t);
			pts.push(k ? dry(q, riverW / 2 + 1.5) : q);
		}
		trail = chaikin(pts, 2);
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				const i = idx(x, y);
				if (cells[i] !== ROAD && cells[i] !== WATER && nearLine(mid(x, y), trail) < 0.75) cells[i] = TRAIL;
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
		const p = dry(offRoad('cart', roadW / 2 - 0.2), riverW / 2 + 1.8);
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
		const p = dry(offRoad('waystone', roadW / 2 + 0.6), riverW / 2 + 1.2);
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
	if (crossAt && crossing) spotAt.set(crossing, crossAt);
	const boatAt = bankSpots.get('boat');
	if (boatAt && river) {
		// pulled up on the bank, its bow on the mud, lying along the flow and turned a little toward the land
		const a = atY(river, boatAt.y + 0.5), b = atY(river, boatAt.y - 0.5);
		const toLand = boatAt.x > atY(river, boatAt.y).x ? 1 : -1;
		features.push({ kind: 'boat', at: boatAt, hl: 0.95, hw: 0.4, angle: Math.atan2(a.y - b.y, a.x - b.x) - toLand * range(fr, 0.25, 0.5) });
		spotAt.set('boat', boatAt);
	}
	// reeds: clumps here and there along both banks, and a thick bed at its spot
	const reeds: Outdoor['reeds'] = [];
	if (river) {
		const rd = fork(r, 'reeds');
		const runs = makeNoise(fork(rd, 'runs'));
		for (let y = -0.5; y < H + 0.5; y += 0.3) {
			const c = atY(river, y);
			for (const s of [-1, 1]) if (runs(y * 0.22, s * 4.4 + 9) > 0.6 && rd() < 0.75) reeds.push({ x: c.x + s * (riverW / 2 + range(rd, -0.25, 0.3)), y: y + range(rd, -0.15, 0.15), r: range(rd, 0.28, 0.45) });
		}
		const bed = bankSpots.get('reeds');
		if (bed) {
			for (let k = 0; k < 34; k++) {
				const a = rd() * Math.PI * 2, d = Math.sqrt(rd());
				reeds.push({ x: bed.x + Math.cos(a) * d * 1.1, y: bed.y + Math.sin(a) * d * 1.8, r: range(rd, 0.3, 0.5) });
			}
			spotAt.set('reeds', bed);
		}
		for (let i = reeds.length - 1; i >= 0; i--) {
			const q = reeds[i] as Outdoor['reeds'][number];
			if (nearLine(pt(q.x, q.y), road) < roadW / 2 + 0.7 || (boatAt && dist(pt(q.x, q.y), boatAt) < 1.4)) reeds.splice(i, 1);
		}
	}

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
	const open = [{ at: campAt, r: 2.6 }, ...(bouldersAt ? [{ at: bouldersAt, r: 2.6 }] : []), ...[...bankSpots.values()].map((at) => ({ at, r: 1.8 }))];
	for (let i = trees.length - 1; i >= 0; i--) {
		const t = trees[i] as Outdoor['trees'][number];
		if (open.some((c) => dist(pt(t.x, t.y), c.at) < c.r + t.r * 0.9)) trees.splice(i, 1);
		else if (river && nearLine(pt(t.x, t.y), river) < riverW / 2 + 0.6) trees.splice(i, 1);
	}
	for (let i = brush.length - 1; i >= 0; i--) {
		const t = brush[i] as Outdoor['brush'][number];
		if (open.some((c) => dist(pt(t.x, t.y), c.at) < c.r)) brush.splice(i, 1);
	}
	const hollow = spotAt.get('hollow');
	if (hollow) trees.push({ x: hollow.x, y: hollow.y, r: 1.35 });
	// big trees first, so the small ones sit on top and the canopy has depth
	trees.sort((a, b) => b.r - a.r);

	// reeds are hard going, like brush (marked now, so the brush clumps aren't drawn on them)
	for (const q of reeds) {
		const x = Math.floor(q.x), y = Math.floor(q.y);
		if (x >= 0 && y >= 0 && x < W && y < H && cells[idx(x, y)] === GRASS) cells[idx(x, y)] = BRUSH;
	}

	const tx = fork(r, 'text');
	const spots: Spot[] = picked
		.map((k) => ({ k, at: spotAt.get(k) as Pt }))
		.filter((s) => !!s.at)
		.sort((a, b) => a.at.x - b.at.x)
		.map((s, i) => {
			const t = TEXT[s.k] as SpotText;
			return { n: i + 1, kind: s.k, name: pick(tx, t.names), label: t.label, line: pick(tx, t.lines), hook: pick(tx, t.hooks), at: s.at };
		});

	return { opts, name, w: W, h: H, cells, road, roadW, trail, trees, brush, features, spots, river, riverW, crossing, crossAt, reeds };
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
	water: string;
	waterDeep: string;
	waterLight: string;
	waterEdge: string;
	bank: string;
	reed: string;
	reedDark: string;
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
	water: '#6f9fb0',
	waterDeep: '#4a7d96',
	waterLight: '#e4f1f2',
	waterEdge: '#55603a',
	bank: '#a39a6a',
	reed: '#9aa85a',
	reedDark: '#5f6e33',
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
	water: '#2f5263',
	waterDeep: '#203d4d',
	waterLight: '#8fb2bd',
	waterEdge: '#222a18',
	bank: '#55503a',
	reed: '#56642f',
	reedDark: '#343f1e',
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

export function blob(c: { x: number; y: number }, rx: number, ry: number, angle: number, r: Rng, bumps = 9): string {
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
export function dots(list: { x: number; y: number; r: number }[], color: string, k: number, dx: number, dy: number, op = 1): Node {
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

/** The normal of a line at each point, pointing left of the way it runs (for a river running down, toward +x is -n). */
function normals(c: Pt[]): Pt[] {
	return c.map((_, i) => {
		const a = c[Math.max(0, i - 1)] as Pt, b = c[Math.min(c.length - 1, i + 1)] as Pt;
		const d = sub(b, a), l = Math.hypot(d.x, d.y) || 1;
		return pt(-d.y / l, d.x / l);
	});
}

/** A band along a line, its half width on each side given point by point: a closed path. */
function ribbon(c: Pt[], half: (i: number, side: number) => number): string {
	const n = normals(c), L: Pt[] = [], R: Pt[] = [];
	c.forEach((q, i) => {
		const m = n[i] as Pt;
		L.push(pt(q.x + m.x * half(i, 1), q.y + m.y * half(i, 1)));
		R.push(pt(q.x - m.x * half(i, -1), q.y - m.y * half(i, -1)));
	});
	return `M${[...L, ...R.reverse()].map((q) => `${f(q.x * SQ)} ${f(q.y * SQ)}`).join('L')}Z`;
}

/** A line moved sideways by k squares. */
function offsetLine(c: Pt[], k: (i: number) => number): Pt[] {
	const n = normals(c);
	return c.map((q, i) => pt(q.x + (n[i] as Pt).x * k(i), q.y + (n[i] as Pt).y * k(i)));
}

/** The river: a soft grassy margin, a mud bank, a dark lip, the water paler at the sides and deeper down the
 *  middle, long streaks along the flow, glints, and rocks with foam on their upstream side. */
function drawRiver(O: Outdoor, P: OutdoorPalette, r: Rng): Node[] {
	const c = O.river as Pt[], hw = O.riverW / 2;
	const wob = makeNoise(fork(r, 'banks'));
	const edge = (i: number, s: number) => hw + (wob(i * 0.07, s * 3.3) - 0.5) * 0.6;
	const out: Node[] = [];
	out.push(el('path', { d: ribbon(c, (i, s) => edge(i, s) + 1.0 + (wob(i * 0.11, s * 7.1) - 0.5) * 0.7), fill: P.verge, opacity: 0.55 }));
	out.push(el('path', { d: ribbon(c, (i, s) => edge(i, s) + 0.45 + (wob(i * 0.15, s * 5.9) - 0.5) * 0.45), fill: P.bank }));
	// pebbles and wet patches on the mud
	const mud: Node[] = [];
	for (let k = 0; k < c.length * 0.5; k++) {
		const i = Math.floor(r() * c.length), s = r() < 0.5 ? -1 : 1, q = c[i] as Pt, m = normals(c.slice(Math.max(0, i - 1), i + 2))[1] ?? pt(1, 0);
		const d = edge(i, s) + range(r, 0.05, 0.45);
		mud.push(el('ellipse', { cx: f((q.x + m.x * d * s) * SQ), cy: f((q.y + m.y * d * s) * SQ), rx: f(range(r, 1.5, 3.2)), ry: f(range(r, 1.2, 2.4)), fill: P.roadEdge, opacity: 0.5 }));
	}
	out.push(g({}, mud));
	out.push(el('path', { d: ribbon(c, (i, s) => edge(i, s) + 0.1), fill: P.waterEdge, opacity: 0.85 }));
	out.push(el('path', { d: ribbon(c, edge), fill: P.water }));
	out.push(el('path', { d: ribbon(c, (i, s) => edge(i, s) * 0.62 + (wob(i * 0.05, s * 9.7) - 0.5) * 0.5), fill: P.waterDeep, opacity: 0.45 }));
	out.push(el('path', { d: ribbon(c, (i, s) => edge(i, s) * 0.32 + (wob(i * 0.06, s * 11.3) - 0.5) * 0.4), fill: P.waterDeep, opacity: 0.45 }));
	// a pale line of shallows just inside each edge
	for (const s of [-1, 1])
		out.push(el('path', { d: line(offsetLine(c, (i) => s * (edge(i, -s) - 0.18))), fill: 'none', stroke: P.waterLight, 'stroke-width': 2, opacity: 0.35, 'stroke-linejoin': 'round' }));
	// streaks along the flow
	const streaks: Node[] = [];
	for (let k = 0; k < 9; k++) {
		const u = range(r, -0.75, 0.75);
		const a = Math.floor(r() * (c.length - 30)), b = a + int(r, 18, 34);
		const seg = offsetLine(c, (i) => u * edge(i, u < 0 ? 1 : -1)).slice(a, b);
		streaks.push(el('path', { d: line(seg), fill: 'none', stroke: P.waterLight, 'stroke-width': f(range(r, 1.2, 2.2)), 'stroke-linecap': 'round', 'stroke-dasharray': `${f(range(r, 14, 34))} ${f(range(r, 18, 40))}`, opacity: f(range(r, 0.3, 0.55)) }));
	}
	out.push(g({}, streaks));
	// rocks in the stream, foam on the upstream side, and a wake below
	const rocks: Node[] = [];
	const nRocks = int(r, 5, 9);
	for (let k = 0, tries = 0; k < nRocks && tries < 80; tries++) {
		const i = Math.floor(r() * c.length), q = c[i] as Pt, u = range(r, -0.8, 0.8);
		const p = offsetLine([c[Math.max(0, i - 1)] as Pt, q, c[Math.min(c.length - 1, i + 1)] as Pt], () => u * hw)[1] as Pt;
		if (p.y < 0.5 || p.y > O.h - 0.5 || nearLine(p, O.road) < O.roadW / 2 + 1.4) continue;
		k++;
		const x = p.x * SQ, y = p.y * SQ, rx = range(r, 4, 9), ry = rx * range(r, 0.6, 0.85);
		rocks.push(el('path', { d: `M${f(x - rx * 0.7)} ${f(y + ry)}Q${f(x)} ${f(y + ry * 3.2)} ${f(x + rx * 0.7)} ${f(y + ry)}`, fill: 'none', stroke: P.waterLight, 'stroke-width': 1.3, opacity: 0.45 }));
		rocks.push(el('ellipse', { cx: f(x), cy: f(y), rx: f(rx), ry: f(ry), fill: P.rock, stroke: P.rockInk, 'stroke-width': 1.2 }));
		rocks.push(el('ellipse', { cx: f(x - rx * 0.25), cy: f(y - ry * 0.3), rx: f(rx * 0.45), ry: f(ry * 0.35), fill: P.rockLight, opacity: 0.6 }));
		rocks.push(el('path', { d: `M${f(x - rx - 2)} ${f(y)}Q${f(x)} ${f(y - ry - 7)} ${f(x + rx + 2)} ${f(y)}`, fill: 'none', stroke: P.waterLight, 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0.8 }));
	}
	out.push(g({}, rocks));
	return out;
}

/** Reeds on the banks: a dark clump, blades fanning out, and a few brown heads. */
function drawReeds(list: Outdoor['reeds'], P: OutdoorPalette, r: Rng): Node[] {
	if (!list.length) return [];
	// the wind lays them all one way, more or less, so a bed reads as one stand and not a scatter of stars
	const lean = range(r, 0, Math.PI * 2), sway = makeNoise(fork(r, 'sway'));
	const dark: string[] = [], light: string[] = [], heads: string[] = [];
	for (const q of list) {
		const x = q.x * SQ, y = q.y * SQ, n = int(r, 9, 14);
		const a0 = lean + (sway(q.x * 0.3, q.y * 0.3) - 0.5) * 1.6;
		for (let k = 0; k < n; k++) {
			const bx = x + range(r, -0.5, 0.5) * q.r * SQ, by = y + range(r, -0.5, 0.5) * q.r * SQ;
			const a = a0 + range(r, -0.7, 0.7), l = q.r * SQ * range(r, 0.8, 1.6), bend = range(r, -0.35, 0.35);
			const d = `M${f(bx)} ${f(by)}Q${f(bx + Math.cos(a + bend) * l * 0.55)} ${f(by + Math.sin(a + bend) * l * 0.55)} ${f(bx + Math.cos(a) * l)} ${f(by + Math.sin(a) * l)}`;
			(k % 3 ? light : dark).push(d);
			if (k === 0 && r() < 0.35) heads.push(`M${f(bx + Math.cos(a) * l * 0.7)} ${f(by + Math.sin(a) * l * 0.7)}L${f(bx + Math.cos(a) * l * 0.95)} ${f(by + Math.sin(a) * l * 0.95)}`);
		}
	}
	const ink = { fill: 'none', 'stroke-linecap': 'round' };
	return [
		dots(list, P.shadow, 1.2, 0.2, 0.25, 0.7),
		dots(list, P.reedDark, 1.0, 0, 0, 0.9),
		el('path', { ...ink, d: dark.join(''), stroke: P.reedDark, 'stroke-width': 1.8 }),
		el('path', { ...ink, d: light.join(''), stroke: P.reed, 'stroke-width': 1.3 }),
		el('path', { ...ink, d: heads.join(''), stroke: '#5a3d22', 'stroke-width': 3.2 }),
	];
}

/** Where the road meets the water, from the crossing out each way along the road: how far until dry ground. */
function span(O: Outdoor): { a: number; b: number; angle: number } {
	const c = O.crossAt as Pt, rv = O.river as Pt[];
	const p0 = atX(O.road, c.x - 0.5), p1 = atX(O.road, c.x + 0.5);
	const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
	const go = (s: number) => {
		let t = 0;
		while (t < 8 && nearLine(pt(c.x + Math.cos(angle) * t * s, c.y + Math.sin(angle) * t * s), rv) < O.riverW / 2 + 0.35) t += 0.1;
		return t;
	};
	return { a: go(-1), b: go(1), angle };
}

/** A timber bridge on stone piers, along the road: its shadow on the water, planks with one new one, rails and posts. */
function drawBridge(O: Outdoor, P: OutdoorPalette, r: Rng): Node[] {
	const { a, b, angle } = span(O);
	const c = O.crossAt as Pt;
	const mid = (b - a) / 2;
	const cx = (c.x + Math.cos(angle) * mid) * SQ, cy = (c.y + Math.sin(angle) * mid) * SQ;
	const L = ((a + b) / 2 + 0.7) * SQ, Wd = Math.min(O.roadW / 2, 1.1) * SQ;
	const rot = `rotate(${f((angle * 180) / Math.PI)} ${f(cx)} ${f(cy)})`;
	const kids: Node[] = [];
	kids.push(el('rect', { x: f(cx - L + 6), y: f(cy - Wd + 10), width: f(L * 2), height: f(Wd * 2), fill: P.shadow }));
	// piers: stone footings showing past the deck, with foam on the upstream side
	const piers = [-0.45, 0, 0.45].map((k) => k * ((a + b) / 2) * SQ);
	for (const px of piers) {
		kids.push(el('path', { d: `M${f(cx + px - 9)} ${f(cy - Wd - 9)}q9 -9 18 0`, fill: 'none', stroke: P.waterLight, 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: 0.8 }));
		kids.push(el('rect', { x: f(cx + px - 8), y: f(cy - Wd - 7), width: 16, height: f(Wd * 2 + 14), rx: 5, fill: P.rock, stroke: P.rockInk, 'stroke-width': 1.5 }));
	}
	// the deck and its planks, across the way
	kids.push(el('rect', { x: f(cx - L), y: f(cy - Wd), width: f(L * 2), height: f(Wd * 2), fill: P.wood, stroke: P.woodDark, 'stroke-width': 2.5 }));
	const planks: string[] = [], step = 10;
	const fresh = Math.floor(range(r, 0.35, 0.65) * ((2 * L) / step));
	for (let k = 1, x = cx - L + step; x < cx + L - 2; k++, x += step) {
		planks.push(`M${f(x)} ${f(cy - Wd)}V${f(cy + Wd)}`);
		if (k === fresh) kids.push(el('rect', { x: f(x), y: f(cy - Wd + 1), width: step, height: f(Wd * 2 - 2), fill: '#d2b07c' }));
		else if (r() < 0.25) kids.push(el('rect', { x: f(x), y: f(cy - Wd + 1), width: step, height: f(Wd * 2 - 2), fill: r() < 0.5 ? '#9c7550' : '#7a5838', opacity: 0.7 }));
	}
	kids.push(el('path', { d: planks.join(''), stroke: P.woodDark, 'stroke-width': 1.3, opacity: 0.75 }));
	// nail heads at the joists
	const nails: string[] = [];
	for (let x = cx - L + step / 2; x < cx + L; x += step) for (const s of [-0.55, 0.55]) nails.push(`M${f(x)} ${f(cy + s * Wd)}h0.1`);
	kids.push(el('path', { d: nails.join(''), stroke: P.woodDark, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.6 }));
	// rails along both sides, standing a little outside the deck on posts, and casting a shadow across it
	for (const s of [-1, 1]) {
		const y = cy + s * (Wd + 2);
		kids.push(el('path', { d: `M${f(cx - L + 6)} ${f(y + 7)}H${f(cx + L - 6)}`, stroke: P.shadow, 'stroke-width': 6 }));
		const posts: Node[] = [];
		const n = Math.max(2, Math.round((2 * L - 12) / (SQ * 0.8)));
		for (let k = 0; k <= n; k++) {
			const px = cx - L + 6 + (k * (2 * L - 12)) / n;
			posts.push(el('rect', { x: f(px - 5), y: f(y - 5), width: 10, height: 10, rx: 1.5, fill: P.woodDark }));
		}
		kids.push(g({}, posts));
		kids.push(el('path', { d: `M${f(cx - L + 6)} ${f(y)}H${f(cx + L - 6)}`, stroke: P.woodDark, 'stroke-width': 8, 'stroke-linecap': 'round' }));
		kids.push(el('path', { d: `M${f(cx - L + 6)} ${f(y - 1)}H${f(cx + L - 6)}`, stroke: '#b48c5f', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
	}
	// stone footings at each end where it meets the bank
	for (const e of [-1, 1]) {
		const blocks: Node[] = [];
		for (let k = 0; k < 4; k++) {
			const by = cy - Wd - 6 + (k * (2 * Wd + 12)) / 4;
			blocks.push(el('rect', { x: f(cx + e * L - (e > 0 ? 0 : 12)), y: f(by + 1), width: 12, height: f((2 * Wd + 12) / 4 - 2), rx: 2, fill: P.rockLight, stroke: P.rockInk, 'stroke-width': 1.2 }));
		}
		kids.push(g({}, blocks));
	}
	return [g({ transform: rot }, kids)];
}

/** A ford: the river running over the road (drawn through a mask the shape of the road), stepping stones along the
 *  upstream edge, and foam where the water spills off the downstream side. */
function drawFord(O: Outdoor, P: OutdoorPalette, r: Rng, maskId: string): Node[] {
	const c = O.river as Pt[], hw = O.riverW / 2;
	const out: Node[] = [];
	out.push(g({ mask: `url(#${maskId})` }, [
		el('path', { d: ribbon(c, () => hw + 0.45), fill: P.bank, opacity: 0.45 }),
		el('path', { d: ribbon(c, () => hw - 0.1), fill: P.water, opacity: 0.45 }),
		el('path', { d: ribbon(c, () => hw * 0.85), fill: P.water, opacity: 0.35 }),
		el('path', { d: ribbon(c, () => hw * 0.45), fill: P.waterDeep, opacity: 0.25 }),
		...[-0.5, -0.15, 0.2, 0.55].map((u) => el('path', { d: line(offsetLine(c, () => u * hw)), fill: 'none', stroke: P.waterLight, 'stroke-width': 1.4, 'stroke-dasharray': '16 22', opacity: 0.45 })),
	]));
	const { a, b, angle } = span(O);
	const x0 = O.crossAt as Pt, n = pt(-Math.sin(angle), Math.cos(angle)); // n points downstream
	const stones: Node[] = [], foam: string[] = [];
	for (let t = -a + 0.35; t < b - 0.3; t += range(r, 0.62, 0.78)) {
		const p = pt(x0.x + Math.cos(angle) * t, x0.y + Math.sin(angle) * t);
		const q = add(p, pt(-n.x * O.roadW * 0.3, -n.y * O.roadW * 0.3));
		const x = q.x * SQ, y = q.y * SQ, rx = range(r, 7, 9.5), ry = rx * range(r, 0.7, 0.85);
		stones.push(el('ellipse', { cx: f(x + 2), cy: f(y + 3), rx: f(rx), ry: f(ry), fill: P.shadow }));
		stones.push(el('ellipse', { cx: f(x), cy: f(y), rx: f(rx), ry: f(ry), fill: P.rockLight, stroke: P.rockInk, 'stroke-width': 1.4, transform: `rotate(${f(range(r, -30, 30))} ${f(x)} ${f(y)})` }));
		stones.push(el('path', { d: `M${f(x - rx - 2)} ${f(y - 1)}Q${f(x)} ${f(y - ry - 6)} ${f(x + rx + 2)} ${f(y - 1)}`, fill: 'none', stroke: P.waterLight, 'stroke-width': 1.8, opacity: 0.75 }));
	}
	for (let t = -a + 0.1; t < b - 0.1; t += 0.22) {
		const p = pt(x0.x + Math.cos(angle) * t, x0.y + Math.sin(angle) * t);
		const q = add(p, pt(n.x * (O.roadW / 2 + range(r, -0.1, 0.25)), n.y * (O.roadW / 2 + range(r, -0.1, 0.25))));
		const x = q.x * SQ, y = q.y * SQ, l = range(r, 4, 8);
		foam.push(`M${f(x - l)} ${f(y)}q${f(l / 2)} ${f(-3)} ${f(l)} 0t${f(l)} 0`);
	}
	out.push(el('path', { d: foam.join(''), fill: 'none', stroke: P.waterLight, 'stroke-width': 1.8, 'stroke-linecap': 'round', opacity: 0.8 }));
	out.push(g({}, stones));
	return out;
}

/** A rowboat drawn along x, then turned: the hull, the inside, two seats, the oars, and a little water in the bottom. */
function drawBoat(ft: Feature, P: OutdoorPalette): Node[] {
	const cx = ft.at.x * SQ, cy = ft.at.y * SQ, L = ft.hl * SQ, Wd = ft.hw * SQ;
	const rot = `rotate(${f((ft.angle * 180) / Math.PI)} ${f(cx)} ${f(cy)})`;
	const hull = (k: number) => `M${f(cx + L * k)} ${f(cy)}Q${f(cx + L * 0.25 * k)} ${f(cy - Wd * 1.45 * k)} ${f(cx - L * k)} ${f(cy - Wd * 0.62 * k)}L${f(cx - L * k)} ${f(cy + Wd * 0.62 * k)}Q${f(cx + L * 0.25 * k)} ${f(cy + Wd * 1.45 * k)} ${f(cx + L * k)} ${f(cy)}Z`;
	return [
		el('path', { d: hull(1), fill: P.shadow, transform: `translate(5 7) ${rot}` }),
		g({ transform: rot }, [
			el('path', { d: hull(1), fill: P.wood, stroke: P.woodDark, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }),
			el('path', { d: hull(0.8), fill: '#5e4128', stroke: P.woodDark, 'stroke-width': 1 }),
			el('ellipse', { cx: f(cx - L * 0.35), cy: f(cy), rx: f(L * 0.3), ry: f(Wd * 0.3), fill: P.water, opacity: 0.6 }),
			el('path', { d: `M${f(cx + L * 0.25)} ${f(cy - Wd * 0.85)}V${f(cy + Wd * 0.85)}M${f(cx - L * 0.4)} ${f(cy - Wd * 0.7)}V${f(cy + Wd * 0.7)}`, stroke: P.wood, 'stroke-width': 6 }),
			el('path', { d: `M${f(cx - L * 0.75)} ${f(cy - Wd * 0.25)}L${f(cx + L * 0.7)} ${f(cy - Wd * 0.05)}M${f(cx - L * 0.7)} ${f(cy + Wd * 0.3)}L${f(cx + L * 0.65)} ${f(cy + Wd * 0.12)}`, stroke: '#c49a62', 'stroke-width': 3, 'stroke-linecap': 'round' }),
			el('circle', { cx: f(cx + L * 0.55), cy: f(cy + Wd * 0.05), r: 4, fill: 'none', stroke: '#c9b48a', 'stroke-width': 1.6 }),
		]),
	];
}

export function renderOutdoor(O: Outdoor, o: OutdoorRenderOptions = {}): Node {
	if (O.chasm) return renderChasm(O, o);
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
	const defsAt = kids.length;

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

	const wr = O.river ? fork(r, 'river') : r;
	// the trail goes under the road, so the road's edge runs clean across where it starts
	if (O.trail) kids.push(...drawTrail(O.trail, P, fork(r, 'trail'), fills?.dirt, op(0.5)));

	// the road: a darker edge, the dirt, and two ruts
	const roadD = line(O.road);
	const rd = { d: roadD, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
	kids.push(el('path', { ...rd, stroke: P.verge, 'stroke-width': f((O.roadW + 1.4) * SQ), opacity: 0.6 }));
	// a ford's river goes over the road's verge but under the road (the water over the road is drawn after); a
	// bridge's river goes over the road
	if (O.river && O.crossing === 'ford') kids.push(...drawRiver(O, P, wr));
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
	if (O.river && O.crossing === 'ford') {
		const mid = `${id}-ford`;
		pats.push(el('mask', { id: mid, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: PW, height: PH }, [el('rect', { x: 0, y: 0, width: PW, height: PH, fill: 'black' }), el('path', { ...rd, stroke: 'white', 'stroke-width': f((O.roadW + 1.0) * SQ), opacity: 0.35 }), el('path', { ...rd, stroke: 'white', 'stroke-width': f((O.roadW + 0.5) * SQ), opacity: 0.6 }), el('path', { ...rd, stroke: 'white', 'stroke-width': f((O.roadW + 0.2) * SQ) })]));
		kids.push(...drawFord(O, P, wr, mid));
	} else if (O.river) {
		kids.push(...drawRiver(O, P, wr));
		kids.push(...drawBridge(O, P, wr));
	}

	// brush: low clumps
	kids.push(dots(O.brush, P.brushDark, 2.3, 0.12, 0.15));
	kids.push(dots(O.brush, P.brush, 1.8, 0, 0));
	if (O.reeds.length) kids.push(...drawReeds(O.reeds, P, fork(r, 'reeds')));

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
		} else if (ft.kind === 'boat') {
			under.push(...drawBoat(ft, P));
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
	// beside the thing it marks rather than on it
	const up = (s: Spot) => (s.kind === 'cart' || s.kind === 'camp' || s.kind === 'waystone' || s.kind === 'boulders' || s.kind === 'boat' || s.kind === 'reeds' ? (s.kind === 'boulders' ? 2.2 : 1.3) : s.kind === 'ford' || s.kind === 'bridge' ? O.roadW / 2 + 1 : 0);
	return finishOutdoor(O, o, P, kids, pats, defsAt, up);
}

/** The grid, the numbered badges, the title and scale, and the border, over a drawn outdoor map; then the svg. */
export function finishOutdoor(O: Outdoor, o: OutdoorRenderOptions, P: Pick<OutdoorPalette, 'grid' | 'badge' | 'badgeInk' | 'ink' | 'label'>, kids: Node[], pats: Node[], defsAt: number, up: (s: Spot) => number): Node {
	const PW = O.w * SQ, PH = O.h * SQ;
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
					const c = pt(s.at.x * SQ, Math.max(0.6, s.at.y - up(s)) * SQ);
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
	if (pats.length) kids.splice(defsAt, 0, el('defs', {}, pats));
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
