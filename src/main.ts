import { App, Editor, MarkdownPostProcessorContext, MarkdownRenderChild, Notice, Platform, Plugin, PluginSettingTab, SettingDefinitionItem, TFile, base64ToArrayBuffer, normalizePath, requestUrl } from 'obsidian';
import { price } from './sale';
import { BUILDING_KINDS, CELLAR, buildingFor, generateBuilding } from './building';
import { DUNGEON_KINDS, DUNGEON_SIZES, DUNGEON_THEMES, generateDungeon } from './dungeon';
import { SHIP_SIZES, editBlock, newSeed, noteName, outdoorNote, parseBlock, placeNote, regionNote, roomNote, setKey, type BuildingOptions, type DungeonOptions, type Key, type ShipOptions } from './block';
import { DARK, LIGHT, renderTown, toDom, toString, type Node as SvgNode } from './render';
import { generateOutdoor, renderOutdoor, outdoorPalette, type OutdoorOptions } from './outdoor';
import { REGION_WATERS, generateRegion, renderRegion, type RegionOptions } from './region';
import { ProPreview } from './preview';
import { hashSeed } from './rng';
import { generate, type GenResult } from './ship/generate';
import { badgeSpots, bounds, keyEntries, type Deck, type RoomInfo } from './ship/model';
import { atlasCollection, collectionFile, type AtlasPlace } from './atlas';
import { boarding, explore, onEntering, type Explored } from './explore';
import { DUNGEON_DARK, DUNGEON_LIGHT, SHIP_DARK, SHIP_LIGHT, renderDeck, type ShipPalette } from './ship/svg';
import { buildingPaint, darkFloor, dungeonPaint, outdoorPaint, shipPainted, townPaint } from './paint';
import { SIZES, TERRAINS, WATERS, generateTown, type Place, type Town } from './town';
import { onTheWay, walk } from './townplay';
import { BATTLE_COLS, BATTLE_ROWS, SQUARE, battleLayout, drawMat, drawPoster, matLayout, matLink, posterLink, posterPlan } from './mat';
import { gridPixels, outdoorUvttData, regionUvttData, svgToPng, townMetres, townUvttData, uvttData, type UVTT } from './vtt';

/** "Click" on a desktop, "Tap" on a phone or tablet, for the hints under the maps. */
const click = () => (Platform.isMobile ? 'Tap' : 'Click');

const SIZE_TEXT: Record<string, string> = { hamlet: 'Hamlet', village: 'Village', town: 'Town', 'large-town': 'Large town', city: 'City' };
const WATER_TEXT: Record<string, string> = { none: 'No water', river: 'River', coast: 'Coast', estuary: 'River mouth', lake: 'Lake' };
const REGION_WATER_TEXT: Record<string, string> = { river: 'River', coast: 'Coast', none: 'Inland' };
const SIDE_TEXT: Record<string, string> = { north: 'Sea to the north', south: 'Sea to the south', east: 'Sea to the east', west: 'Sea to the west' };
const OUTDOOR_TEXT: Record<string, string> = { road: 'Forest road', river: 'River crossing', chasm: 'Chasm plateaus' };
const TERRAIN_TEXT: Record<string, string> = { flat: 'Flat', hills: 'Hills', mountains: 'Mountains' };
const SHIP_TEXT: Record<string, string> = { shuttle: 'Shuttle', corvette: 'Corvette', freighter: 'Freighter', station: 'Station' };
const DUNGEON_TEXT: Record<string, string> = { lair: 'Lair', dungeon: 'Dungeon', deep: 'Deep', crypt: 'Crypt', keep: 'Keep', mine: 'Mine', stone: 'Stone', sewer: 'Sewer', ice: 'Ice', forge: 'Forge', temple: 'Sandstone', fungal: 'Fungal', sunken: 'Sunken' };
const BUILDING_TEXT: Record<string, string> = { inn: 'Inn', tavern: 'Tavern', shop: 'Shop', smithy: 'Smithy', temple: 'Temple', guild: 'Guildhall', bathhouse: 'Bathhouse', library: 'Library', barracks: 'Barracks', stables: 'Stables', theatre: 'Playhouse', mill: 'Mill' };

/** Where a VTT key is checked, and mailed again. The only places the plugin goes online. */
export const SERVER = 'https://bulkhead.bananafest-destiny.com';
/** Where Mapsmith Pro is sold. */
export const BUY = 'https://bananafestdestiny.itch.io/mapsmith-pro';
/** The plugin's own Pro link: a 302 to BUY, so the site's log counts clicks from Obsidian. */
export const BUY_OBSIDIAN = `${SERVER}/go/pro/obsidian`;

interface Settings {
	key: string;
	vtt: boolean;
}

export default class MapsmithPlugin extends Plugin {
	settings: Settings = { key: '', vtt: false };
	/** Where the buy links in notices and the preview go. The web page sets it back to BUY, which its own counter watches. */
	buy = BUY_OBSIDIAN;
	/** The room just walked into in solo play, so the redrawn map opens on it. */
	entered: { path: string; num: number } | null = null;

	async onload() {
		this.registerMarkdownCodeBlockProcessor('mapsmith', (src, el, ctx) => {
			ctx.addChild(new TownMap(this, el, ctx, src));
		});
		this.addCommand({
			id: 'insert-town',
			name: 'Insert a town map',
			editorCallback: (editor: Editor) => editor.replaceSelection(`\`\`\`mapsmith\nseed: ${newSeed()}\nsize: town\nwater: river\n\`\`\`\n`),
		});
		this.addCommand({
			id: 'insert-region',
			name: 'Insert a region map',
			editorCallback: (editor: Editor) => editor.replaceSelection(`\`\`\`mapsmith\nmap: region\nseed: ${newSeed()}\nwater: river\nterrain: hills\n\`\`\`\n`),
		});
		this.addCommand({
			id: 'insert-ship',
			name: 'Insert a ship map',
			editorCallback: (editor: Editor) => editor.replaceSelection(`\`\`\`mapsmith\nmap: ship\nseed: ${newSeed()}\nsize: corvette\nmood: derelict\n\`\`\`\n`),
		});
		this.addCommand({
			id: 'insert-dungeon',
			name: 'Insert a dungeon map',
			editorCallback: (editor: Editor) => editor.replaceSelection(`\`\`\`mapsmith\nmap: dungeon\nseed: ${newSeed()}\nsize: dungeon\nkind: crypt\n\`\`\`\n`),
		});
		this.addCommand({
			id: 'insert-outdoor',
			name: 'Insert an outdoor battle map',
			editorCallback: (editor: Editor) => editor.replaceSelection(`\`\`\`mapsmith\nmap: outdoor\nseed: ${newSeed()}\nkind: road\n\`\`\`\n`),
		});
		this.addCommand({
			id: 'insert-building',
			name: 'Insert the inside of a building',
			editorCallback: (editor: Editor) => editor.replaceSelection(`\`\`\`mapsmith\nmap: building\nseed: ${newSeed()}\nkind: inn\n\`\`\`\n`),
		});
		this.settings = Object.assign({ key: '', vtt: false }, (await this.loadData()) as Partial<Settings> | null);
		this.addSettingTab(new MapsmithSettingTab(this.app, this));
	}

