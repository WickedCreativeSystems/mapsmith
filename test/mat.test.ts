import { describe, it, expect } from 'vitest';
import { battleLayout, matLayout, matLink, posterLayout, posterLink, posterPlan, posterPpi, BATTLE_COLS, BATTLE_ROWS, MAT_W, MAT_H, MAT_INSET, SQUARE, POSTER_MAX_W, POSTER_MAX_H, POSTER_PIXELS, POSTER_PLAIN_W, POSTER_PLAIN_H, POSTER_PPI } from '../src/mat';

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

describe('a map on a photo print (poster)', () => {
	it('sends a 3 by 2 print with the whole battle map at an inch a square and paper round it', () => {
		const P = posterLayout(30, 14);
		expect(P.turn).toBe(false);
		expect(P.cut).toBe(false);
		expect([P.W, P.H]).toEqual([32, 32 / 1.5]);
		expect(P.x * 2 + P.cols).toBe(P.W);
		expect(P.y * 2 + P.rows).toBeCloseTo(P.H);
	});
	it('grows a tall-ish map sideways to 3 by 2', () => {
		const P = posterLayout(20, 18);
		expect([P.W, P.H]).toEqual([30, 20]);
		expect(P.y).toBe(1);
	});
	it('turns a tall map and cuts one too big for a 60 by 40 print', () => {
		const P = posterLayout(50, 80);
		expect(P.turn).toBe(true);
		expect(P.cut).toBe(true);
		expect([P.cols, P.rows]).toEqual([POSTER_MAX_W - 2, POSTER_MAX_H - 2]);
		expect([P.W, P.H]).toEqual([POSTER_MAX_W, POSTER_MAX_H]);
	});
	it('keeps the picture under the pixel limit and sharp on small prints', () => {
		expect(posterPpi(30, 20)).toBe(POSTER_PPI);
		expect(posterPpi(60, 40) ** 2 * 2400).toBeLessThanOrEqual(POSTER_PIXELS);
	});
	it('draws the map SVG at the size it lands on the print, unturned', () => {
		const P = posterPlan(14, 30, true);
		expect(P.turn).toBe(true);
		expect([P.sw, P.sh]).toEqual([14 * P.ppi, 30 * P.ppi]);
		const Q = posterPlan(400, 300, false);
		expect([Q.W, Q.H]).toEqual([POSTER_PLAIN_W, POSTER_PLAIN_H]);
		expect(Q.bh).toBeCloseTo(POSTER_PLAIN_H - 3);
	});
	it('opens the photo print template sized by the link', () => {
		const u = new URL(posterLink('https://bulkhead.bananafest-destiny.com/api/print/abc.jpg', 32, 32 / 1.5));
		expect(u.searchParams.get('pd')).toBe('256517224451175773');
		expect(u.searchParams.get('size')).toBe('[32.0000,21.3333]');
		expect(u.searchParams.get('t_map_iid')).toBe('https://bulkhead.bananafest-destiny.com/api/print/abc.jpg');
	});
});
