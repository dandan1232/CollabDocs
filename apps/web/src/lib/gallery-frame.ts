import type { Scene } from "./storyboard";

export type Destination = Scene & { city?: string };
export type ExhibitionFrame = Scene & {
  index: number;
  count: number;
  progress: number;
  yaw: number;
  label: string;
  image?: HTMLImageElement;
  reducedMotion: boolean;
  skipTurn?: boolean;
  scenes: Destination[];
  images: Map<string, HTMLImageElement>;
};

export const serif = 'Georgia, "Songti SC", "SimSun", serif';
export const sans =
  '"PingFang SC", "Microsoft YaHei", "Noto Sans SC Variable", sans-serif';

export function arrival(frame: ExhibitionFrame) {
  if (!frame.index || frame.reducedMotion || frame.skipTurn) return 1;
  const t = Math.min(1, frame.progress / 0.4);
  return t * t * (3 - 2 * t);
}

// Fit the full caption inside the plaque, including manually edited, longer scenes.
export function inscription(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  size: number,
  heading = false,
) {
  const words = text.trim().match(/[a-z0-9'-]+|./giu) ?? [];
  for (;;) {
    ctx.font = heading ? `700 ${size}px ${serif}` : `${size}px ${sans}`;
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      if (line && ctx.measureText(line + word).width > width) {
        lines.push(line);
        line = "";
      }
      if (line || word !== " ") line += word;
    }
    if (line) lines.push(line);
    const leading = size * (heading ? 1.15 : 1.44);
    if (leading * lines.length <= height || size <= 16) {
      for (const row of lines) {
        ctx.fillText(row, x, y + leading / 2, width);
        y += leading;
      }
      return y;
    }
    size = Math.floor(size * 0.92);
  }
}
