import type { FilmProject } from "./film-project";

const segmenter = new Intl.Segmenter("zh", { granularity: "grapheme" });

// The same clock drives both preview and video frames, including after a seek.
export function captionLine(text: string, progress: number, width: number) {
  const letters = Array.from(
    segmenter.segment(text.trim()),
    (part) => part.segment,
  );
  const index = Math.min(
    letters.length - 1,
    Math.floor(Math.max(0, progress) * letters.length),
  );
  const from = Math.floor(index / width) * width;
  return {
    line: letters.slice(from, from + width).join(""),
    spoken: letters.slice(from, index + 1).join(""),
  };
}

export function drawCaptions(
  canvas: HTMLCanvasElement,
  text: string,
  mode: FilmProject["captions"],
  progress: number,
  reducedMotion: boolean,
) {
  if (mode === "none" || !text.trim()) return;
  const { width: w, height: h } = canvas;
  const { line, spoken } = captionLine(text, progress, w > h ? 22 : 15);
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  const scale = Math.min(w, h) / 900;
  const y = h - (w > h ? 58 : 116) * scale;
  ctx.font = `600 ${46 * scale}px "PingFang SC","Microsoft YaHei",sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const width = Math.min(w * 0.87, ctx.measureText(line).width);
  ctx.translate((w - width) / 2, y);
  ctx.fillStyle = "rgba(22,28,25,0.87)";
  ctx.beginPath();
  ctx.roundRect(
    -24 * scale,
    -39 * scale,
    width + 48 * scale,
    78 * scale,
    18 * scale,
  );
  ctx.fill();
  ctx.scale(width / Math.max(1, ctx.measureText(line).width), 1);
  ctx.fillStyle = "#fff";
  if (mode === "highlight" || reducedMotion) ctx.fillText(line, 0, 0);
  if (!reducedMotion) {
    if (mode === "highlight") ctx.fillStyle = "#ffdb7e";
    ctx.fillText(spoken, 0, 0);
  }
  ctx.restore();
}
