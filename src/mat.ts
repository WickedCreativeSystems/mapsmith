// Print as table mat (17 Dec): the map laid out on Zazzle's desk mat (31.5 by 15.5 inches), sent to Mapsmith's server for
// a week, and opened in Zazzle's create page, where the person orders it. Zazzle prints and ships it; the template is ours.

/** The mat's print area in pixels: Zazzle's desk mat is 1.909 to 1. */
export const MAT_W = 4200, MAT_H = 2200;
/** How much of the print area the map may fill: Zazzle fits the picture to the mat with its edge trimmed, so a map
 *  drawn to the very edge loses its ends. Measured on the template, 17 Dec. */
export const MAT_INSET = 0.82;
/** Battle maps print at an inch a square, the size miniatures stand on. Zazzle's preview of a test grid (18 Dec) showed
 *  31.6 by 14.9 squares of 125 pixels across the 31.5 by 15.5 inch mat, so 125 pixels is about an inch. */
export const SQUARE = 125;
/** The squares that fit on the mat at that size, clear of its stitched edge. */
export const BATTLE_COLS = 30, BATTLE_ROWS = 14;

/** Where a battle map `cols` by `rows` squares goes on the mat at an inch a square: turned a quarter if it is taller than
 *  wide, centred, and if it is bigger than the mat, cut to the middle `cols` by `rows` that fit. `ox`, `oy` are the squares
 *  cut off the map's left and top (as it lies on the mat); `x`, `y`, `w`, `h` the part on the mat, in pixels. */
export function battleLayout(cols: number, rows: number) {
	const turn = rows > cols;
	const [mc, mr] = turn ? [rows, cols] : [cols, rows];
	const c = Math.min(mc, BATTLE_COLS), r = Math.min(mr, BATTLE_ROWS);
	const w = c * SQUARE, h = r * SQUARE;
	return { turn, matCols: mc, matRows: mr, cols: c, rows: r, ox: Math.floor((mc - c) / 2), oy: Math.floor((mr - r) / 2),
		x: Math.round((MAT_W - w) / 2), y: Math.round((MAT_H - h) / 2), w, h, cut: c < mc || r < mr };
}

const MEMBER = '238836030431501326', TEMPLATE = '256860632184863266';

/** Where a map `w` by `h` pixels goes on the mat: turned a quarter if it is taller than wide, as big as fits, centred. */
export function matLayout(w: number, h: number): { turn: boolean; x: number; y: number; w: number; h: number } {
	const turn = h > w;
	const [mw, mh] = turn ? [h, w] : [w, h];
	const k = Math.min((MAT_W * MAT_INSET) / mw, (MAT_H * MAT_INSET) / mh);
	const dw = Math.round(mw * k), dh = Math.round(mh * k);
	return { turn, x: Math.round((MAT_W - dw) / 2), y: Math.round((MAT_H - dh) / 2), w: dw, h: dh };
}

/** Zazzle's create page for the mat with this picture on it. */
export function matLink(picture: string): string {
	return `https://www.zazzle.com/api/create/at-${MEMBER}?ax=Linkover&pd=${TEMPLATE}&ed=true&t_map_iid=${encodeURIComponent(picture)}`;
}

/** Draws the map's SVG (`w` by `h` at its own size; with `battle`, at an inch a square, gridded and cut to fit) onto the mat, the rest of the mat in the colour of the map's corner,
 *  and gives the JPEG. */
