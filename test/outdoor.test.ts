import { describe, expect, it } from 'vitest';
import { outdoorNote, parseBlock } from '../src/block';
import { generateOutdoor, renderOutdoor, woodEdges, outdoorObstacles, ROAD } from '../src/outdoor';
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
