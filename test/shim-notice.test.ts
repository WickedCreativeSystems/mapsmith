import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Notice } from './obsidian-shim';

// The web page and the demo run the plugin over this shim, so a Notice method the plugin calls and the shim lacks
// breaks the button on the live site (17 Dec: Print as table mat said "h.hide is not a function").
describe('the shim Notice', () => {
	it('has every method of Obsidian\'s Notice', () => {
		const d = readFileSync(new URL('../node_modules/obsidian/obsidian.d.ts', import.meta.url), 'utf8');
		const cls = /export class Notice \{([\s\S]*?)\n\}/.exec(d)![1]!;
		const names = [...cls.matchAll(/^\s+(\w+)\(/gm)].map((m) => m[1]).filter((n) => n !== 'constructor');
		expect(names.length).toBeGreaterThan(0);
		const n = new Notice('x');
		for (const name of names) expect(typeof (n as unknown as Record<string, unknown>)[name!], name).toBe('function');
	});
});