export async function drawMat(svg: string, w: number, h: number, battle = false): Promise<ArrayBuffer> {
	const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
	try {
		const img = new Image();
		await new Promise<void>((ok, fail) => {
			img.onload = () => ok();
			img.onerror = () => fail(new Error('The map would not draw.'));
			img.src = url;
		});
		const c = createEl('canvas');
		c.width = MAT_W;
		c.height = MAT_H;
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('No canvas to draw on.');
		let L: { x: number; y: number; w: number; h: number };
		ctx.save();
		if (battle) {
			// `w` by `h` here is the map at an inch a square; the part that fits is drawn, the rest cut off
			const B = battleLayout(Math.round(w / SQUARE), Math.round(h / SQUARE));
			L = B;
			ctx.beginPath();
			ctx.rect(B.x, B.y, B.w, B.h);
			ctx.clip();
			ctx.translate(B.x - B.ox * SQUARE, B.y - B.oy * SQUARE);
			if (B.turn) {
				// a quarter turn: the map's width runs down the mat's side, its height along the mat
				ctx.translate(h, 0);
				ctx.rotate(Math.PI / 2);
			}
			ctx.drawImage(img, 0, 0, w, h);
		} else {
			const F = matLayout(w, h);
			L = F;
			if (F.turn) {
				// a quarter turn about the mat's centre: the map's width runs along the mat
				ctx.translate(MAT_W / 2, MAT_H / 2);
				ctx.rotate(Math.PI / 2);
				ctx.drawImage(img, -F.h / 2, -F.w / 2, F.h, F.w);
			} else ctx.drawImage(img, F.x, F.y, F.w, F.h);
		}
		ctx.restore();
		const [r, g, b] = ctx.getImageData(L.x + 2, L.y + 2, 1, 1).data;
		ctx.fillStyle = `rgb(${r},${g},${b})`;
		ctx.fillRect(0, 0, MAT_W, L.y);
		ctx.fillRect(0, L.y + L.h, MAT_W, MAT_H - L.y - L.h);
		ctx.fillRect(0, L.y, L.x, L.h);
		ctx.fillRect(L.x + L.w, L.y, MAT_W - L.x - L.w, L.h);
		if (battle) {
			// the grid, a line on every square, so miniatures have their squares
			ctx.strokeStyle = 'rgba(0,0,0,0.45)';
			ctx.lineWidth = 3;
			ctx.beginPath();
			for (let x = L.x; x <= L.x + L.w + 0.5; x += SQUARE) { ctx.moveTo(x, L.y); ctx.lineTo(x, L.y + L.h); }
			for (let y = L.y; y <= L.y + L.h + 0.5; y += SQUARE) { ctx.moveTo(L.x, y); ctx.lineTo(L.x + L.w, y); }
			ctx.stroke();
		}
		const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
		if (!blob) throw new Error('The mat would not draw.');
		return await blob.arrayBuffer();
	} finally {
		URL.revokeObjectURL(url);
	}
}

// Print as poster (20 Dec): the whole map on Zazzle's custom-size photo print (any size from 4 by 4 to 60 by 40 inches),
// sized by the link. The template's picture slot is 3 by 2 and Zazzle fits it inside whatever size is asked (seen 18 Dec:
// at 30 by 14 the map was cut and had bare paper beside it; at 30 by 20 it filled the print), so the picture we send is
// always 3 by 2 and the size asked is its size in inches: the map at an inch a square, with paper round it in its corner's colour.
const POSTER_TEMPLATE = '256517224451175773';
/** Zazzle's largest photo print, inches. */
export const POSTER_MAX_W = 60, POSTER_MAX_H = 40;
/** A town or region map is not drawn in squares; it goes on a print this size. */
export const POSTER_PLAIN_W = 36, POSTER_PLAIN_H = 24;
/** Pixels in the picture at most: Chrome draws a canvas this big; past it the picture loses an inch's worth of sharpness only. */
export const POSTER_PIXELS = 30e6;
/** Sharpest we draw a poster, pixels an inch. */
export const POSTER_PPI = 150;

/** A battle map `cols` by `rows` squares on a photo print at an inch a square: turned a quarter if taller than wide, a
 *  square of paper round it, the print made 3 by 2 around that. A map too big for a 60 by 40 inch print is cut to the
 *  middle squares that fit, like the mat. Inches throughout: `W`, `H` the print; `x`, `y` where the map's part starts;
 *  `cols`, `rows` the squares printed; `ox`, `oy` the squares cut off the left and top. */
export function posterLayout(cols: number, rows: number) {
	const turn = rows > cols;
	const [mc, mr] = turn ? [rows, cols] : [cols, rows];
	const c = Math.min(mc, POSTER_MAX_W - 2), r = Math.min(mr, POSTER_MAX_H - 2);
	// at least a square of paper all round, then grown to 3 by 2
	let W = c + 2, H = r + 2;
	if (W * 2 < H * 3) W = (H * 3) / 2;
	else H = (W * 2) / 3;
	W = Math.max(W, 6);
	H = Math.max(H, 4);
	return { turn, matCols: mc, matRows: mr, cols: c, rows: r, ox: Math.floor((mc - c) / 2), oy: Math.floor((mr - r) / 2),
		W, H, x: (W - c) / 2, y: (H - r) / 2, cut: c < mc || r < mr };
}

/** Pixels an inch for a print `W` by `H` inches: as sharp as POSTER_PPI, but no more than POSTER_PIXELS in all. */
export function posterPpi(W: number, H: number): number {
	return Math.min(POSTER_PPI, Math.floor(Math.sqrt(POSTER_PIXELS / (W * H))));
}

