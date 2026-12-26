export interface Crop { zoom: number; /** Offset of the picture's middle, as a part of the frame's width. */ x: number; y: number; /** Quarter turns to the right. */ turn: number }
export const START: Crop = { zoom: 1, x: 0, y: 0, turn: 0 };
type Size = { width: number; height: number };

/** The picture's drawn size in frame widths: at zoom 1 its shorter side fills the frame. */
const drawn = ({ width, height }: Size, zoom: number) => { const s = zoom / Math.min(width, height); return { w: width * s, h: height * s }; };

/** Keeps the zoom in range and the frame full of picture. */
export function fit(c: Crop, pic: Size): Crop {
  const zoom = Math.min(3, Math.max(1, c.zoom)), turn = ((c.turn % 4) + 4) % 4;
  const { w, h } = drawn(pic, zoom);
  const [across, down] = turn % 2 ? [h, w] : [w, h];
  const hold = (v: number, size: number) => { const most = Math.max(0, (size - 1) / 2); return Math.min(most, Math.max(-most, v)) || 0; };
  return { zoom, turn, x: hold(c.x, across), y: hold(c.y, down) };
}

export function paint(ctx: CanvasRenderingContext2D, pic: ImageBitmap, c: Crop, size: number): void {
  const { w, h } = drawn(pic, c.zoom);
  ctx.save();
  ctx.fillStyle = "#fff"; // a see-through picture is saved as a JPEG, which would turn it black
  ctx.fillRect(0, 0, size, size);
  ctx.translate(size * (0.5 + c.x), size * (0.5 + c.y));
  ctx.rotate((c.turn * Math.PI) / 2);
  ctx.drawImage(pic, (-w * size) / 2, (-h * size) / 2, w * size, h * size);
  ctx.restore();
}