	/** Rewrites the block's body. False when the block can't be found where it was drawn. */
	async edit(el: HTMLElement, ctx: MarkdownPostProcessorContext, edit: (body: string) => string): Promise<boolean> {
		const info = ctx.getSectionInfo(el);
		const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
		if (!info || !(file instanceof TFile)) return false;
		let ok = false;
		await this.app.vault.process(file, (data) => {
			const out = editBlock(data, info.lineStart, info.lineEnd, edit);
			if (out === null) return data;
			ok = true;
			return out;
		});
		return ok;
	}

	/** Opens a place's note, writing it first if it isn't there yet. It sits in a folder named after the town
	 *  or ship, beside the note with the map. */
	async openNote(folder: string, name: string, text: () => string, sourcePath: string) {
		const { vault, workspace } = this.app;
		const at = sourcePath.lastIndexOf('/');
		const dir = normalizePath(`${at < 0 ? '' : sourcePath.slice(0, at + 1)}${folder}`);
		const path = normalizePath(`${dir}/${name}.md`);
		let file = vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) {
			if (!vault.getAbstractFileByPath(dir)) await vault.createFolder(dir);
			file = await vault.create(path, text());
		}
		if (file instanceof TFile) await workspace.getLeaf(true).openFile(file);
	}

	/** Asks the server whether the key in settings is good, turns VTT saving on or off by the answer, and says it in words. */
	async checkKey(): Promise<string> {
		const r = await requestUrl({ url: `${SERVER}/api/mapsmith/key`, method: 'POST', contentType: 'application/json', body: JSON.stringify({ key: this.settings.key }), throw: false }).catch(() => null);
		if (r?.status !== 200) return 'Could not check the key. Check the connection and try again.';
		const got = r.json as { ok?: boolean; sold?: boolean; buy?: string };
		if (got.sold === false) return 'Mapsmith Pro isn\'t sold yet.';
		this.settings.vtt = !!got.ok;
		await this.saveData(this.settings);
		if (got.ok) return 'Good key. Save for virtual tabletop and Save for Atlas VTT are on in this vault.';
		return `itch doesn't know that key for Mapsmith Pro. Paste the address of your download page, or the key at the end of it.${got.buy ? ` Keys are at ${got.buy}` : ''}`;
	}

	/** Mails the key again to the address that bought it. The server says the same whether or not it did. */
	async mailKey(email: string): Promise<string> {
		const r = await requestUrl({ url: `${SERVER}/api/mapsmith/key/mail`, method: 'POST', contentType: 'application/json', body: JSON.stringify({ email }), throw: false }).catch(() => null);
		return r?.status === 200 ? 'If that address bought Mapsmith Pro, its key is on the way. Look in your mail in a minute.' : 'Could not ask for the key. Check the connection and try again.';
	}

	/** The two save buttons under a map: a picture, free, and a Universal VTT file with Pro. `make` draws the players' map when one is pressed. */
	saveButtons(root: HTMLElement, sourcePath: string, make: () => { data: UVTT; svg: SvgNode; name: string; more?: string; places?: AtlasPlace[]; battle?: boolean }) {
		const tools = root.createDiv({ cls: 'mapsmith-tools' });
		const on = (text: string, what: string, go: (m: ReturnType<typeof make>) => Promise<void>) => {
			const b = tools.createEl('button', { text });
			b.addEventListener('click', () => {
				b.disabled = true;
				Promise.resolve()
					.then(() => go(make()))
					.catch((e: unknown) => new Notice(`Could not save the ${what}: ${e instanceof Error ? e.message : String(e)}`))
					.finally(() => (b.disabled = false));
			});
		};
		on('Save as picture', 'picture', (m) => this.savePng(m.data, m.svg, m.name, sourcePath));
		on('Save for virtual tabletop', 'VTT file', (m) => this.saveVtt(m.data, m.svg, m.name, sourcePath, m.more));
		on('Save for Atlas VTT', 'Atlas VTT collection', (m) => this.saveAtlas(m.data, m.svg, m.name, sourcePath, m.places ?? []));
		on('Print as table mat', 'mat', (m) => this.printMat(m.data, m.svg, m.battle));
		on('Print as poster', 'poster', (m) => this.printPoster(m.data, m.svg, m.battle));
	}

	/** Sends the whole map as a 3 by 2 picture to Mapsmith's server (kept a week) and opens Zazzle's photo print sized to
	 *  it: a battle map at an inch a square, up to 60 by 40 inches; any other map at 36 by 24. Free, like the mat. */
	async printPoster(data: UVTT, svg: SvgNode, battle = false) {
		const { x: w, y: h } = data.resolution.map_size;
		const P = posterPlan(w, h, battle);
		svg.a.width = P.sw;
		svg.a.height = P.sh;
		const note = new Notice('Laying the map out on the poster...', 0);
		try {
			const jpeg = await drawPoster(toString(svg), P, battle);
			const r = await requestUrl({ url: `${SERVER}/api/print`, method: 'POST', contentType: 'image/jpeg', body: jpeg, throw: false });
			const url = r.status === 200 ? (r.json as { url?: string }).url : undefined;
			if (!url) throw new Error(`the server said ${r.status}`);
			const link = posterLink(url, P.W, P.H);
			const opened = window.open(link);
			const more = opened ? '' : ` If it did not open, here is the link: ${link}`;
			const inches = (v: number) => String(Math.round(v * 10) / 10);
			const what = battle
				? ` at an inch a square, with a grid for miniatures.${P.cut ? ` Your map is ${w} by ${h} squares and the biggest print holds ${P.cols} by ${P.rows}, so the middle of it is on it.` : ''}`
				: '.';
			new Notice(`Opened Zazzle with your map on a ${inches(P.W)} by ${inches(P.H)} inch photo print${what} Zazzle prints and ships it; Mapsmith gets 10% of the price. The picture stays on our server for a week.${more}`, opened ? 12000 : 0);
		} finally {
			note.hide();
		}
	}

	/** Lays the map out on Zazzle's desk mat, sends that picture to Mapsmith's server (kept a week), and opens Zazzle's
	 *  page for the mat with it on. Free; Zazzle prints, ships and takes the money. */
	async printMat(data: UVTT, svg: SvgNode, battle = false) {
		const { x: w, y: h } = data.resolution.map_size;
		// the SVG at the size it is drawn on the mat, so it is drawn sharp rather than stretched; a battle map at an inch a square
		let sw: number, sh: number, cut = '';
		if (battle) {
			[sw, sh] = [w * SQUARE, h * SQUARE];
			const B = battleLayout(w, h);
			if (B.cut) cut = ` Your map is ${w} by ${h} squares and the mat holds ${BATTLE_COLS} by ${BATTLE_ROWS} at an inch a square, so the middle ${B.cols} by ${B.rows} is on it.`;
		} else {
			const L = matLayout(w, h);
			[sw, sh] = L.turn ? [L.h, L.w] : [L.w, L.h];
		}
		svg.a.width = sw;
		svg.a.height = sh;
		const note = new Notice('Laying the map out on the mat...', 0);
		try {
			const jpeg = await drawMat(toString(svg), sw, sh, battle);
			const r = await requestUrl({ url: `${SERVER}/api/print`, method: 'POST', contentType: 'image/jpeg', body: jpeg, throw: false });
			const url = r.status === 200 ? (r.json as { url?: string }).url : undefined;
			if (!url) throw new Error(`the server said ${r.status}`);
			const link = matLink(url);
			// a browser may stop a tab opened this long after the click; then the link is in the notice
			const opened = window.open(link);
			const more = opened ? '' : ` If it did not open, here is the link: ${link}`;
			const scale = battle ? ' at an inch a square, with a grid for miniatures.' : '.';
			new Notice(`Opened Zazzle with your map on a 31.5 by 15.5 inch desk mat${scale}${cut} Zazzle prints and ships it; Mapsmith gets 10% of the price. The picture stays on our server for a week.${more}`, opened ? 12000 : 0);
		} finally {
			note.hide();
		}
	}

	/** Draws `svg` at the size of the map's squares; the svg's viewBox must cover the whole of them. Gives the PNG as base64. */
	async drawPng(data: UVTT, svg: SvgNode): Promise<string> {
		const { x: w, y: h } = data.resolution.map_size;
		const px = (data.resolution.pixels_per_grid = gridPixels(w, h));
		svg.a.width = w * px;
		svg.a.height = h * px;
		return svgToPng(toString(svg), w * px, h * px);
	}

	/** Writes an Atlas VTT collection next to the note: the players' map as a scene with its walls, doors and lights, and a
	 *  numbered pin on each place that opens the place's note, packed in the zip. Atlas's Import collection reads it. Pro. */
	async saveAtlas(data: UVTT, svg: SvgNode, name: string, sourcePath: string, places: AtlasPlace[]) {
		if (!this.settings.vtt) return this.proPreview(data, svg, places.length);
		const png = new Uint8Array(base64ToArrayBuffer(await this.drawPng(data, svg)));
		const sha256 = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('');
		const zip = await atlasCollection({ name, uvtt: data, png, places, now: Date.now(), uid: crypto.randomUUID() }, sha256);
		const path = this.beside(sourcePath, collectionFile(name).replace(/\.zip$/, ''), 'zip');
		const bin = zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer;
		const old = this.app.vault.getAbstractFileByPath(path);
		if (old instanceof TFile) await this.app.vault.modifyBinary(old, bin);
		else await this.app.vault.createBinary(path, bin);
		const pins = places.length ? ` ${places.length} numbered pins open each place's note.` : '';
		new Notice(`Saved ${path}. In Atlas VTT: Asset manager, the menu beside the collection name, Import collection.${pins}`, 12000);
	}

	/** A file beside the note, named after the map. */
	beside(sourcePath: string, name: string, ext: string): string {
		const at = sourcePath.lastIndexOf('/');
		return normalizePath(`${at < 0 ? '' : sourcePath.slice(0, at + 1)}${name.replace(/[\\/:*?"<>|#^[\]]/g, '')}.${ext}`);
	}

	/** Writes the players' map as a PNG next to the note, named with its squares (Owlbear Rodeo reads them from the name). Free. */
	async savePng(data: UVTT, svg: SvgNode, name: string, sourcePath: string) {
		const { x: w, y: h } = data.resolution.map_size;
		const bin = base64ToArrayBuffer(await this.drawPng(data, svg));
		const path = this.beside(sourcePath, `${name}-${w}x${h}`, 'png');
		const old = this.app.vault.getAbstractFileByPath(path);
		if (old instanceof TFile) await this.app.vault.modifyBinary(old, bin);
		else await this.app.vault.createBinary(path, bin);
		const more = this.settings.vtt ? '' : ` To bring the walls and doors with it into Roll20 or Foundry, see Save for virtual tabletop: ${this.buy}`;
		new Notice(`Saved ${path}, ${w} by ${h} squares of ${data.resolution.pixels_per_grid} pixels.${more}`);
	}

	/** Without a key: what the file would carry, drawn over this map. `pins` is given for Atlas VTT. The web page has its own. */
	async proPreview(data: UVTT, svg: SvgNode, pins?: number) {
		new ProPreview(this.app, data, await this.drawPng(data, svg), this.buy, pins).open();
	}

	/** Writes a Universal VTT file next to the note: the players' map, its walls, doors and lights. */
	async saveVtt(data: UVTT, svg: SvgNode, name: string, sourcePath: string, more = '') {
		if (!this.settings.vtt) return this.proPreview(data, svg);
		data.image = await this.drawPng(data, svg);
		const path = this.beside(sourcePath, name, 'dd2vtt');
		const old = this.app.vault.getAbstractFileByPath(path);
		if (old instanceof TFile) await this.app.vault.modify(old, JSON.stringify(data));
		else await this.app.vault.create(path, JSON.stringify(data));
		new Notice(`Saved ${path}.${more} Roll20 takes it from Create Page, Upload Background (walls and lights need a paid Roll20 plan); Foundry reads it with the Universal Battlemap Importer module.`);
	}
}