/** Zazzle's page for the photo print, `W` by `H` inches, with this picture on it. */
export function posterLink(picture: string, W: number, H: number): string {
	const size = encodeURIComponent(`[${W.toFixed(4)},${H.toFixed(4)}]`);
	return `https://www.zazzle.com/api/create/at-${MEMBER}?ax=Linkover&pd=${POSTER_TEMPLATE}&ed=true&t_map_iid=${encodeURIComponent(picture)}&size=${size}`;
}

/** Where a map `w` by `h` (squares for a battle map, else its own units) goes on the poster, in inches, and the pixels an
 *  inch. `sw`, `sh` are the size to draw the map's SVG at, so it is drawn sharp rather than stretched. */
export function posterPlan(w: number, h: number, battle: boolean) {
	let W: number, H: number, turn: boolean, cut = false, cols = 0, rows = 0;
	// the map's box, and the map's own top left (a cut map starts outside its box), and its size as it lies, inches
	let bx: number, by: number, bw: number, bh: number, mx: number, my: number, mw: number, mh: number;
	if (battle) {
		const P = posterLayout(w, h);
		({ W, H, turn, cut, cols, rows } = P);
		[bx, by, bw, bh] = [P.x, P.y, P.cols, P.rows];
		[mx, my] = [P.x - P.ox, P.y - P.oy];
		[mw, mh] = [P.matCols, P.matRows];
	} else {
		[W, H] = [POSTER_PLAIN_W, POSTER_PLAIN_H];
		turn = h > w;
		const [lw, lh] = turn ? [h, w] : [w, h];
		const k = Math.min((W - 3) / lw, (H - 3) / lh);
		[bw, bh] = [lw * k, lh * k];
		[bx, by] = [(W - bw) / 2, (H - bh) / 2];
		[mx, my, mw, mh] = [bx, by, bw, bh];
	}
	const ppi = posterPpi(W, H);
	// the map unturned, in pixels
	const sw = Math.round((turn ? mh : mw) * ppi), sh = Math.round((turn ? mw : mh) * ppi);
	return { W, H, turn, cut, cols, rows, bx, by, bw, bh, mx, my, mw, mh, ppi, sw, sh };
}

/** Draws the map's SVG (sized to posterPlan's `sw` by `sh`) onto a 3 by 2 poster picture and gives the JPEG. A battle
 *  map goes whole at an inch a square with its grid; any other map is fitted to a 36 by 24 inch print. */
export async function drawPoster(svg: string, P: ReturnType<typeof posterPlan>, battle = false): Promise<ArrayBuffer> {
	const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
	try {
		const img = new Image();
		await new Promise<void>((ok, fail) => {
			img.onload = () => ok();
			img.onerror = () => fail(new Error('The map would not draw.'));
			img.src = url;
		});
		const { W, H, turn, cols, rows, bx, by, bw, bh, mx, my, sw: dw, sh: dh, ppi } = P;
		const px = (v: number) => Math.round(v * ppi);
		const c = createEl('canvas');
		c.width = px(W);
		c.height = px(H);
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('No canvas to draw on.');
		ctx.save();
		ctx.beginPath();
		ctx.rect(px(bx), px(by), px(bw), px(bh));
		ctx.clip();
		ctx.translate(px(mx), px(my));
		if (turn) {
			ctx.translate(dh, 0);
			ctx.rotate(Math.PI / 2);
		}
		ctx.drawImage(img, 0, 0, dw, dh);
		ctx.restore();
		const L = { x: px(bx), y: px(by), w: px(bw), h: px(bh) };
		const [r, g, b] = ctx.getImageData(L.x + 2, L.y + 2, 1, 1).data;
		ctx.fillStyle = `rgb(${r},${g},${b})`;
		ctx.fillRect(0, 0, c.width, L.y);
		ctx.fillRect(0, L.y + L.h, c.width, c.height - L.y - L.h);
		ctx.fillRect(0, L.y, L.x, L.h);
		ctx.fillRect(L.x + L.w, L.y, c.width - L.x - L.w, L.h);
		if (battle) {
			ctx.strokeStyle = 'rgba(0,0,0,0.45)';
			ctx.lineWidth = Math.max(2, Math.round(ppi / 40));
			ctx.beginPath();
			for (let i = 0; i <= cols; i++) { const x = px(bx + i); ctx.moveTo(x, L.y); ctx.lineTo(x, L.y + L.h); }
			for (let j = 0; j <= rows; j++) { const y = px(by + j); ctx.moveTo(L.x, y); ctx.lineTo(L.x + L.w, y); }
			ctx.stroke();
		}
		const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
		if (!blob) throw new Error('The poster would not draw.');
		return await blob.arrayBuffer();
	} finally {
		URL.revokeObjectURL(url);
	}
}
