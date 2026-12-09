import { describe, expect, it } from 'vitest';
import { outdoorNote, parseBlock } from '../src/block';
import { generateOutdoor, renderOutdoor, woodEdges, outdoorObstacles, ROAD, WATER, GRASS, ROCK, CHASM } from '../src/outdoor';
import { outdoorPaint } from '../src/paint';
import { toString } from '../src/render';
import { outdoorUvttData } from '../src/vtt';

const SEEDS = ['oakford', 'greyfell', 'ashwick', 'saltmarch', 'dunmere', 'penlow', 'wren', 'tallow'];

describe('outdoor maps', () => {
	it('draws the same map from the same seed', () => {
		const a = toString(renderOutdoor(generateOutdoor({ seed: 'oakford' }), { paint: outdoorPaint(false) }));
		expect(a).toBe(toString(renderOutdoor(generateOutdoor({ seed: 'oakford' }), { paint: outdoorPaint(false) })));
		expect(a).not.toBe(toString(renderOutdoor(generateOutdoor({ seed: 'greyfell' }), { paint: outdoorPaint(false) })));
	});

	it('numbers five to seven spots from 1, each with a line and a hook, inside the map', () => {
		for (const seed of SEEDS) {
			const O = generateOutdoor({ seed });
			expect(O.spots.length).toBeGreaterThanOrEqual(5);
			expect(O.spots.length).toBeLessThanOrEqual(7);
			expect(O.spots.map((s) => s.n)).toEqual(O.spots.map((_, i) => i + 1));
			for (const s of O.spots) {
				expect(s.name && s.label && s.line && s.hook).toBeTruthy();
				expect(s.at.x).toBeGreaterThanOrEqual(0);
				expect(s.at.x).toBeLessThanOrEqual(O.w);
				expect(s.at.y).toBeGreaterThanOrEqual(0);
				expect(s.at.y).toBeLessThanOrEqual(O.h);
			}
			expect(O.cells.includes(ROAD)).toBe(true);
		}
	});

	it('gives each spot a note with its hook and a link back to the map', () => {
		const O = generateOutdoor({ seed: 'ashwick' });
		const s = O.spots[0]!;
		const note = outdoorNote(O, s, 'Maps/Road.md');
		expect(note).toContain(`# ${s.name}`);
		expect(note).toContain(s.hook);
		expect(note).toContain('[[Maps/Road|map]]');
	});

	it('reads the block, by its other names too', () => {
		for (const src of ['map: outdoor\nseed: a', 'map: forest\nseed: a', 'map: wilderness\nkind: road', 'map: outdoor\nkind: forest']) {
			const b = parseBlock(src);
			expect(b.map).toBe('outdoor');
			expect(b.outdoor.kind).toBe('road');
			expect(b.problems).toEqual([]);
		}
		expect(parseBlock('map: outdoor\nkind: castle').problems.length).toBe(1);
		expect(parseBlock('map: outdoor\nsize: big').problems.length).toBe(1);
	});

	it('blocks sight at the edges of the woods and gives the campfire light, all inside the map', () => {
		for (const seed of SEEDS) {
			const O = generateOutdoor({ seed });
			const d = outdoorUvttData(O, 70);
			expect(woodEdges(O).length).toBeGreaterThan(0);
			expect(outdoorObstacles(O).length).toBeGreaterThan(0);
			expect(d.resolution.map_size).toEqual({ x: O.w, y: O.h });
			for (const l of [...d.line_of_sight, ...d.objects_line_of_sight])
				for (const q of l) {
					expect(q.x).toBeGreaterThanOrEqual(0);
					expect(q.x).toBeLessThanOrEqual(O.w);
					expect(q.y).toBeGreaterThanOrEqual(0);
					expect(q.y).toBeLessThanOrEqual(O.h);
				}
			expect(d.lights.length).toBeGreaterThan(0);
		}
	});
});

describe('outdoor spacing', () => {
	it('never lays the fallen oak in the slice next to the cart', () => {
		for (let i = 0; i < 300; i++) {
			const O = generateOutdoor({ seed: `s${i}` });
			const oak = O.features.find((f) => f.kind === 'log' && f.hl > 2);
			const cart = O.features.find((f) => f.kind === 'cart');
			if (oak && cart) expect(Math.abs(oak.at.x - cart.at.x)).toBeGreaterThan(5);
		}
	});
});

