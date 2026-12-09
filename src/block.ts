// The `mapsmith` code block: `key: value` lines in, town options out, and back again when a button
// changes one of them. Kept apart from main.ts so it can be tested without Obsidian.

import { BUILDING_KINDS, buildingFor, type BuildingKind } from './building';
import { DUNGEON_KINDS, DUNGEON_SIZES, DUNGEON_THEMES, type DungeonKind, type DungeonSize, type DungeonTheme } from './dungeon';
import { parseExplored } from './explore';
import type { Mood, ShipSize } from './ship/generate';
import type { RoomInfo } from './ship/model';
import { OUTDOOR_DEFAULTS, OUTDOOR_KINDS, type Outdoor, type OutdoorKind, type OutdoorOptions, type Spot } from './outdoor';
import { REGION_DEFAULTS, siteBlock, type Region, type RegionOptions, type Site } from './region';
import { DEFAULTS, LANDS, SIDES, SIZES, TERRAINS, WATERS, type Land, type Side, type Terrain, type Size, type Town, type TownOptions, type Water, type Place } from './town';

export const KEYS = ['map', 'seed', 'size', 'water', 'side', 'walls', 'land', 'terrain', 'name', 'mood', 'deck', 'kind', 'explore', 'found', 'keeper', 'look', 'theme'] as const;
export type Key = (typeof KEYS)[number];

export const MAPS = ['town', 'ship', 'dungeon', 'building', 'region', 'outdoor'] as const;
export type MapKind = (typeof MAPS)[number];
export const SHIP_SIZES: ShipSize[] = ['shuttle', 'corvette', 'freighter', 'station'];
export const MOODS: Mood[] = ['intact', 'derelict'];

export interface ShipOptions {
	seed: string;
	size: ShipSize;
	mood: Mood;
	deck: number; // counted from 1, as the deck list shows it
	/** solo play, as a dungeon's */
	explore: number[] | null;
	found: number[];
}

export interface DungeonOptions {
	seed: string;
	size: DungeonSize;
	kind: DungeonKind;
	/** how it is painted; stone unless the block says */
	theme: DungeonTheme;
	name?: string;
	/** solo play: the numbers of the rooms explored, or null when the whole map is shown */
	explore: number[] | null;
	/** solo play: the rooms where a search found the secret doors */
	found: number[];
}

export interface BuildingOptions {
	seed: string;
	kind: BuildingKind;
	floor: number; // counted from 1, the ground floor
	name?: string;
	keeper?: string;
	explore: number[] | null;
	found: number[];
}

const ALIAS: Record<string, string> = {
	country: 'region',
	landscape: 'region',
	overland: 'region',
	countryside: 'region',
	outdoors: 'outdoor',
	wilderness: 'outdoor',
	wilds: 'outdoor',
	woods: 'outdoor',
	forest: 'outdoor',
	battlefield: 'outdoor',
	inland: 'none',
	house: 'building',
	pub: 'tavern',
	alehouse: 'tavern',
	church: 'temple',
	chapel: 'temple',
	forge: 'smithy',
	store: 'shop',
	guildhall: 'guild',
	baths: 'bathhouse',
	guardhouse: 'barracks',
	stable: 'stables',
	livery: 'stables',
	playhouse: 'theatre',
	theater: 'theatre',
	watermill: 'mill',
	spaceship: 'ship',
	starship: 'ship',
	wreck: 'derelict',
	wrecked: 'derelict',
	abandoned: 'derelict',
	tomb: 'crypt',
	catacomb: 'crypt',
	catacombs: 'crypt',
	castle: 'keep',
	fort: 'keep',
	fortress: 'keep',
	mines: 'mine',
	cave: 'mine',
	caves: 'mine',
	cavern: 'mine',
	workings: 'mine',
	small: 'lair',
	big: 'deep',
	large: 'deep',
	'large town': 'large-town',
	largetown: 'large-town',
	sea: 'coast',
	harbour: 'coast',
	harbor: 'coast',
	port: 'coast',
	mouth: 'estuary',
	no: 'none',
	n: 'north',
	s: 'south',
	e: 'east',
	w: 'west',
	grass: 'green',
	grassy: 'green',
	paper: 'parchment',
	hill: 'hills',
	hilly: 'hills',
	mountain: 'mountains',
	mountainous: 'mountains',
	plain: 'flat',
	plains: 'flat',
};

const clean = (v: string) => {
	const s = v.trim().toLowerCase();
	return ALIAS[s] ?? s;
};