class TownMap extends MarkdownRenderChild {
	town: Town | null = null;
	picked = -1;

	constructor(
		readonly plugin: MapsmithPlugin,
		el: HTMLElement,
		readonly ctx: MarkdownPostProcessorContext,
		readonly src: string,
	) {
		super(el);
	}

	onload() {
		this.draw();
		// light and dark themes get their own ink
		this.registerEvent(this.plugin.app.workspace.on('css-change', () => this.draw()));
	}

	set(key: Key, value: string) {
		void this.plugin.edit(this.containerEl, this.ctx, (body) => setKey(body, key, value)).then((ok) => {
			if (!ok) new Notice('Mapsmith could not find this block in the note. Edit it by hand.');
		});
	}

	/** Painted uses the texture pictures; Plain is inked by code alone */
	lookToggle(bar: HTMLElement, plain: boolean) {
		const look = bar.createEl('button', { text: plain ? 'Plain' : 'Painted', cls: 'mapsmith-toggle' });
		look.toggleClass('is-on', !plain);
		look.setAttr('aria-label', plain ? 'Inked by code alone. Press for the painted textures' : 'Painted textures. Press for the plain inked map, drawn by code alone');
		look.addEventListener('click', () => this.set('look', plain ? 'painted' : 'plain'));
	}