describe('river crossings', () => {
	const cell = (O: ReturnType<typeof generateOutdoor>, x: number, y: number) => O.cells[Math.floor(y) * O.w + Math.floor(x)];

	it('runs a river top to bottom that the road crosses once, by a bridge or a ford', () => {
		const seen = new Set<string>();
		for (const seed of SEEDS) {
			const O = generateOutdoor({ seed, kind: 'river' });
			expect(O.river && O.river.length).toBeGreaterThan(1);
			expect(O.cells.includes(WATER)).toBe(true);
			expect(O.cells.includes(ROAD)).toBe(true);
			expect(O.crossing === 'bridge' || O.crossing === 'ford').toBe(true);
			seen.add(O.crossing!);
			expect(O.name).toMatch(O.crossing === 'bridge' ? / Bridge on the / : /ford on the /);
			const s = O.spots.find((p) => p.kind === O.crossing);
			expect(s).toBeTruthy();
			expect(Math.hypot(s!.at.x - O.crossAt!.x, s!.at.y - O.crossAt!.y)).toBeLessThan(3);
		}
		expect(seen.size).toBe(2);
	});

	it('keeps every spot, the camp and the cart out of the water, and the camp clear of the edges', () => {
		for (let i = 0; i < 120; i++) {
			const O = generateOutdoor({ seed: `r${i}`, kind: 'river' });
			expect(O.spots.length).toBeGreaterThanOrEqual(5);
			expect(O.spots.length).toBeLessThanOrEqual(7);
			for (const s of O.spots) if (s.kind !== O.crossing && s.kind !== 'boat' && s.kind !== 'reeds') expect(cell(O, s.at.x, s.at.y), `${i} ${s.kind}`).not.toBe(WATER);
			for (const f of O.features) if (f.kind !== 'boat' && f.kind !== 'boulder') expect(cell(O, f.at.x, f.at.y), `${i} ${f.kind}`).not.toBe(WATER);
			for (const t of O.trees) expect(cell(O, t.x, t.y), `${i} tree`).not.toBe(WATER);
			const camp = O.features.find((f) => f.kind === 'campfire')!;
			expect(camp.at.y, `${i} camp under the title or off the edge`).toBeGreaterThanOrEqual(3);
			expect(camp.at.y, `${i} camp off the edge`).toBeLessThanOrEqual(O.h - 3);
		}
	});

	it('draws the same crossing from the same seed, and leaves the forest road as it was', () => {
		const a = toString(renderOutdoor(generateOutdoor({ seed: 'oakford', kind: 'river' }), { paint: outdoorPaint(true) }));
		expect(a).toBe(toString(renderOutdoor(generateOutdoor({ seed: 'oakford', kind: 'river' }), { paint: outdoorPaint(true) })));
		expect(generateOutdoor({ seed: 'oakford' }).river).toBeNull();
		expect(generateOutdoor({ seed: 'oakford' }).cells.includes(WATER)).toBe(false);
	});

	it('reads the block by the river names', () => {
		for (const k of ['river', 'river crossing', 'ford', 'bridge', 'crossing']) {
			const b = parseBlock(`map: outdoor\nkind: ${k}`);
			expect(b.outdoor.kind).toBe('river');
			expect(b.problems).toEqual([]);
		}
	});
});