export interface Parsed {
	map: MapKind;
	opts: TownOptions;
	ship: ShipOptions;
	dungeon: DungeonOptions;
	building: BuildingOptions;
	/** the country around the towns: water is river, coast or none, and the land is hilly unless the block says */
	region: RegionOptions;
	/** a battle map out of doors, five feet a square */
	outdoor: OutdoorOptions;
	/** solo play in a town: the places walked to, or null when the whole map is shown */
	explore: number[] | null;
	/** look: plain draws the flat plan without the painted ground */
	plain: boolean;
	problems: string[]; // lines that said something we could not use, in words for the reader
}

export function parseBlock(src: string): Parsed {
	const opts: TownOptions = { ...DEFAULTS };
	const ship: ShipOptions = { seed: DEFAULTS.seed, size: 'corvette', mood: 'intact', deck: 1, explore: null, found: [] };
	const dungeon: DungeonOptions = { seed: DEFAULTS.seed, size: 'dungeon', kind: 'crypt', theme: 'stone', explore: null, found: [] };
	const building: BuildingOptions = { seed: DEFAULTS.seed, kind: 'inn', floor: 1, explore: null, found: [] };
	const problems: string[] = [];
	let kind = ''; // a dungeon's kinds and a building's differ too
	let map: MapKind = 'town';
	let size = ''; // a town's sizes and a ship's differ, so it waits until the map is known
	let explore: number[] | null = null;
	let plain = false;
	let terrainSet = false;
	for (const raw of src.split('\n')) {
		const line = raw.trim();
		if (!line || line.startsWith('#') || line.startsWith('//')) continue;
		const m = /^([a-z]+)\s*[:=]\s*(.*)$/i.exec(line);
		if (!m) {
			problems.push(`"${line}" isn't a key: value line`);
			continue;
		}
		const key = (m[1] as string).toLowerCase(), val = (m[2] as string).trim();
		if (key === 'map') {
			const v = clean(val);
			if ((MAPS as readonly string[]).includes(v)) map = v as MapKind;
			else problems.push(`map can be ${MAPS.join(' or ')}`);
		} else if (key === 'seed') opts.seed = ship.seed = dungeon.seed = building.seed = val || DEFAULTS.seed;
		else if (key === 'name') opts.name = dungeon.name = building.name = val || undefined;
		else if (key === 'keeper') building.keeper = val || undefined;
		else if (key === 'size') size = clean(val);
		else if (key === 'mood') {
			const v = clean(val);
			if ((MOODS as string[]).includes(v)) ship.mood = v as Mood;
			else problems.push(`mood can be ${MOODS.join(' or ')}`);
		} else if (key === 'kind') kind = clean(val);
		else if (key === 'explore') explore = ship.explore = dungeon.explore = building.explore = parseExplored(val);
		else if (key === 'found') ship.found = dungeon.found = building.found = parseExplored(val) ?? [];
		else if (key === 'deck') {
			const n = Number(val);
			if (Number.isInteger(n) && n >= 1) ship.deck = building.floor = n;
			else problems.push('deck is a number, 1 for the first');
		} else if (key === 'water') {
			const v = clean(val);
			if ((WATERS as string[]).includes(v)) opts.water = v as Water;
			else problems.push(`water can be ${WATERS.join(', ')}`);
		} else if (key === 'side') {
			const v = clean(val);
			if ((SIDES as string[]).includes(v)) opts.side = v as Side;
			else problems.push(`side can be ${SIDES.join(', ')}`);
		} else if (key === 'walls') {
			const v = clean(val);
			if (['yes', 'true', 'on', 'y'].includes(v)) opts.walls = true;
			else if (['none', 'false', 'off'].includes(v)) opts.walls = false;
			else problems.push('walls can be yes or no');
		} else if (key === 'land') {
			const v = clean(val);
			if ((LANDS as string[]).includes(v)) opts.land = v as Land;
			else problems.push(`land can be ${LANDS.join(' or ')}`);
		} else if (key === 'terrain') {
			const v = clean(val);
			terrainSet = true;
			if ((TERRAINS as string[]).includes(v)) opts.terrain = v as Terrain;
			else if (v === 'none') opts.terrain = 'flat';
			else problems.push(`terrain can be ${TERRAINS.join(', ')}`);
		} else if (key === 'look') {
			const v = val.trim().toLowerCase();
			if (v === 'plain' || v === 'flat') plain = true;
			else if (v === 'painted' || v === 'paint' || v === '') plain = false;
			else problems.push('look can be painted or plain');
		} else if (key === 'theme') {
			// not through clean(): "forge" there means a smithy
			const v = val.trim().toLowerCase();
			if ((DUNGEON_THEMES as readonly string[]).includes(v)) dungeon.theme = v as DungeonTheme;
			else if (v === '' || v === 'none' || v === 'plain') dungeon.theme = 'stone';
			else problems.push(`theme can be ${DUNGEON_THEMES.slice(0, -1).join(', ')} or ${DUNGEON_THEMES[DUNGEON_THEMES.length - 1]}`);
		} else problems.push(`no key "${key}"; try ${KEYS.join(', ')}`);
	}
	const outdoor: OutdoorOptions = { ...OUTDOOR_DEFAULTS, seed: opts.seed, name: opts.name };
	if (kind && map === 'outdoor') {
		const v = kind === 'forest road' || kind === 'forest' || kind === 'outdoor' || kind === 'path' ? 'road' : kind === 'river crossing' || kind === 'ford' || kind === 'bridge' || kind === 'crossing' ? 'river' : kind === 'chasms' || kind === 'plateau' || kind === 'plateaus' || kind === 'chasm plateaus' || kind === 'mesa' || kind === 'mesas' ? 'chasm' : kind;
		if ((OUTDOOR_KINDS as string[]).includes(v)) outdoor.kind = v as OutdoorKind;
		else problems.push(`an outdoor map's kind can be ${OUTDOOR_KINDS.join(', ')}`);
	} else if (kind && map === 'building') {
		if ((BUILDING_KINDS as string[]).includes(kind)) building.kind = kind as BuildingKind;
		else problems.push(`a building's kind can be ${BUILDING_KINDS.join(', ')}`);
	} else if (kind) {
		if ((DUNGEON_KINDS as string[]).includes(kind)) dungeon.kind = kind as DungeonKind;
		else problems.push(`kind can be ${DUNGEON_KINDS.slice(0, -1).join(', ')} or ${DUNGEON_KINDS[DUNGEON_KINDS.length - 1] ?? ''}`);
	}
	if (size && map === 'building') problems.push("a building's size comes from its kind");
	else if (size && map === 'outdoor') problems.push('an outdoor map is always 36 by 24 squares');
	else if (size && map === 'ship') {
		if ((SHIP_SIZES as string[]).includes(size)) ship.size = size as ShipSize;
		else problems.push(`a ship's size can be ${SHIP_SIZES.join(', ')}`);
	} else if (size && map === 'dungeon') {
		if ((DUNGEON_SIZES as string[]).includes(size)) dungeon.size = size as DungeonSize;
		else problems.push(`a dungeon's size can be ${DUNGEON_SIZES.join(', ')}`);
	} else if (size) {
		if ((SIZES as string[]).includes(size)) opts.size = size as Size;
		else problems.push(`size can be ${SIZES.join(', ')}`);
	}
	const region: RegionOptions = {
		seed: opts.seed,
		water: opts.water === 'coast' || opts.water === 'estuary' ? 'coast' : opts.water === 'none' ? 'none' : 'river',
		side: opts.side,
		terrain: terrainSet ? opts.terrain : REGION_DEFAULTS.terrain,
		land: opts.land,
		name: opts.name,
	};
	return { map, opts, ship, dungeon, building, region, outdoor, explore, plain, problems };
}