	draw() {
		const root = this.containerEl;
		root.empty();
		root.addClass('mapsmith');
		const { map, opts, ship, dungeon, building, region, outdoor, explore: walked, plain, problems } = parseBlock(this.src);
		if (map === 'ship') {
			this.drawShip(root, ship, problems, plain);
			return;
		}
		if (map === 'dungeon') {
			this.drawDungeon(root, dungeon, problems, plain);
			return;
		}
		if (map === 'building') {
			this.drawBuilding(root, building, problems, plain);
			return;
		}
		if (map === 'region') {
			this.drawRegion(root, region, problems, plain);
			return;
		}
		if (map === 'outdoor') {
			this.drawOutdoor(root, outdoor, problems, plain);
			return;
		}
		const t = generateTown(opts);
		this.town = t;

		const bar = root.createDiv({ cls: 'mapsmith-bar' });
		const size = bar.createEl('select', { cls: 'dropdown' });
		for (const s of SIZES) size.createEl('option', { text: SIZE_TEXT[s], value: s });
		size.value = opts.size;
		size.addEventListener('change', () => this.set('size', size.value));
		const water = bar.createEl('select', { cls: 'dropdown' });
		for (const w of WATERS) water.createEl('option', { text: WATER_TEXT[w], value: w });
		water.value = opts.water;
		water.addEventListener('change', () => this.set('water', water.value));
		const terrain = bar.createEl('select', { cls: 'dropdown' });
		for (const k of TERRAINS) terrain.createEl('option', { text: TERRAIN_TEXT[k], value: k });
		terrain.value = opts.terrain;
		terrain.addEventListener('change', () => this.set('terrain', terrain.value));
		const walls = bar.createEl('button', { text: opts.walls ? 'Walls' : 'No walls', cls: 'mapsmith-toggle' });
		walls.toggleClass('is-on', opts.walls);
		walls.addEventListener('click', () => this.set('walls', opts.walls ? 'no' : 'yes'));
		const green = opts.land === 'green';
		const land = bar.createEl('button', { text: green ? 'Green' : 'Parchment', cls: 'mapsmith-toggle' });
		land.toggleClass('is-on', green);
		land.setAttr('aria-label', 'How the country around the town is painted');
		land.addEventListener('click', () => this.set('land', green ? 'parchment' : 'green'));
		const play = bar.createEl('button', { text: 'Explore', cls: 'mapsmith-toggle' });
		play.toggleClass('is-on', walked !== null);
		play.setAttr('aria-label', walked ? 'Show the whole map' : 'Play it alone: you start at place 1, and every other place stays unknown until you walk there');
		play.addEventListener('click', () => this.set('explore', walked ? 'off' : 'on'));
		this.lookToggle(bar, plain);
		const again = bar.createEl('button', { text: 'New town', cls: 'mod-cta' });
		again.addEventListener('click', () => this.set('seed', newSeed()));
		if (problems.length) root.createDiv({ cls: 'mapsmith-problem', text: problems.join('. ') + '.' });

		const dark = document.body.hasClass('theme-dark');
		const frame = root.createDiv({ cls: 'mapsmith-map' });
		const solo = walked ? walk(t, walked) : undefined;
		if (solo) {
			const came = this.plugin.entered;
			if (came?.path === this.ctx.sourcePath) {
				this.picked = came.num - 1;
				this.plugin.entered = null;
			}
			const left = solo.ways.length ? ` ${click()} a question mark to walk there.` : '';
			root.insertBefore(createDiv({ cls: 'mapsmith-hint', text: `${solo.seen.size} of ${t.places.length} places visited.${left}` }), frame);
		}
		const svg = toDom(renderTown(t, { palette: dark ? DARK : LIGHT, walked: solo, paint: plain ? undefined : townPaint(dark) }), frame);
		if (solo)
			svg.addEventListener('click', (ev) => {
				const way = (ev.target as Element | null)?.closest('[data-enter]');
				if (!way) return;
				const num = Number(way.getAttribute('data-enter'));
				this.plugin.entered = { path: this.ctx.sourcePath, num };
				this.set('explore', [...(walked ?? []), num].sort((a, b) => a - b).join(', '));
			});
		const card = root.createDiv({ cls: 'mapsmith-card' });
		const key = root.createEl('ol', { cls: 'mapsmith-key' });
		const items = t.places.map((p) => {
			const li = key.createEl('li');
			li.createSpan({ cls: 'mapsmith-key-name', text: p.name });
			li.createSpan({ cls: 'mapsmith-key-label', text: p.label });
			if (solo && !solo.seen.has(p.n)) li.hide();
			return li;
		});
		this.plugin.saveButtons(root, this.ctx.sourcePath, () => {
			// the players' map: no numbers, and the squares it is cut into run past the edge to a whole one
			const data = townUvttData(t, 0), m = townMetres(t);
			const pic = renderTown(t, { palette: LIGHT, labels: false, paint: plain ? undefined : townPaint(false) });
			pic.a.viewBox = `0 0 ${(data.resolution.map_size.x * m) / t.mpu} ${(data.resolution.map_size.y * m) / t.mpu}`;
			const k = t.mpu / m;
			const places = t.places.map((p) => ({ n: p.n, x: p.at.x * k, y: p.at.y * k, path: `${t.name}/${noteName(p)}.md`, text: placeNote(t, p, this.ctx.sourcePath) }));
			return { data, svg: pic, name: t.name, more: ` One square is ${m} metres.`, places };
		});
		this.pickable(svg, items, (i) => {
			const p = i < 0 || (solo && !solo.seen.has(i + 1)) ? undefined : t.places[i];
			this.drawCard(card, t, p, solo && p && p.n > 1 ? onTheWay(t.opts.seed, p.n) : undefined);
		});
	}

