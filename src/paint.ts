// Which painted textures go where. The pictures themselves are in textures.ts.

import type { DungeonKind, DungeonTheme } from './dungeon';
import { SHIP_LIGHT, type Paint, type ShipPalette } from './ship/svg';
import type { TownPaint } from './render';
import type { OutdoorPaint } from './outdoor';
import { BAY, CAVE, COBBLE, GRASS, GRATE, PLATE, ROCK, STONE, WATER, WOOD } from './textures';
import * as T from './themes';

const DIM = 0.38;

interface Themed {
	floor: string;
	around: string;
	/** the floor is dark, so walls, doors and fittings are drawn light whatever the reader's theme */
	darkFloor?: boolean;
	fittings: NonNullable<Paint['fittings']>;
}

const THEMED: Record<Exclude<DungeonTheme, 'stone'>, Themed> = {
	sewer: { floor: T.SEWER_FLOOR, around: T.SEWER_AROUND, darkFloor: true, fittings: { stroke: '#120a08', fill: '#b9a58c', accent: '#7d6a55' } },
	ice: { floor: T.ICE_FLOOR, around: T.ICE_AROUND, fittings: { stroke: '#0b2a44', fill: '#e8f6fb', accent: '#9fc9dc' } },
	forge: { floor: T.FORGE_FLOOR, around: T.FORGE_AROUND, darkFloor: true, fittings: { stroke: '#0a0706', fill: '#a8a29a', accent: '#d9762b' } },
	temple: { floor: T.TEMPLE_FLOOR, around: T.TEMPLE_AROUND, fittings: { stroke: '#3a2408', fill: '#f3dfae', accent: '#b98a3c' } },
	fungal: { floor: T.FUNGAL_FLOOR, around: T.FUNGAL_AROUND, darkFloor: true, fittings: { stroke: '#04110f', fill: '#9fd8cc', accent: '#5aa596' } },
	sunken: { floor: T.SUNKEN_FLOOR, around: T.SUNKEN_AROUND, fittings: { stroke: '#0c1a14', fill: '#cfd8b8', accent: '#7f9a78' } },
};

export function dungeonPaint(kind: DungeonKind, dark: boolean, theme: DungeonTheme = 'stone'): Paint {
	const dim = dark ? DIM : 0;
	if (theme !== 'stone') {
		const t = THEMED[theme];
		const d = dark ? (t.darkFloor ? 0.18 : DIM) : 0; // a dark floor is dimmed less
		// a keep stands in the open: the theme is its yard, and its buildings stay flagstone so they can be told from it
		if (kind === 'keep') return { floor: STONE, byTint: { 8: t.floor }, around: t.around, fittings: t.fittings, dim: d };
		return { floor: t.floor, around: t.around, sunk: true, fittings: t.fittings, dim: d };
	}
	if (kind === 'keep') return { floor: STONE, byTint: { 8: CAVE }, around: GRASS, dim };
	return { floor: kind === 'mine' ? CAVE : STONE, around: ROCK, sunk: true, dim };
}

/** True when a theme's floor is dark, so the plan's lines are drawn in the light inks. */
export const darkFloor = (theme: DungeonTheme): boolean => theme !== 'stone' && !!THEMED[theme].darkFloor;

/** a building's floors are boards, and a cellar's are stone with rock round it */
export function buildingPaint(cellar: boolean, dark: boolean): Paint {
	const dim = dark ? DIM : 0;
	return cellar ? { floor: STONE, around: ROCK, sunk: true, dim } : { floor: WOOD, around: COBBLE, dim };
}

export function townPaint(dark: boolean): TownPaint {
	return { grass: GRASS, cobble: COBBLE, water: WATER, strength: dark ? 0.45 : 1 };
}

/** Grass in the open, packed dirt on the road and the trail, rock for the boulders. */
export function outdoorPaint(dark: boolean): OutdoorPaint {
	return { grass: GRASS, dirt: CAVE, rock: ROCK, strength: dark ? 0.45 : 1 };
}

/** A ship in steel: plated rooms, grated corridors, heavy plate in the engine rooms and holds, out in black space. */
export function shipPainted(dark: boolean): ShipPalette {
	const paint: Paint = { floor: PLATE, corridor: GRATE, byTint: { 3: BAY, 6: BAY }, space: true, dim: dark ? 0.3 : 0, fittings: { stroke: '#15191e', fill: '#7d8793', accent: '#4e5761' } };
	return {
		...SHIP_LIGHT,
		bg: '#05070d', floor: '#c9ced4', corridor: '#9aa1a9', grid: 'rgba(10,14,20,0.22)',
		wall: '#1b1f24', hull: '#b9c3ce', door: '#e0a030', airlock: '#e0603a', hatch: '#e0a030', window: '#8fd0ff',
		text: '#0e1216', badge: '#fffaf0', badgeInk: '#7a2e1f',
		paint,
	};
}
