import { describe, expect, it } from 'vitest';
import { DUNGEON_KINDS, DUNGEON_THEMES, generateDungeon } from '../src/dungeon';
import { darkFloor, dungeonPaint } from '../src/paint';
import { toString } from '../src/render';
import { DUNGEON_LIGHT, renderDeck } from '../src/ship/svg';
import { STONE } from '../src/textures';
import * as T from '../src/themes';

describe('dungeon themes', () => {
	it('stone is what a dungeon was painted with before themes', () => {
		for (const kind of DUNGEON_KINDS) expect(dungeonPaint(kind, false, 'stone')).toEqual(dungeonPaint(kind, false));
		expect(dungeonPaint('crypt', false).floor).toBe(STONE);
	});

	it('every other theme has its own floor and its own rock, in every kind of dungeon', () => {
		const floors = new Set<string>(), rocks = new Set<string>();
		for (const theme of DUNGEON_THEMES.filter((t) => t !== 'stone')) {
			const up = theme.toUpperCase() as Uppercase<typeof theme>;
			const crypt = dungeonPaint('crypt', false, theme), keep = dungeonPaint('keep', false, theme);
			expect(crypt.floor).toBe(T[`${up}_FLOOR`]);
			expect(crypt.around).toBe(T[`${up}_AROUND`]);
			expect(dungeonPaint('mine', false, theme).floor).toBe(crypt.floor);
			// a keep: the theme is the yard, the buildings stay flagstone
			expect(keep.floor).toBe(STONE);
			expect(keep.byTint).toEqual({ 8: crypt.floor });
			expect(keep.sunk).toBeFalsy();
			floors.add(crypt.floor); rocks.add(crypt.around!);
		}
		expect(floors.size).toBe(6);
		expect(rocks.size).toBe(6);
	});

	it('dims a dark floor less in a dark theme, and not at all in a light one', () => {
		expect(darkFloor('forge')).toBe(true);
		expect(darkFloor('ice')).toBe(false);
		expect(darkFloor('stone')).toBe(false);
		expect(dungeonPaint('crypt', true, 'forge').dim).toBeLessThan(dungeonPaint('crypt', true, 'ice').dim!);
		expect(dungeonPaint('crypt', false, 'forge').dim).toBe(0);
	});

	it('the textures are small pictures, and all twelve together stay under 170 KB', () => {
		const all = Object.values(T);
		expect(all.length).toBe(12);
		for (const uri of all) expect(uri.startsWith('data:image/jpeg;base64,/9j/')).toBe(true);
		expect(all.join('').length * 0.75).toBeLessThan(170_000);
	});

	it('a themed map draws with the theme and nothing of the old floor', () => {
		const deck = generateDungeon('lair', 'crypt', 'saltmarch').decks[0]!;
		const svg = toString(renderDeck(deck, { palette: { ...DUNGEON_LIGHT, paint: dungeonPaint('crypt', false, 'sunken') }, id: 't' }));
		expect(svg).toContain(T.SUNKEN_FLOOR);
		expect(svg).toContain(T.SUNKEN_AROUND);
		expect(svg).not.toContain(STONE);
	});
});