	/** The country around the towns: every settlement and ruin is numbered, and its note holds its own map. */
	drawRegion(root: HTMLElement, o: RegionOptions, problems: string[], plain = false) {
		const R = generateRegion(o);
		const bar = root.createDiv({ cls: 'mapsmith-bar' });
		const water = bar.createEl('select', { cls: 'dropdown' });
		for (const w of REGION_WATERS) water.createEl('option', { text: REGION_WATER_TEXT[w], value: w });
		water.value = o.water;
		water.addEventListener('change', () => this.set('water', water.value));
		if (o.water === 'coast') {
			const side = bar.createEl('select', { cls: 'dropdown' });
			for (const k of Object.keys(SIDE_TEXT)) side.createEl('option', { text: SIDE_TEXT[k], value: k });
			side.value = o.side;
			side.addEventListener('change', () => this.set('side', side.value));
		}
		const terrain = bar.createEl('select', { cls: 'dropdown' });
		for (const k of TERRAINS) terrain.createEl('option', { text: TERRAIN_TEXT[k], value: k });
		terrain.value = o.terrain;
		terrain.addEventListener('change', () => this.set('terrain', terrain.value));
		const green = o.land === 'green';
		const land = bar.createEl('button', { text: green ? 'Green' : 'Parchment', cls: 'mapsmith-toggle' });
		land.toggleClass('is-on', green);
		land.addEventListener('click', () => this.set('land', green ? 'parchment' : 'green'));
		this.lookToggle(bar, plain);
		const again = bar.createEl('button', { text: 'New region', cls: 'mod-cta' });
		again.addEventListener('click', () => this.set('seed', newSeed()));
		if (problems.length) root.createDiv({ cls: 'mapsmith-problem', text: problems.join('. ') + '.' });

		const dark = document.body.hasClass('theme-dark');
		const frame = root.createDiv({ cls: 'mapsmith-map' });
		const svg = toDom(renderRegion(R, { palette: dark ? DARK : LIGHT, paint: plain ? undefined : townPaint(dark) }), frame);
		const card = root.createDiv({ cls: 'mapsmith-card' });
		const key = root.createEl('ol', { cls: 'mapsmith-key' });
		const items = R.sites.map((s) => {
			const li = key.createEl('li');
			li.createSpan({ cls: 'mapsmith-key-name', text: s.name });
			li.createSpan({ cls: 'mapsmith-key-label', text: s.label });
			return li;
		});
		this.plugin.saveButtons(root, this.ctx.sourcePath, () => ({
			// the players' map: the names but no numbers, one square a kilometre
			data: regionUvttData(R, 0),
			svg: renderRegion(R, { palette: LIGHT, labels: false, paint: plain ? undefined : townPaint(false) }),
			name: R.name,
			more: ' One square is a kilometre.',
			places: R.sites.map((s) => ({ n: s.n, x: (s.at.x * R.km) / R.w, y: (s.at.y * R.km) / R.w, path: `${R.name}/${noteName(s)}.md`, text: regionNote(R, s, this.ctx.sourcePath) })),
		}));
		this.pickable(svg, items, (i) => {
			card.empty();
			const s = R.sites[i];
			if (!s) {
				card.createDiv({ cls: 'mapsmith-hint', text: `${click()} a number to see the place. Its note has a map of the town, or of the ruin.` });
				return;
			}
			const head = card.createDiv({ cls: 'mapsmith-card-head' });
			head.createSpan({ cls: 'mapsmith-card-n', text: String(s.n) });
			head.createSpan({ cls: 'mapsmith-card-name', text: s.name });
			card.createDiv({ cls: 'mapsmith-card-sub', text: s.label });
			card.createDiv({ text: s.line });
			card.createDiv({ cls: 'mapsmith-card-sub', text: s.kind === 'settlement' ? 'Its note has a map of the town.' : 'Its note has a map of what lies inside.' });
			const open = card.createEl('button', { text: 'Open its note' });
			open.addEventListener('click', () => void this.plugin.openNote(R.name, noteName(s), () => regionNote(R, s, this.ctx.sourcePath), this.ctx.sourcePath));
		});
	}

	/** A battle map out in the country, five feet a square: each numbered spot has a line and a hook, and its own note. */
	drawOutdoor(root: HTMLElement, o: OutdoorOptions, problems: string[], plain = false) {
		const O = generateOutdoor(o);
		const bar = root.createDiv({ cls: 'mapsmith-bar' });
		const kind = bar.createEl('select', { cls: 'dropdown' });
		for (const k of Object.keys(OUTDOOR_TEXT)) kind.createEl('option', { text: OUTDOOR_TEXT[k], value: k });
		kind.value = o.kind;
		kind.addEventListener('change', () => this.set('kind', kind.value));
		this.lookToggle(bar, plain);
		const again = bar.createEl('button', { text: 'New map', cls: 'mod-cta' });
		again.addEventListener('click', () => this.set('seed', newSeed()));
		if (problems.length) root.createDiv({ cls: 'mapsmith-problem', text: problems.join('. ') + '.' });

		const dark = document.body.hasClass('theme-dark');
		const frame = root.createDiv({ cls: 'mapsmith-map' });
		const svg = toDom(renderOutdoor(O, { palette: outdoorPalette(dark), paint: plain ? undefined : outdoorPaint(dark) }), frame);
		const card = root.createDiv({ cls: 'mapsmith-card' });
		const key = root.createEl('ol', { cls: 'mapsmith-key' });
		const items = O.spots.map((s) => {
			const li = key.createEl('li');
			li.createSpan({ cls: 'mapsmith-key-name', text: s.name });
			li.createSpan({ cls: 'mapsmith-key-label', text: s.label });
			return li;
		});
		this.plugin.saveButtons(root, this.ctx.sourcePath, () => ({
			// the players' map: no numbers, no title and no grid (the tabletop draws its own)
			battle: true,
			data: outdoorUvttData(O, 0),
			svg: renderOutdoor(O, { palette: outdoorPalette(false), labels: false, title: false, grid: false, paint: plain ? undefined : outdoorPaint(false) }),
			name: O.name,
			more: ' One square is five feet.',
			places: O.spots.map((s) => ({ n: s.n, x: s.at.x, y: s.at.y, path: `${O.name}/${noteName(s)}.md`, text: outdoorNote(O, s, this.ctx.sourcePath) })),
		}));
		this.pickable(svg, items, (i) => {
			card.empty();
			const s = O.spots[i];
			if (!s) {
				card.createDiv({ cls: 'mapsmith-hint', text: `${click()} a number to see the spot and its hook.` });
				return;
			}
			const head = card.createDiv({ cls: 'mapsmith-card-head' });
			head.createSpan({ cls: 'mapsmith-card-n', text: String(s.n) });
			head.createSpan({ cls: 'mapsmith-card-name', text: s.name });
			card.createDiv({ cls: 'mapsmith-card-sub', text: s.label });
			card.createDiv({ text: s.line });
			card.createDiv({ text: `Hook: ${s.hook}` });
			const open = card.createEl('button', { text: 'Open its note' });
			open.addEventListener('click', () => void this.plugin.openNote(O.name, noteName(s), () => outdoorNote(O, s, this.ctx.sourcePath), this.ctx.sourcePath));
		});
	}

