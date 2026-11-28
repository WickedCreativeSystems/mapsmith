import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { atlasCollection, atlasFiles, atlasMap, collectionFile, crc32 } from '../src/atlas';
import { generateDungeon } from '../src/dungeon';
import { uvttData, type UVTT } from '../src/vtt';

const sha = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** Reads a zip's entries by its central directory, the way an importer does. */
function unzip(z: Uint8Array): Map<string, Uint8Array> {
	const v = new DataView(z.buffer, z.byteOffset, z.byteLength), out = new Map<string, Uint8Array>();
	const end = z.length - 22;
	expect(v.getUint32(end, true)).toBe(0x06054b50);
	let at = v.getUint32(end + 16, true);
	for (let i = 0; i < v.getUint16(end + 10, true); i++) {
		expect(v.getUint32(at, true)).toBe(0x02014b50);
		const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), n = v.getUint16(at + 28, true), off = v.getUint32(at + 42, true), crc = v.getUint32(at + 16, true);
		const name = new TextDecoder().decode(z.subarray(at + 46, at + 46 + n));
		const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
		const raw = z.subarray(start, start + size), data = method ? new Uint8Array(inflateRawSync(raw)) : raw;
		expect(crc32(data)).toBe(crc);
		out.set(name, data);
		at += 46 + n;
	}
	return out;
}

const square: UVTT = {
	format: 0.3,
	resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 10, y: 8 }, pixels_per_grid: 70 },
	line_of_sight: [[{ x: 1, y: 1 }, { x: 9, y: 1 }, { x: 9, y: 7 }]],
	objects_line_of_sight: [[{ x: 4, y: 4 }, { x: 5, y: 4 }]],
	portals: [
		{ position: { x: 1, y: 4.5 }, bounds: [{ x: 1, y: 4 }, { x: 1, y: 5 }], rotation: 0, closed: true, freestanding: false },
		{ position: { x: 9, y: 4.5 }, bounds: [{ x: 9, y: 4 }, { x: 9, y: 5 }], rotation: 0, closed: false, freestanding: false },
	],
	environment: { baked_lighting: false, ambient_light: 'ffffffff' },
	lights: [{ position: { x: 5.5, y: 24.5 }, range: 4, intensity: 1, color: 'ffffb35c', shadows: true }],
	image: '',
};

describe('Atlas VTT collection', () => {
	it('checks its sums the standard way', () => {
		expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
	});

	it('turns a .dd2vtt into the scene Atlas makes of one: pixels, wall chains, doors, lights in feet', () => {
		const m = atlasMap(square, 'm.atlasmap', 'bg.png', [{ n: 3, x: 2, y: 3.5, path: 'A/3 Hall.md', text: '' }], (p) => p.path, () => 'pin_1');
		const walls = Object.values(m.state.objects.walls) as { p1: { x: number }; p2: { x: number; y: number }; type: string; closed?: boolean; chainId?: string }[];
		expect(walls.filter((w) => w.type === 'solid')).toHaveLength(3);
		expect(walls[0]!.chainId).toBe(walls[1]!.chainId);
		expect(walls[1]!.p2).toEqual({ x: 630, y: 490 });
		// the window is left out, as Atlas leaves it out of a .dd2vtt
		expect(walls.filter((w) => w.type === 'door')).toEqual([expect.objectContaining({ closed: true, p1: { x: 70, y: 280 } })]);
		// 28 Nov: Atlas made bright 10, dim 20 from a range of 4 at (5.5, 24.5) squares
		expect(Object.values(m.state.objects.lights)).toEqual([expect.objectContaining({ x: 385, y: 1715, emission: expect.objectContaining({ bright: 10, dim: 20, color: '#ffb35c' }) })]);
		expect(m.state.objects.pins).toEqual({ pin_1: { id: 'pin_1', kind: 'pin', x: 140, y: 245, notePath: 'A/3 Hall.md', icon: 'number', label: '3' } });
		expect(m.state.grid.size).toBe(70);
		// the Armarium's checks refuse a scene whose initiative has no config
		expect(m.state.initiative).toEqual({ entries: [], currentIndex: -1, round: 0, isActive: false, config: { autoSort: true } });
	});

	it('packs a zip Atlas can read: manifest, files at their vault paths, hashes that match', async () => {
		const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
		const places = [{ n: 1, x: 2, y: 2, path: 'Kettering/1 Gate.md', text: '# 1 Gate\n' }, { n: 2, x: 4, y: 2, path: 'Kettering/2 Hall.md', text: '# 2 Hall\n' }];
		const z = await atlasCollection({ name: 'The Kettering Crypt', uvtt: square, png, places, now: 1795846825947, uid: 'u-1', rand: () => 0.5 }, sha);
		const files = unzip(z);
		const man = JSON.parse(new TextDecoder().decode(files.get('manifest.json'))) as { format: number; collection: { id: string; name: string }; assets: { type: string; filePath: string }[]; files: { vaultPath: string; role: string; sha256: string }[] };
		expect(man.format).toBe(6);
		expect(man.collection).toMatchObject({ id: 'The Kettering Crypt', name: 'The Kettering Crypt' });
		expect(man.assets.map((a) => a.type)).toEqual(['map', 'scene']);
		expect(man.files.map((f) => f.role).sort()).toEqual(['asset-file', 'asset-file', 'background', 'linked-note', 'linked-note', 'scene-map']);
		for (const f of man.files) expect(await sha(files.get(`files/${f.vaultPath}`)!)).toBe(f.sha256);
		for (const a of man.assets) expect(files.has(`files/${a.filePath}`)).toBe(true);
		expect(files.get('files/Kettering/2 Hall.md')).toEqual(new TextEncoder().encode('# 2 Hall\n'));
		expect(collectionFile('The Kettering Crypt')).toBe('The Kettering Crypt v1.atlas-collection.zip');
	});

	it('names no file twice when two pins open one note', () => {
		const { files } = atlasFiles({ name: 'x', uvtt: square, png: new Uint8Array(1), places: [{ n: 1, x: 0, y: 0, path: 'a.md', text: '' }, { n: 2, x: 1, y: 0, path: 'a.md', text: '' }], now: 1, uid: 'u' });
		expect(files.filter((f) => f.path === 'a.md')).toHaveLength(1);
	});

	it('carries every wall and door of a real dungeon', () => {
		const deck = generateDungeon('dungeon', 'crypt', 'kettering').decks[0]!;
		const u = uvttData(deck, 70);
		const m = atlasMap(u, 'm', 'b', [], (p) => p.path, () => 'p');
		const walls = Object.values(m.state.objects.walls) as { type: string }[];
		const segs = [...u.line_of_sight, ...u.objects_line_of_sight].reduce((n, l) => n + l.length - 1, 0);
		expect(walls.filter((w) => w.type === 'solid')).toHaveLength(segs);
		expect(walls.filter((w) => w.type === 'door')).toHaveLength(u.portals.filter((p) => p.closed).length);
	});
});
