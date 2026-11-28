// An Atlas VTT collection (.atlas-collection.zip): one scene with the map, its walls, doors and lights, and a numbered
// pin on every place that opens that place's note. Learned 28 Nov from files Atlas VTT 0.21.2 wrote itself (a scene it
// made from one of our .dd2vtt files, and a collection it exported), as Atlas's Open Content Licence 5.3 allows; never
// from its code. The zip holds manifest.json and, under files/, every file at the vault path it is installed to.
import type { UVTT } from './vtt';

/** A numbered place: where its pin goes, in squares from the map's top left, and the note the pin opens. */
export interface AtlasPlace {
	n: number;
	x: number;
	y: number;
	path: string;
	text: string;
}

export interface AtlasInput {
	name: string;
	uvtt: UVTT; // in squares, as for a .dd2vtt; its image is not used
	png: Uint8Array;
	places: AtlasPlace[];
	now: number; // ms, stamps the ids
	uid: string; // a fresh UUID for the collection
	rand?: () => number;
}

export interface AtlasFile {
	path: string;
	role: string;
	owners: string[];
	data: Uint8Array;
}

const enc = new TextEncoder();
const json = (o: unknown) => enc.encode(JSON.stringify(o, null, 2));

/** A collection folder name Atlas can use: the map's name without characters a path or a link can't hold. */
export function collectionId(name: string): string {
	return name.replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim() || 'Mapsmith';
}

/** The scene file Atlas keeps for a map: pixels, a square grid the size of the map's squares, walls in chains. */
export function atlasMap(u: UVTT, mapPath: string, background: string, places: AtlasPlace[], notePath: (p: AtlasPlace) => string, id: (kind: string) => string) {
	const px = u.resolution.pixels_per_grid;
	const at = (p: { x: number; y: number }) => ({ x: Math.round(p.x * px * 100) / 100, y: Math.round(p.y * px * 100) / 100 });
	const walls: Record<string, unknown> = {};
	let n = 0, chain = 0;
	for (const line of [...u.line_of_sight, ...u.objects_line_of_sight]) {
		chain++;
		for (let i = 0; i + 1 < line.length; i++) {
			const w = `wall_ms_${++n}`;
			walls[w] = { id: w, kind: 'wall', p1: at(line[i]!), p2: at(line[i + 1]!), type: 'solid', chainId: `chain_ms_${chain}` };
		}
	}
	// a door is a wall that opens; a window has no counterpart in Atlas, and Atlas leaves it out of a .dd2vtt too
	for (const p of u.portals.filter((p) => p.closed)) {
		const w = `wall_ms_${++n}`;
		walls[w] = { id: w, kind: 'wall', p1: at(p.bounds[0]!), p2: at(p.bounds[1]!), type: 'door', closed: true };
	}
	const lights: Record<string, unknown> = {};
	u.lights.forEach((l, i) => {
		const k = `light_ms_${i + 1}`;
		// range is in squares; Atlas counts feet, five to a square, and lights the inner half brightly
		lights[k] = { id: k, kind: 'light', ...at(l.position), emission: { bright: (l.range * 5) / 2, dim: l.range * 5, color: '#' + l.color.slice(-6), intensity: l.intensity, animation: 'none', kind: 'custom' } };
	});
	const pins: Record<string, unknown> = {};
	for (const p of places) {
		const k = id('pin');
		pins[k] = { id: k, kind: 'pin', ...at(p), notePath: notePath(p), icon: 'number', label: String(p.n) };
	}
	return {
		state: {
			schema: 'atlas-vtt',
			version: 4,
			mapPath,
			background,
			grid: { enabled: true, visible: true, snapToGrid: true, type: 'square', size: px, offsetX: 0, offsetY: 0, opacity: 0.5, lineType: 'solid', lineWidth: 1 },
			objects: { tokens: {}, fog: {}, pins, texts: {}, drawings: {}, walls, lights, audios: {} },
			camera: { x: 0, y: 0, scale: 1 },
			widgetValues: {},
			widgetSettings: { widgets: {}, globalVisible: true, position: 'top', scale: 1 },
			dmNotePath: null,
			tokenSettings: { showNameplates: false, hiddenResources: [], showInstanceBadges: true, tokenRingSize: 1, showHPBars: true, showStressBars: false },
			// 28 Nov: the Armarium refuses a scene without config; every scene shared there carries this one
				initiative: { entries: [], currentIndex: -1, round: 0, isActive: false, config: { autoSort: true } },
			initiativeTrackerOpen: false,
			diceLog: [],
			pinnedNotePreviews: {},
			lootRoller: { open: false, disabledViews: [], excludedRarities: [], count: 1, pane: 'results' },
			lighting: { enabled: u.lights.length > 0, ambient: 1 },
			exploredMask: null,
		},
		version: 4,
	};
}

/** Every file of the collection and the manifest that lists them. */
export interface AtlasManifest {
	[k: string]: unknown;
	files: { vaultPath: string; role: string; owners: string[]; sha256: string }[];
}