	/** Clicking a number on the map or a line of the key picks that place; the pick lasts through a redraw. */
	pickable(svg: SVGElement, items: HTMLElement[], show: (i: number) => void) {
		const pick = (i: number) => {
			this.picked = i;
			svg.querySelectorAll('.is-picked').forEach((e) => e.removeClass('is-picked'));
			svg.querySelectorAll(`[data-place="${i}"]`).forEach((e) => e.addClass('is-picked'));
			items.forEach((li, k) => li.toggleClass('is-picked', k === i));
			show(i);
		};
		items.forEach((li, i) =>
			li.addEventListener('click', () => {
				pick(i);
				// the card sits above the list; on a phone a pick low in the list would leave it off screen (center, not nearest: the mobile header floats over the top)
				const card = svg.closest('.mapsmith')?.querySelector('.mapsmith-card');
				const r = card?.getBoundingClientRect();
				if (card && r && (r.top < 80 || r.bottom > (card.ownerDocument.defaultView?.innerHeight ?? 0))) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
			}),
		);
		svg.addEventListener('click', (ev) => {
			const hit = (ev.target as Element | null)?.closest('[data-place]');
			if (hit) pick(Number(hit.getAttribute('data-place')));
		});
		if (this.picked >= 0 && this.picked < items.length) pick(this.picked);
		else show(-1);
	}

	drawShip(root: HTMLElement, o: ShipOptions, problems: string[], plain = false) {
		const s = generate(o.size, o.mood, hashSeed(o.seed));
		const at = Math.min(o.deck, s.decks.length) - 1;
		const deck = s.decks[at];
		if (!deck) return;

		const bar = root.createDiv({ cls: 'mapsmith-bar' });
		const size = bar.createEl('select', { cls: 'dropdown' });
		for (const k of SHIP_SIZES) size.createEl('option', { text: SHIP_TEXT[k], value: k });
		size.value = o.size;
		size.addEventListener('change', () => this.set('size', size.value));
		if (s.decks.length > 1) {
			const decks = bar.createEl('select', { cls: 'dropdown' });
			s.decks.forEach((d, i) => decks.createEl('option', { text: d.name, value: String(i + 1) }));
			decks.value = String(at + 1);
			decks.addEventListener('change', () => this.set('deck', decks.value));
		}
		const wreck = o.mood === 'derelict';
		const mood = bar.createEl('button', { text: wreck ? 'Derelict' : 'Intact', cls: 'mapsmith-toggle' });
		mood.toggleClass('is-on', wreck);
		mood.addEventListener('click', () => this.set('mood', wreck ? 'intact' : 'derelict'));
		const solo = this.soloPlay(bar, deck, o.explore, o.found, boarding(deck), (num) => onEntering(o.seed, o.mood, o.size, num));
		this.lookToggle(bar, plain);
		const again = bar.createEl('button', { text: 'New ship', cls: 'mod-cta' });
		again.addEventListener('click', () => this.set('seed', newSeed()));
		if (problems.length) root.createDiv({ cls: 'mapsmith-problem', text: problems.join('. ') + '.' });

		const dark = document.body.hasClass('theme-dark');
		const id = `ms${hashSeed(`${o.seed}:${o.size}:${o.mood}:${at}`).toString(36)}`;
		this.drawPlan(root, s, deck, wreck ? 'What happened here' : 'Who is aboard', plain ? (dark ? SHIP_DARK : SHIP_LIGHT) : shipPainted(dark), id, 'ship', solo);
	}

	drawDungeon(root: HTMLElement, o: DungeonOptions, problems: string[], plain = false) {
		const made = generateDungeon(o.size, o.kind, o.seed);
		const s = o.name ? { ...made, name: o.name } : made;
		const deck = s.decks[0];
		if (!deck) return;
		const bar = root.createDiv({ cls: 'mapsmith-bar' });
		for (const [k, list] of [['size', DUNGEON_SIZES], ['kind', DUNGEON_KINDS], ['theme', DUNGEON_THEMES]] as const) {
			const sel = bar.createEl('select', { cls: 'dropdown' });
			if (k === 'theme') sel.setAttr('aria-label', 'Theme');
			for (const v of list) sel.createEl('option', { text: DUNGEON_TEXT[v] ?? v, value: v });
			sel.value = o[k];
			sel.addEventListener('change', () => this.set(k, sel.value));
		}
		const solo = this.soloPlay(bar, deck, o.explore, o.found, [], (num) => onEntering(o.seed, o.kind, o.size, num));
		this.lookToggle(bar, plain);
		const again = bar.createEl('button', { text: 'New dungeon', cls: 'mod-cta' });
		again.addEventListener('click', () => this.set('seed', newSeed()));
		if (problems.length) root.createDiv({ cls: 'mapsmith-problem', text: problems.join('. ') + '.' });

		const dark = document.body.hasClass('theme-dark');
		// a theme with a dark floor takes the light inks, whichever theme Obsidian is in
		const pal = dark || (!plain && darkFloor(o.theme)) ? DUNGEON_DARK : DUNGEON_LIGHT;
		const id = `ms${hashSeed(`${o.seed}:${o.size}:${o.kind}:${o.theme}`).toString(36)}`;
		// a keep stands in the open; a crypt and a mine are cut into rock
		this.drawPlan(root, s, deck, 'What happened here', { ...pal, rock: o.kind !== 'keep' ? pal.rock : undefined, paint: plain ? undefined : dungeonPaint(o.kind, dark, o.theme) }, id, 'dungeon', solo);
	}

