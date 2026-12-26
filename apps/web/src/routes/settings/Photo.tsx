import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from "react";
import { useAvatar, useSaveAvatar, type Profile } from "@financetask/api";
import { errorText } from "@financetask/core";
import { fit, paint, START, type Crop } from "../../lib/crop";
import { useLeaveWarning } from "../../lib/useLeaveWarning";
import { Failure, Saved } from "./parts";

const MAX = 15 * 1024 * 1024, VIEW = 480, SAVED = 512;

/** The profile photo, or the first letter of the name while there is none. */
export function Photo({ path, letter }: { path: string | null; letter: string }) {
  const { data } = useAvatar(path);
  const img = useRef<HTMLImageElement>(null);
  const shown = !!path && !!data;
  useEffect(() => {
    if (!shown || !img.current) return;
    const url = URL.createObjectURL(data);
    img.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [data, shown]);
  return shown ? <img ref={img} alt="Your photo" className="size-14 flex-none rounded-full object-cover" />
    : <span className="grid size-14 flex-none place-items-center rounded-full bg-(--pill) font-display text-h2 font-bold" aria-hidden="true">{letter}</span>;
}

/** Chooses, crops and removes the photo. The picture is cut in the browser; only the square is uploaded. */
export function PhotoEditor({ p }: { p: Profile }) {
  const save = useSaveAvatar();
  const file = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pic, setPic] = useState<ImageBitmap | null>(null);
  const [crop, setCrop] = useState<Crop>(START);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  useLeaveWarning(pic !== null);
  useEffect(() => { const ctx = pic && canvas.current?.getContext("2d"); if (ctx) paint(ctx, pic, crop, VIEW); }, [pic, crop]);

  const move = (c: Partial<Crop>) => { if (pic) setCrop((old) => fit({ ...old, ...c }, pic)); };
  const nudge = (x: number, y: number) => { if (pic) setCrop((old) => fit({ ...old, x: old.x + x, y: old.y + y }, pic)); };
  const close = () => { setPic(null); setError(null); };
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ""; // so the same file can be chosen again
    if (!f) return;
    setError(null); setDone(null);
    if (!f.type.startsWith("image/")) return setError("That isn't a picture. Choose a JPG, PNG or WebP.");
    if (f.size > MAX) return setError("That picture is over 15 MB. Choose a smaller one.");
    try { const next = await createImageBitmap(f); setPic(next); setCrop(START); } catch { setError("This browser can't open that picture. Choose a JPG, PNG or WebP."); }
  };
  const send = async (photo: Blob | null, said: string) => {
    setError(null); setDone(null);
    try { await save.mutateAsync({ old: p.avatarPath, photo }); setPic(null); setDone(said); } catch (e) { setError(`Not saved. ${errorText(e, "Try again.")}`); }
  };
  const submit = async () => {
    if (!pic) return;
    const out = Object.assign(document.createElement("canvas"), { width: SAVED, height: SAVED });
    const ctx = out.getContext("2d");
    if (ctx) paint(ctx, pic, crop, SAVED);
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", 0.88));
    if (!blob) return setError("Couldn't prepare the picture. Try another one.");
    await send(blob, "Photo saved");
  };
  const drag = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!from.current) return;
    const w = e.currentTarget.clientWidth;
    nudge((e.clientX - from.current.x) / w, (e.clientY - from.current.y) / w);
    from.current = { x: e.clientX, y: e.clientY };
  };
  const keys = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (by) { e.preventDefault(); nudge(by[0] * 0.03, by[1] * 0.03); }
  };

  if (p.isDemo) return <p className="text-caption text-text2">Photos are off in the demo: everyone trying it would see yours.</p>;
  return (
    <div className="flex flex-col gap-3">
      <input ref={file} type="file" className="hidden" accept="image/jpeg,image/png,image/webp" aria-label="Profile photo" onChange={(e) => void choose(e)} />
      {!pic ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-outline min-h-11!" disabled={save.isPending} onClick={() => file.current?.click()}>{p.avatarPath ? "Change photo" : "Add photo"}</button>
          {p.avatarPath && <button type="button" className="btn btn-text" disabled={save.isPending} onClick={() => void send(null, "Photo removed")}>{save.isPending ? "Removing…" : "Remove photo"}</button>}
          <Saved show={done !== null}>{done ?? ""}</Saved>
        </div>
      ) : (
        <div role="group" aria-label="Crop your photo" className="flex flex-col items-start gap-3">
          <canvas ref={canvas} width={VIEW} height={VIEW} role="img" tabIndex={0} aria-label="Your picture in its frame. Drag it, or use the arrow keys, to move it." className="size-60 max-w-full cursor-grab touch-none rounded-full border border-borderStrong active:cursor-grabbing"
            onKeyDown={keys} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={drag} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }} />
          <label className="label w-60 max-w-full">Zoom<input type="range" min={1} max={3} step={0.01} value={crop.zoom} className="h-11 w-full accent-(--color-primary)" onChange={(e) => move({ zoom: Number(e.target.value) })} /></label>
          <span className="text-caption text-text2">Drag the picture to move it.</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn min-h-11!" disabled={save.isPending} onClick={() => void submit()}>{save.isPending ? "Saving…" : "Save photo"}</button>
            <button type="button" className="btn btn-outline min-h-11!" disabled={save.isPending} onClick={() => move({ turn: crop.turn + 1, x: -crop.y, y: crop.x })}>Rotate</button>
            <button type="button" className="btn btn-text" disabled={save.isPending} onClick={() => file.current?.click()}>Choose another</button>
            <button type="button" className="btn btn-text" disabled={save.isPending} onClick={close}>Cancel</button>
          </div>
        </div>
      )}
      <Failure>{error}</Failure>
    </div>
  );
}