// The block's body with `key` set to `value`: the first line for that key is rewritten, or a line is added.
export function setKey(src: string, key: Key, value: string): string {
	const lines = src.replace(/\n$/, '').split('\n');
	const re = new RegExp(`^\\s*${key}\\s*[:=]`, 'i');
	const i = lines.findIndex((l) => re.test(l));
	const line = `${key}: ${value}`;
	if (i >= 0) lines[i] = line;
	else if (lines.length === 1 && lines[0] === '') lines[0] = line;
	else lines.push(line);
	return lines.join('\n') + '\n';
}

// Replace the body between a block's fences, given the note and the fence lines. Null when the lines no longer
// hold a mapsmith block (the note changed since it was drawn).
export function editBlock(note: string, lineStart: number, lineEnd: number, edit: (body: string) => string): string | null {
	const lines = note.split('\n');
	if (!/^\s*(`{3,}|~{3,})\s*mapsmith\b/.test(lines[lineStart] ?? '') || lineEnd <= lineStart) return null;
	const body = lines.slice(lineStart + 1, lineEnd).join('\n');
	const next = edit(body + '\n').replace(/\n$/, '');
	return [...lines.slice(0, lineStart + 1), ...next.split('\n'), ...lines.slice(lineEnd)].join('\n');
}

// A seed people can read back and type again.
const SYL = ['ash', 'bel', 'cor', 'dun', 'el', 'fen', 'gar', 'hol', 'is', 'jor', 'kel', 'lom', 'mar', 'nor', 'ost', 'pel', 'quin', 'ros', 'sel', 'tam', 'ul', 'ver', 'wen', 'yar'];
export function newSeed(rand: () => number = Math.random): string {
	const s = () => SYL[Math.floor(rand() * SYL.length)] as string;
	return `${s()}${s()}-${Math.floor(rand() * 900 + 100)}`;
}

// The note a place gets when it's clicked: what the map says about it, ready to write on.
export function placeNote(t: Town, p: Place, mapNote: string): string {
	const link = mapNote.replace(/\.md$/, '');
	const inside = buildingFor(p.kind);
	// a town's keep is the dungeon keep, small
	const block = inside
		? ['map: building', `kind: ${inside}`, `seed: ${t.opts.seed}-${p.n}`, `name: ${p.name}`, ...(p.keeper ? [`keeper: ${p.keeper}`] : [])]
		: p.kind === 'keep' ? ['map: dungeon', 'kind: keep', 'size: lair', `seed: ${t.opts.seed}-${p.n}`, `name: ${p.name}`] : null;
	// and a town's temple has the dead under it
	const below = p.kind === 'temple' ? ['map: dungeon', 'kind: crypt', 'size: lair', `seed: ${t.opts.seed}-${p.n}-below`, `name: The crypt under ${p.name.replace(/^The /, 'the ')}`] : null;
	return [
		'---',
		`town: "${t.name}"`,
		`place: ${p.n}`,
		`kind: ${p.label.toLowerCase()}`,
		...(p.keeper ? [`keeper: "${p.keeper}"`] : []),
		'---',
		`# ${p.name}`,
		'',
		`*${p.label} in ${t.name}, number ${p.n} on the [[${link}|map]].*`,
		'',
		...(p.keeper ? [`**Kept by** ${p.keeper}.`, ''] : []),
		p.detail,
		'',
		'## Hook',
		'',
		p.hook,
		'',
		...(block ? ['## Inside', '', '```mapsmith', ...block, '```', ''] : []),
		...(below ? ['## Below', '', '```mapsmith', ...below, '```', ''] : []),
		'## Notes',
		'',
		'',
	].join('\n');
}

// A room's note, on a ship or in a dungeon: the deck it's on, what the card said, with its hazards and salvage in bold.
export function roomNote(ship: string, deck: string | undefined, r: RoomInfo, mapNote: string, what: 'ship' | 'dungeon' | 'building' = 'ship'): string {
	const link = mapNote.replace(/\.md$/, '');
	return [
		'---',
		`${what}: "${ship}"`,
		...(deck ? [`deck: "${deck}"`] : []),
		`room: ${r.num}`,
		'---',
		`# ${r.name}`,
		'',
		`*Room ${r.num}${deck ? ` on the ${deck.toLowerCase()}` : ''} of ${ship}, on the [[${link}|map]].*`,
		'',
		...r.notes
			.split('\n')
			.filter(Boolean)
			.flatMap((l) => [l.replace(/^(Hazard|Salvage|Treasure|Way in|Hook|Inside|Hidden): /, '**$1:** '), '']),
		'## Notes',
		'',
		'',
	].join('\n');
}

export const noteName = (p: Pick<Place, 'name' | 'n'>) => p.name.replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || `Place ${p.n}`;

// The note a settlement or a ruin on a region map gets: what the map says, and the map of the place itself.
export function regionNote(R: Region, s: Site, mapNote: string): string {
	const link = mapNote.replace(/\.md$/, '');
	return [
		'---',
		`region: "${R.name}"`,
		`place: ${s.n}`,
		`kind: ${s.label.toLowerCase()}`,
		'---',
		`# ${s.name}`,
		'',
		`*${s.label} in ${R.name.replace(/^The /, 'the ')}, number ${s.n} on the [[${link}|map]].*`,
		'',
		s.line,
		'',
		s.kind === 'settlement' ? '## The town' : '## Inside',
		'',
		'```mapsmith',
		...siteBlock(R, s),
		'```',
		'',
		'## Notes',
		'',
		'',
	].join('\n');
}

// The note a numbered spot on an outdoor map gets: what the map says, and the hook.
export function outdoorNote(O: Outdoor, s: Spot, mapNote: string): string {
	const link = mapNote.replace(/\.md$/, '');
	return [
		'---',
		`map: "${O.name}"`,
		`spot: ${s.n}`,
		`kind: ${s.label.toLowerCase()}`,
		'---',
		`# ${s.name}`,
		'',
		`*${s.label} on ${O.name.replace(/^The /, 'the ')}, number ${s.n} on the [[${link}|map]].*`,
		'',
		s.line,
		'',
		'## Hook',
		'',
		s.hook,
		'',
		'## Notes',
		'',
		'',
	].join('\n');
}