	drawBuilding(root: HTMLElement, o: BuildingOptions, problems: string[], plain = false) {
		const s = generateBuilding(o.kind, o.seed, o.name, o.keeper);
		const at = Math.min(o.floor, s.decks.length) - 1;
		const deck = s.decks[at];
		if (!deck) return;
		const bar = root.createDiv({ cls: 'mapsmith-bar' });
		const kind = bar.createEl('select', { cls: 'dropdown' });
		for (const v of BUILDING_KINDS) kind.createEl('option', { text: BUILDING_TEXT[v] ?? v, value: v });
		kind.value = o.kind;
		kind.addEventListener('change', () => this.set('kind', kind.value));
		if (s.decks.length > 1) {
			const floors = bar.createEl('select', { cls: 'dropdown' });
			s.decks.forEach((d, i) => floors.createEl('option', { text: d.name, value: String(i + 1) }));
			floors.value = String(at + 1);
			floors.addEventListener('change', () => this.set('deck', floors.value));
		}
		// upstairs, you come in at the top of the stairs, and in the cellar at the foot of the ladder
		const solo = this.soloPlay(bar, deck, o.explore, o.found, at ? boarding(deck) : [], (num) => onEntering(o.seed, 'building', 'lair', num));
		this.lookToggle(bar, plain);
		const again = bar.createEl('button', { text: 'New building', cls: 'mod-cta' });
		again.addEventListener('click', () => this.set('seed', newSeed()));
		if (problems.length) root.createDiv({ cls: 'mapsmith-problem', text: problems.join('. ') + '.' });

		const dark = document.body.hasClass('theme-dark');
		const id = `ms${hashSeed(`${o.seed}:${o.kind}:${at}`).toString(36)}`;
		this.drawPlan(root, s, deck, 'About the place', { ...(dark ? DUNGEON_DARK : DUNGEON_LIGHT), rock: undefined, floorKind: deck.name === CELLAR ? 'stone' : 'wood', paint: plain ? undefined : buildingPaint(deck.name === CELLAR, dark) }, id, 'building', solo);
	}

	/** The Explore button. In solo play, also what has been seen, and what was inside each room walked into,
	 *  on its card and in its note, and a search for secret doors. */
	soloPlay(bar: HTMLElement, deck: Deck, explored: number[] | null, found: number[], from: [number, number][], inside: (num: number) => string) {
		const on = explored !== null;
		const play = bar.createEl('button', { text: 'Explore', cls: 'mapsmith-toggle' });
		play.toggleClass('is-on', on);
		play.setAttr('aria-label', on ? 'Show the whole map' : 'Play it alone: every room stays dark until you go in');
		play.addEventListener('click', () => this.set('explore', on ? 'off' : 'on'));
		if (!explored) return undefined;
		const fog = explore(deck, explored, from, found);
		const start = explore(deck, [], from).rooms;
		for (const r of keyEntries(deck)) {
			const k = deck.key[r.id];
			if (k && fog.rooms.has(r.id) && !start.has(r.id)) k.notes = `${k.notes}\nInside: ${inside(r.num)}`;
		}
		// a 5 or 6 on a d6 finds whatever is hidden in the room's walls; a room with nothing hidden says so
		const search = (num: number) => {
			const roll = 1 + Math.floor(Math.random() * 6);
			const more = [...found, num].sort((a, b) => a - b);
			if (roll < 5) new Notice(`You rolled ${roll}. You search the walls and find nothing.`);
			else if (explore(deck, explored, from, more).found.size > fog.found.size) {
				new Notice(`You rolled ${roll}. A stone gives under your hand: a secret door!`);
				this.set('found', more.join(', '));
			} else new Notice(`You rolled ${roll} and tried every stone. There is nothing hidden here.`);
		};
		return { fog, search, enter: (num: number) => this.set('explore', [...explored, num].sort((a, b) => a - b).join(', ')) };
	}

	// The part a ship, a dungeon and a building share: the name, the story, the map, the card and the key.
	drawPlan(root: HTMLElement, s: GenResult, deck: Deck, summary: string, palette: ShipPalette, id: string, what: 'ship' | 'dungeon' | 'building', solo?: { fog: Explored; enter: (num: number) => void; search: (num: number) => void }) {
		root.createDiv({ cls: 'mapsmith-title', text: s.decks.length > 1 ? `${s.name}, ${deck.name.toLowerCase()}` : s.name });
		const rooms = keyEntries(deck);
		if (solo) {
			const came = this.plugin.entered;
			if (came?.path === this.ctx.sourcePath) {
				this.picked = rooms.findIndex((r) => r.num === came.num);
				this.plugin.entered = null;
			}
			const left = solo.fog.ways.length ? ` ${click()} a question mark to go through that door.` : solo.fog.rooms.size < rooms.length ? ' No open door leads on. The rest is behind secret doors: open a room and search it.' : '';
			root.createDiv({ cls: 'mapsmith-hint', text: `${solo.fog.rooms.size} of ${rooms.length} rooms explored.${left}` });
		}
		const story = root.createEl('details', { cls: 'mapsmith-story' });
		story.createEl('summary', { text: summary });
		for (const para of s.brief.split('\n\n')) story.createEl('p', { text: para });

		const frame = root.createDiv({ cls: 'mapsmith-map' });
		const svg = toDom(renderDeck(deck, { palette, id, fog: solo?.fog }), frame);
		const card = root.createDiv({ cls: 'mapsmith-card' });
		const key = root.createEl('ol', { cls: 'mapsmith-key' });
		const items = rooms.map((r) => {
			const li = key.createEl('li');
			li.createSpan({ cls: 'mapsmith-key-name', text: r.name });
			// the list's own count would skip the dark rooms, so each line carries its room's number
			li.setAttr('value', String(r.num));
			if (solo && !solo.fog.rooms.has(r.id)) li.hide();
			return li;
		});
		if (solo)
			svg.addEventListener('click', (ev) => {
				const way = (ev.target as Element | null)?.closest('[data-enter]');
				if (!way) return;
				const num = Number(way.getAttribute('data-enter'));
				// the room you walk into is the one shown once the note draws the map again
				this.plugin.entered = { path: this.ctx.sourcePath, num };
				solo.enter(num);
			});
		const ship = s.name.replace(/^Derelict — /, '');
		const deckName = s.decks.length > 1 ? deck.name : undefined;
		this.plugin.saveButtons(root, this.ctx.sourcePath, () => ({
			battle: true,
			data: uvttData(deck, 0),
			svg: renderDeck(deck, { palette, id: 'vtt', players: true }),
			name: deckName ? `${ship} ${deckName}` : ship,
			places: planPlaces(deck, rooms, ship, deckName, what, this.ctx.sourcePath),
		}));
		this.pickable(svg, items, (i) => {
			const r = i < 0 ? undefined : rooms[i];
			this.drawRoom(card, r, ship, deckName, what, solo && r && solo.fog.rooms.has(r.id) && deck.doors.some((k) => k.kind === 'secret') ? () => solo.search(r.num) : undefined);
		});
	}

