import { describe, expect, it } from 'vitest';
import { onSale, price } from '../src/sale';

describe('holiday sale window', () => {
	it('shows the list price before, the sale price inside, the list price after', () => {
		expect(price(Date.UTC(2026, 11, 18, 5, 59))).toBe('$6 once');
		expect(price(Date.UTC(2026, 11, 18, 6, 0))).toBe('$4.50 until 26 Dec (25% off)');
		expect(onSale(Date.UTC(2026, 11, 27, 5, 59))).toBe(true);
		expect(price(Date.UTC(2026, 11, 27, 6, 0))).toBe('$6 once');
	});
});
