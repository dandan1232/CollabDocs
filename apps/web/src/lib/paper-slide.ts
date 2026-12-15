type SlideFrame = {
  title: string;
  subtitle: string;
  label: string;
  index: number;
  count: number;
  progress: number;
  image?: HTMLImageElement;
  reducedMotion?: boolean;
};

const serif = 'Georgia, "Songti SC", "SimSun", serif';
const sans =
  '"PingFang SC", "Microsoft YaHei", "Noto Sans SC Variable", sans-serif';
const moss = "#3f5137";
const clay = "#c96f48";
const segmenter =
  typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh") : null;

function characters(text: string) {
  return segmenter
    ? Array.from(segmenter.segment(text), (part) => part.segment)
    : Array.from(text);
}

// Keep Latin words and closing punctuation together, without splitting emoji.
function typeset(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  heading: boolean,
) {
  const words: string[] = [];
  for (const char of characters(text.replace(/\s+/gu, " ").trim())) {
    const previous = words.at(-1);
    if (
      previous &&
      ((/\w$/.test(previous) && /^\w/.test(char)) ||
        /^[，。；：！？、,.!?:”）】]/u.test(char))
    ) {
      words[words.length - 1] += char;
    } else {
      words.push(char);
    }
  }

  let size = heading ? 108 : 40;
  const maxLines = heading ? 3 : 4;
  const phrases = heading
    ? text
        .trim()
        .match(/^(.+?[，。！？：])\s*(.+)$/u)
        ?.slice(1)
    : null;
  for (;;) {
    const font = heading ? `700 ${size}px ${serif}` : `400 ${size}px ${sans}`;
    ctx.font = font;
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      if (line && ctx.measureText(line + word).width > width) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (line || word !== " ") line += word;
    }
    if (line) lines.push(line);
    if (
      lines.length > 1 &&
      phrases &&
      phrases.every((phrase) => ctx.measureText(phrase).width <= width)
    ) {
      lines.splice(0, lines.length, ...phrases);
    }
    if (
      size <= 26 ||
      (lines.length <= maxLines &&
        lines.every((row) => ctx.measureText(row).width <= width))
    ) {
      const leading = size * (heading ? 1.16 : 1.5);
      return { lines, font, leading, height: leading * lines.length };
    }
    size = Math.floor(size * 0.91);
  }
}

function landscape(
  ctx: CanvasRenderingContext2D,
  radius: number,
  phase: number,
) {
  ctx.save();
  ctx.scale(radius, radius);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, 2 * Math.PI);
  ctx.clip();
  ctx.fillStyle = "#eee3cb";
  ctx.fillRect(-1, -1, 2, 2);
  ctx.fillStyle = clay;
  ctx.beginPath();
  ctx.arc(0.28, -0.36 - phase * 0.11, 0.26, 0, 2 * Math.PI);
  ctx.fill();
  ["#a1ae8b", "#738664", moss].forEach((color, i) => {
    ctx.save();
    ctx.translate(0.1 * phase * (i + 1), 0.26 * i);
    if (i === 1) ctx.scale(-1, 1);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-1.5, 0.1);
    ctx.bezierCurveTo(-0.4, -0.92, -0.08, 0.56, 1.5, -0.04);
    ctx.lineTo(1.5, 1);
    ctx.lineTo(-1.5, 1);
    ctx.fill();
    ctx.restore();
  });
  ctx.restore();
}

export function createPaperSlide(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器无法绘制演示画面。");

  return ({
    title,
    subtitle,
    label,
    index,
    count,
    progress,
    image,
    reducedMotion,
  }: SlideFrame) => {
    const portrait = canvas.height > canvas.width;
    const w = portrait ? 900 : 1600;
    const h = portrait ? 1600 : 900;
    const margin = 84;
    const phase = reducedMotion ? 0 : -Math.cos(Math.PI * progress);
    ctx.save();
    ctx.scale(canvas.width / w, canvas.height / h);
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f6f3ec";
    ctx.fillRect(0, 0, w, h);

    // The chapter header also serves as a book-wide progress rule.
    ctx.fillStyle = clay;
    ctx.fillRect(margin + 9, 69, 32, 40);
    ctx.fillStyle = moss;
    ctx.fillRect(margin, 60, 32, 40);
    ctx.font = `500 30px ${sans}`;
    const name = characters(label.trim().slice(0, 240));
    const max = portrait ? 16 : 38;
    ctx.fillText(
      name.length > max ? name.slice(0, max).join("") + "…" : name.join(""),
      margin + 68,
      87,
      w - 430,
    );
    ctx.textAlign = "right";
    ctx.font = `italic 38px ${serif}`;
    const number = (n: number) => String(n).padStart(2, "0");
    ctx.fillText(
      `${number(index + 1)}  /  ${number(count)}`,
      w - margin,
      87,
      170,
    );
    ctx.textAlign = "left";
    ctx.fillStyle = "#d8d2c5";
    ctx.fillRect(margin, 148, w - 2 * margin, 3);
    ctx.fillStyle = clay;
    ctx.fillRect(
      margin,
      148,
      ((w - 2 * margin) * (index + 1)) / Math.max(count, 1),
      3,
    );

    const textWidth = portrait ? w - 2 * margin : 680;
    const heading = typeset(ctx, title, textWidth, true);
    const copy = typeset(ctx, subtitle, textWidth, false);
    const gap = heading.height && copy.height ? 32 : 0;
    const textHeight = heading.height + copy.height + gap;
    const center = portrait
      ? 192 + textHeight / 2 + (640 - textHeight) * 0.24
      : 510;
    let y = center - textHeight / 2 - 7 * phase;
    for (const block of [heading, copy]) {
      ctx.font = block.font;
      ctx.fillStyle = block === heading ? "#30432c" : "#464b40";
      for (const line of block.lines) {
        ctx.fillText(line, margin, y + block.leading / 2, textWidth);
        y += block.leading;
      }
      y += gap;
    }

    const left = !textHeight || portrait ? margin : 844;
    const top = portrait && textHeight ? y - gap + 54 : 196;
    const width = w - left - margin;
    const height = h - top - margin;
    ctx.translate(left + width / 2, top + height / 2);
    if (image?.naturalWidth && image.naturalHeight) {
      const fit = Math.min(
        width / image.naturalWidth,
        height / image.naturalHeight,
      );
      const scale = fit * (0.985 + phase * 0.015);
      const iw = image.naturalWidth * scale;
      const ih = image.naturalHeight * scale;
      ctx.drawImage(image, -iw / 2, -ih / 2, iw, ih);
    } else {
      landscape(ctx, Math.min(width, height) * 0.46, phase);
    }
    ctx.restore();
  };
}
