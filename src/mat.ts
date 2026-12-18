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
