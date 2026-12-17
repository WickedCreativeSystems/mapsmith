// Print as table mat (17 Dec): the map laid out on Zazzle's desk mat (31.5 by 15.5 inches), sent to Mapsmith's server for
// a week, and opened in Zazzle's create page, where the person orders it. Zazzle prints and ships it; the template is ours.

/** The mat's print area in pixels: Zazzle's desk mat is 1.909 to 1. */
export const MAT_W = 4200, MAT_H = 2200;
/** How much of the print area the map may fill: Zazzle fits the picture to the mat with its edge trimmed, so a map
 *  drawn to the very edge loses its ends. Measured on the template, 17 Dec. */
export const MAT_INSET = 0.82;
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

/** Draws the map's SVG (`w` by `h` at its own size) onto the mat, the rest of the mat in the colour of the map's corner,
 *  and gives the JPEG. */
export async function drawMat(svg: string, w: number, h: number): Promise<ArrayBuffer> {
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
		const L = matLayout(w, h);
		ctx.save();
		if (L.turn) {
			// a quarter turn about the mat's centre: the map's width runs along the mat
			ctx.translate(MAT_W / 2, MAT_H / 2);
			ctx.rotate(Math.PI / 2);
			ctx.drawImage(img, -L.h / 2, -L.w / 2, L.h, L.w);
		} else ctx.drawImage(img, L.x, L.y, L.w, L.h);
		ctx.restore();
		const [r, g, b] = ctx.getImageData(L.x + 2, L.y + 2, 1, 1).data;
		ctx.fillStyle = `rgb(${r},${g},${b})`;
		ctx.fillRect(0, 0, MAT_W, L.y);
		ctx.fillRect(0, L.y + L.h, MAT_W, MAT_H - L.y - L.h);
		ctx.fillRect(0, L.y, L.x, L.h);
		ctx.fillRect(L.x + L.w, L.y, MAT_W - L.x - L.w, L.h);
		const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
		if (!blob) throw new Error('The mat would not draw.');
		return await blob.arrayBuffer();
	} finally {
		URL.revokeObjectURL(url);
	}
}