export function atlasFiles(inp: AtlasInput): { manifest: AtlasManifest; files: AtlasFile[] } {
	const rand = inp.rand ?? Math.random;
	const tag = (len: number) => Array.from({ length: len }, () => Math.floor(rand() * 36).toString(36)).join('');
	const id = (kind: string) => (kind === 'pin' ? `pin_${inp.now}_${tag(9)}` : `${kind}-${inp.now}-${tag(6)}`);
	const col = collectionId(inp.name), base = `atlas-vtt/collections/${col}`;
	const mapId = id('map'), sceneId = id('scene');
	const png = `atlas-vtt/assets/${col.replace(/[^A-Za-z0-9]+/g, '_')}_${inp.now}_${tag(6)}.png`;
	const mapFile = `${base}/maps/${mapId}.json`, sceneFile = `${base}/scenes/${sceneId}.json`, atlasmap = `${base}/scenes/${col}.atlasmap`;
	const when = { createdAt: inp.now, modifiedAt: inp.now };
	const files: AtlasFile[] = [
		{ path: mapFile, role: 'asset-file', owners: [mapId], data: json({ id: mapId, name: inp.name, mapFilePath: png, tags: [], ...when }) },
		{ path: png, role: 'background', owners: [mapId, sceneId], data: inp.png },
		{ path: sceneFile, role: 'asset-file', owners: [sceneId], data: json({ mapPath: atlasmap }) },
		{ path: atlasmap, role: 'scene-map', owners: [sceneId], data: json(atlasMap(inp.uvtt, atlasmap, png, inp.places, (p) => p.path, id)) },
	];
	const seen = new Set<string>();
	for (const p of inp.places) {
		if (seen.has(p.path)) continue;
		seen.add(p.path);
		files.push({ path: p.path, role: 'linked-note', owners: [sceneId], data: enc.encode(p.text) });
	}
	const manifest: AtlasManifest = {
		format: 6,
		exportedAt: inp.now,
		collection: {
			id: col,
			uid: inp.uid,
			version: 1,
			name: inp.name,
			description: `Made with Mapsmith for Obsidian. ${inp.places.length ? `${inp.places.length} numbered places; each pin opens its note.` : ''}`.trim(),
			tags: {},
			settings: { conditions: [], resources: [] },
			...when,
			releasedAt: inp.now,
		},
		release: { kind: 'release' },
		assets: [
			{ id: mapId, type: 'map', filePath: mapFile, tags: [], collection: col, ...when, name: inp.name, mapFilePath: png },
			{ id: sceneId, type: 'scene', filePath: sceneFile, tags: [], collection: col, ...when, name: inp.name, data: { mapPath: atlasmap } },
		],
		files: [],
	};
	return { manifest, files };
}

/** The whole collection as a zip. `sha256` gives a file's hash in hex. */
export async function atlasCollection(inp: AtlasInput, sha256: (b: Uint8Array) => Promise<string>): Promise<Uint8Array> {
	const { manifest, files } = atlasFiles(inp);
	for (const f of files) manifest.files.push({ vaultPath: f.path, role: f.role, owners: f.owners, sha256: await sha256(f.data) });
	return zip([{ name: 'manifest.json', data: json(manifest) }, ...files.map((f) => ({ name: `files/${f.path}`, data: f.data }))]);
}

/** The collection's file name, the way Atlas names its own exports. */
export const collectionFile = (name: string) => `${collectionId(name)} v1.atlas-collection.zip`;

const CRC = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();
export function crc32(b: Uint8Array): number {
	let c = 0xffffffff;
	for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/** A zip with every entry stored as it is (the PNG is compressed already). Names are UTF-8. */
export function zip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
	const parts: Uint8Array[] = [], central: Uint8Array[] = [];
	let off = 0;
	for (const e of entries) {
		const name = enc.encode(e.name), crc = crc32(e.data), size = e.data.length;
		const head = new DataView(new ArrayBuffer(30));
		head.setUint32(0, 0x04034b50, true);
		head.setUint16(4, 20, true);
		head.setUint16(6, 0x0800, true); // UTF-8 names
		head.setUint16(8, 0, true); // stored
		head.setUint16(10, 0, true);
		head.setUint16(12, 0x21, true); // 1 Jan 1980
		head.setUint32(14, crc, true);
		head.setUint32(18, size, true);
		head.setUint32(22, size, true);
		head.setUint16(26, name.length, true);
		head.setUint16(28, 0, true);
		const cd = new DataView(new ArrayBuffer(46));
		cd.setUint32(0, 0x02014b50, true);
		cd.setUint16(4, 20, true);
		cd.setUint16(6, 20, true);
		cd.setUint16(8, 0x0800, true);
		cd.setUint16(10, 0, true);
		cd.setUint16(12, 0, true);
		cd.setUint16(14, 0x21, true);
		cd.setUint32(16, crc, true);
		cd.setUint32(20, size, true);
		cd.setUint32(24, size, true);
		cd.setUint16(28, name.length, true);
		cd.setUint32(42, off, true);
		parts.push(new Uint8Array(head.buffer), name, e.data);
		central.push(new Uint8Array(cd.buffer), name);
		off += 30 + name.length + size;
	}
	const cdSize = central.reduce((n, b) => n + b.length, 0);
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, entries.length, true);
	end.setUint16(10, entries.length, true);
	end.setUint32(12, cdSize, true);
	end.setUint32(16, off, true);
	const all = [...parts, ...central, new Uint8Array(end.buffer)];
	const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
	let at = 0;
	for (const b of all) {
		out.set(b, at);
		at += b.length;
	}
	return out;
}
