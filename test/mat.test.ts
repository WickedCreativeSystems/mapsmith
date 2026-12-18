import { describe, it, expect } from 'vitest';
import { battleLayout, matLayout, matLink, BATTLE_COLS, BATTLE_ROWS, MAT_W, MAT_H, MAT_INSET, SQUARE } from '../src/mat';

describe('a map on the table mat', () => {
	it('fits a wide map inside the trimmed edge, centred', () => {
		const L = matLayout(30, 20);
		expect(L.turn).toBe(false);
		expect(L.h).toBe(Math.round(MAT_H * MAT_INSET));
		expect(L.w).toBe(Math.round(L.h * 1.5));
		expect(L.x * 2 + L.w).toBe(MAT_W);
		expect(L.y * 2 + L.h).toBe(MAT_H);
	});
	it('fits a very wide map by its width', () => {
		const L = matLayout(60, 10);
		expect(L.w).toBe(Math.round(MAT_W * MAT_INSET));
		expect(L.h).toBeLessThan(MAT_H * MAT_INSET);
	});
	it('turns a tall map a quarter so its long side runs along the mat', () => {
		const L = matLayout(20, 40);
		expect(L.turn).toBe(true);
		expect(L.w).toBeGreaterThan(L.h);
		expect(L).toEqual({ ...matLayout(40, 20), turn: true });
	});
	it('opens the template with the picture in its one slot', () => {
		const u = new URL(matLink('https://bulkhead.bananafest-destiny.com/api/print/abc.jpg'));
		expect(u.host).toBe('www.zazzle.com');
		expect(u.searchParams.get('pd')).toBe('256860632184863266');
		expect(u.searchParams.get('t_map_iid')).toBe('https://bulkhead.bananafest-destiny.com/api/print/abc.jpg');
	});
});

describe('a battle map on the mat at an inch a square', () => {
	it('cuts a big map to the middle squares that fit', () => {
		const B = battleLayout(36, 24);
		expect(B.turn).toBe(false);
		expect(B.cut).toBe(true);
		expect([B.cols, B.rows]).toEqual([BATTLE_COLS, BATTLE_ROWS]);
		expect([B.ox, B.oy]).toEqual([3, 5]);
		expect([B.w, B.h]).toEqual([BATTLE_COLS * SQUARE, BATTLE_ROWS * SQUARE]);
		expect(B.x * 2 + B.w).toBe(MAT_W);
		expect(B.y * 2 + B.h).toBe(MAT_H);
	});
	it('turns a tall map so its long side runs along the mat', () => {
		const B = battleLayout(20, 40);
		expect(B.turn).toBe(true);
		expect([B.matCols, B.matRows]).toEqual([40, 20]);
		expect([B.cols, B.rows]).toEqual([30, 14]);
		expect([B.ox, B.oy]).toEqual([5, 3]);
	});
	it('centres a small map whole, nothing cut', () => {
		const B = battleLayout(12, 8);
		expect(B.cut).toBe(false);
		expect([B.ox, B.oy, B.cols, B.rows]).toEqual([0, 0, 12, 8]);
		expect(B.x).toBe((MAT_W - 12 * SQUARE) / 2);
		expect(B.y).toBe((MAT_H - 8 * SQUARE) / 2);
	});
	it('keeps the squares on the mat within its edge', () => {
		expect(BATTLE_COLS * SQUARE).toBeLessThanOrEqual(MAT_W);
		expect(BATTLE_ROWS * SQUARE).toBeLessThanOrEqual(MAT_H);
	});
});