	drawRoom(card: HTMLElement, r: RoomInfo | undefined, ship: string, deck: string | undefined, what: 'ship' | 'dungeon' | 'building' = 'ship', search?: () => void) {
		card.empty();
		if (!r) {
			card.createDiv({ cls: 'mapsmith-hint', text: `${click()} a number${Platform.isMobile ? ', or a name in the list below,' : ''} to see what is in that room.` });
			return;
		}
		const head = card.createDiv({ cls: 'mapsmith-card-head' });
		head.createSpan({ cls: 'mapsmith-card-n', text: String(r.num) });
		head.createSpan({ cls: 'mapsmith-card-name', text: r.name });
		for (const line of r.notes.split('\n').filter(Boolean)) {
			// "Hazard: ..." and the like get the same tag as a town's hook
			const m = /^(Hazard|Salvage|Treasure|Way in|Hook|Inside|Hidden): (.*)$/.exec(line);
			const div = card.createDiv({ cls: m ? 'mapsmith-card-hook' : '' });
			if (m) {
				div.createSpan({ cls: 'mapsmith-card-tag', text: m[1] as string });
				div.appendText(m[2] as string);
			} else div.setText(line);
		}
		const open = card.createEl('button', { text: 'Open its note' });
		if (search) card.createEl('button', { text: 'Search for secret doors' }).addEventListener('click', search);
		const folder = deck ? `${ship}/${deck}` : ship;
		open.addEventListener('click', () => void this.plugin.openNote(folder, noteName({ name: `${r.num} ${r.name}`, n: r.num }), () => roomNote(ship, deck, r, this.ctx.sourcePath, what), this.ctx.sourcePath));
	}

	drawCard(card: HTMLElement, t: Town, p: Place | undefined, way?: string) {
		card.empty();
		if (!p) {
			card.createDiv({ cls: 'mapsmith-hint', text: `${click()} a number or a building with one to see who's there.` });
			return;
		}
		const head = card.createDiv({ cls: 'mapsmith-card-head' });
		head.createSpan({ cls: 'mapsmith-card-n', text: String(p.n) });
		head.createSpan({ cls: 'mapsmith-card-name', text: p.name });
		card.createDiv({ cls: 'mapsmith-card-sub', text: p.keeper ? `${p.label}, kept by ${p.keeper}` : p.label });
		card.createDiv({ text: p.detail });
		const hook = card.createDiv({ cls: 'mapsmith-card-hook' });
		hook.createSpan({ cls: 'mapsmith-card-tag', text: 'Hook' });
		hook.appendText(p.hook);
		if (way) {
			const on = card.createDiv({ cls: 'mapsmith-card-hook' });
			on.createSpan({ cls: 'mapsmith-card-tag', text: 'On the way' });
			on.appendText(way);
		}
		if (buildingFor(p.kind) || p.kind === 'keep') card.createDiv({ cls: 'mapsmith-card-sub', text: p.kind === 'temple' ? 'Its note has a plan of the inside, and of the crypt below.' : 'Its note has a plan of the inside.' });
		const open = card.createEl('button', { text: 'Open its note' });
		open.addEventListener('click', () => void this.plugin.openNote(t.name, noteName(p), () => placeNote(t, p, this.ctx.sourcePath), this.ctx.sourcePath));
	}
}

class MapsmithSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: MapsmithPlugin) {
		super(app, plugin);
	}
	getSettingDefinitions(): SettingDefinitionItem[] {
		const p = this.plugin;
		return [
			{
				name: 'Pro key',
				desc: 'The address of your itch download page for Mapsmith Pro, or the key at the end of it. It turns on Save for virtual tabletop and Save for Atlas VTT under every map: towns, regions, ships, dungeons and the inside of buildings. Mapsmith Pro is $6, once, at bananafestdestiny.itch.io/mapsmith-pro. Check asks this plugin\'s server once, and saving stays on after that, offline too. The key is kept in this vault\'s plugin folder.',
				render: (setting) => {
					if (!p.settings.vtt) setting.descEl.createDiv().createEl('a', { text: `Get a key on itch, ${price()}`, href: `${SERVER}/go/pro/settings` });
					const said = setting.descEl.createDiv({ cls: 'mapsmith-said' });
					setting
						.addText((t) =>
							t.setPlaceholder('Download page address or key').setValue(p.settings.key).onChange(async (v) => {
								p.settings.key = v.trim();
								await p.saveData(p.settings);
							}),
						)
						.addButton((b) => b.setButtonText('Check').onClick(async () => said.setText(await p.checkKey())));
				},
			},
			{
				name: 'Lost your key?',
				desc: 'Type the email you bought Mapsmith Pro with, and its key is mailed there.',
				render: (setting) => {
					let email = '';
					const said = setting.descEl.createDiv({ cls: 'mapsmith-said' });
					setting
						.addText((t) => t.setPlaceholder('you@example.com').onChange((v) => (email = v.trim())))
						.addButton((b) => b.setButtonText('Mail my key').onClick(async () => said.setText(await p.mailKey(email))));
				},
			},
			{
				name: 'More from the same maker',
				desc: 'DM Screen, Mapsmith Pro, Solo Oracle Pro and Bulkhead, the four paid tools, come together in one bundle on itch.',
				render: (setting) => {
					setting.descEl.createDiv().createEl('a', { text: 'All four paid tools in one bundle on itch', href: 'https://bulkhead.bananafest-destiny.com/go/bundle/mapsmith-settings' });
				},
			},
		];
	}
}

/** A plan's numbered rooms for Atlas: each pin where the map draws the room's number, in squares of the saved map (it has
 *  one square of margin, as uvttData frames it), opening the note Open its note would write. */
function planPlaces(deck: Deck, rooms: (RoomInfo & { id: number })[], ship: string, deckName: string | undefined, what: 'ship' | 'dungeon' | 'building', sourcePath: string): AtlasPlace[] {
	const b = bounds(deck), spots = badgeSpots(deck);
	if (!b) return [];
	const folder = deckName ? `${ship}/${deckName}` : ship;
	return rooms.flatMap((r) => {
		const at = spots.get(r.id);
		if (!at) return [];
		return [{ n: r.num, x: at.x - (b.x0 - 1), y: at.y - 0.45 - (b.y0 - 1), path: `${folder}/${noteName({ name: `${r.num} ${r.name}`, n: r.num })}.md`, text: roomNote(ship, deckName, r, sourcePath, what) }];
	});
}