describe('chasm plateaus', () => {
	type O = ReturnType<typeof generateOutdoor>;
	const at = (O: O, x: number, y: number) => O.cells[Math.floor(y) * O.w + Math.floor(x)];
	// squares joined to `from` through any of `pass`, touching corners count
	const reach = (O: O, from: number[], pass: (c: number) => boolean) => {
		const seen = new Set(from), todo = [...from];
		while (todo.length) {
			const i = todo.pop()!, x = i % O.w, y = Math.floor(i / O.w);
			for (let dy = -1; dy <= 1; dy++)
				for (let dx = -1; dx <= 1; dx++) {
					const nx = x + dx, ny = y + dy, j = ny * O.w + nx;
					if (nx < 0 || ny < 0 || nx >= O.w || ny >= O.h || seen.has(j) || !pass(O.cells[j]!)) continue;
					seen.add(j);
					todo.push(j);
				}
		}
		return seen;
	};

	const inside = (ring: { x: number; y: number }[], q: { x: number; y: number }) => {
		let c = false;
		for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
			const p = ring[a]!, r = ring[b]!;
			if (p.y > q.y !== r.y > q.y && q.x < ((r.x - p.x) * (q.y - p.y)) / (r.y - p.y) + p.x) c = !c;
		}
		return c;
	};

	it('joins every plateau big enough to stand on by whole bridges, from the camp', () => {
		for (let i = 0; i < 60; i++) {
			const O = generateOutdoor({ seed: `c${i}`, kind: 'chasm' });
			const C = O.chasm!;
			expect(C.bridges.filter((b) => !b.broken).length, `${i}`).toBeGreaterThanOrEqual(3);
			expect(C.bridges.length, `${i} too many bridges`).toBeLessThanOrEqual(10);
			const camp = O.features.find((f) => f.kind === 'campfire')!;
			const start = Math.floor(camp.at.y) * O.w + Math.floor(camp.at.x);
			const joined = reach(O, [start], (c) => c !== CHASM);
			const done = new Set<number>();
			for (let k = 0; k < O.w * O.h; k++) {
				if (O.cells[k] !== GRASS || done.has(k)) continue;
				const top = reach(O, [k], (c) => c === GRASS || c === ROCK);
				for (const j of top) done.add(j);
				if (top.size >= 20) expect(joined.has(k), `${i} a plateau of ${top.size} cut off`).toBe(true);
			}
			for (const b of C.bridges) {
				const on = (q: { x: number; y: number }) => inside(C.plateaus[b.from]!, q) || inside(C.plateaus[b.to]!, q);
				expect(on(b.a) && on(b.b), `${i} a bridge end over the chasm`).toBe(true);
			}
		}
	});

	it('puts spots on the tops, the pool and bones on the floor, the camp clear of the edges', () => {
		const floor = ['pool', 'bones'], over = ['span', 'broken'];
		for (let i = 0; i < 60; i++) {
			const O = generateOutdoor({ seed: `c${i}`, kind: 'chasm' });
			expect(O.spots.length).toBeGreaterThanOrEqual(5);
			expect(O.spots.length).toBeLessThanOrEqual(7);
			expect(O.spots.map((s) => s.n)).toEqual(O.spots.map((_, k) => k + 1));
			expect(O.spots.some((s) => s.kind === 'camp')).toBe(true);
			for (const s of O.spots) {
				expect(s.name && s.label && s.line && s.hook).toBeTruthy();
				expect(s.at.y, `${i} ${s.kind} under the title`).toBeGreaterThanOrEqual(3);
				const c = at(O, s.at.x, s.at.y);
				if (floor.includes(s.kind)) expect(c, `${i} ${s.kind}`).toBe(CHASM);
				else if (!over.includes(s.kind)) expect(c === GRASS || c === ROCK, `${i} ${s.kind} on ${c}`).toBe(true);
			}
			const camp = O.features.find((f) => f.kind === 'campfire')!;
			expect(camp.at.y).toBeGreaterThanOrEqual(3);
			expect(camp.at.y).toBeLessThanOrEqual(O.h - 3);
		}
	});

	it('draws the same map from the same seed, and lights the camp inside the map', () => {
		const a = toString(renderOutdoor(generateOutdoor({ seed: 'oakford', kind: 'chasm' }), { paint: outdoorPaint(false) }));
		expect(a).toBe(toString(renderOutdoor(generateOutdoor({ seed: 'oakford', kind: 'chasm' }), { paint: outdoorPaint(false) })));
		expect(a).toContain('evenodd');
		for (const seed of SEEDS) {
			const O = generateOutdoor({ seed, kind: 'chasm' });
			expect(O.name).toMatch(/^The \w+ \w+$/);
			const d = outdoorUvttData(O, 70);
			expect(d.lights.length).toBeGreaterThan(0);
			for (const l of [...d.line_of_sight, ...d.objects_line_of_sight])
				for (const q of l) {
					expect(q.x).toBeGreaterThanOrEqual(0);
					expect(q.x).toBeLessThanOrEqual(O.w);
					expect(q.y).toBeGreaterThanOrEqual(0);
					expect(q.y).toBeLessThanOrEqual(O.h);
				}
		}
	});

	it('reads the block by the chasm names', () => {
		for (const k of ['chasm', 'chasms', 'plateau', 'plateaus', 'chasm plateaus', 'mesa', 'mesas']) {
			const b = parseBlock(`map: outdoor\nkind: ${k}`);
			expect(b.outdoor.kind, k).toBe('chasm');
			expect(b.problems).toEqual([]);
		}
	});
});
