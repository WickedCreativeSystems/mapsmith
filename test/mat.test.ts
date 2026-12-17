import { describe, it, expect } from 'vitest';
import { matLayout, matLink, MAT_W, MAT_H, MAT_INSET } from '../src/mat';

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
