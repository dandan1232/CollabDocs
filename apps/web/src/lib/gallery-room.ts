import {
  arrival,
  inscription,
  sans,
  serif,
  type ExhibitionFrame,
} from "./gallery-frame";

// Each empty frame gets an original print from the same series.
function print(g: CanvasRenderingContext2D, index: number) {
  const palettes = [
    ["#f2debd", "#d56e47", "#afae89", "#628175", "#203d37"],
    ["#e3ceb3", "#a54933", "#d59970", "#a44d37", "#482e2b"],
    ["#d8e0d4", "#e0a74f", "#81a5a6", "#3c6774", "#152e44"],
  ];
  const [paper, sun, ...inks] = palettes[index % 3];
  g.fillStyle = paper;
  g.fillRect(0, 0, 600, 400);
  g.fillStyle = sun;
  g.beginPath();
  g.arc(140 + ((index * 173) % 320), 131, 83, 0, Math.PI * 2);
  g.fill();
  inks.forEach((ink, i) => {
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(0, 400);
    for (let x = 0; x <= 600; x += 4) {
      const u = x / 82 + i * 4 + index * 3;
      g.lineTo(
        x,
        206 +
          i * 66 +
          54 * Math.sin(u) +
          12 * Math.sin(2.1 * u) +
          4 * Math.cos(u * 6),
      );
    }
    g.lineTo(600, 400);
    g.fill();
  });
  g.strokeStyle = paper;
  g.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    g.beginPath();
    g.moveTo(0, 296 + i * 8);
    g.bezierCurveTo(180, 440 + i * 4, 370, 217 + i * 6, 600, 278 + i * 9);
    g.stroke();
  }
}

function panel(index: number, portrait: boolean, image?: HTMLImageElement) {
  const wall = document.createElement("canvas");
  const w = (wall.width = 960);
  const h = portrait ? 1450 : 744;
  wall.height = h + 240;
  const g = wall.getContext("2d")!;
  g.translate(w / 2, h / 2);
  const light = g.createRadialGradient(0, -h * 0.24, 16, 0, -h * 0.2, h * 0.95);
  light.addColorStop(0, "#fff8d9");
  light.addColorStop(0.4, "#e0d9c3");
  light.addColorStop(1, "#888674");
  g.fillStyle = light;
  g.fillRect(-w / 2, -h / 2, w, h);
  const edges = g.createLinearGradient(-w / 2, 0, w / 2, 0);
  edges.addColorStop(0, "#5047365e");
  edges.addColorStop(0.27, "#50473600");
  edges.addColorStop(0.73, "#50473600");
  edges.addColorStop(1, "#50473660");
  g.fillStyle = edges;
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = "#6a543d";
  g.fillRect(-w / 2, h / 2 - 24, w, 24);
  g.fillRect(-w / 2, -h / 2, w, 10);
  g.fillStyle = "#fffce3";
  g.fillRect(-w / 2, -h / 2 + 10, w, 7);
  g.fillStyle = "#3a392e";
  g.fillRect(-58, -h / 2, 116, 32);
  g.fillStyle = "#fffad3";
  g.fillRect(-49, 25 - h / 2, 98, 8);

  const loaded = image?.naturalWidth && image.naturalHeight;
  const scale = loaded
    ? Math.min(
        666 / image.naturalWidth,
        (portrait ? 874 : 398) / image.naturalHeight,
      )
    : 1;
  const iw = loaded ? image.naturalWidth * scale : 600,
    ih = loaded ? image.naturalHeight * scale : 400;
  g.save();
  g.shadowColor = "#33291ec9";
  g.shadowBlur = 24;
  g.shadowOffsetY = 17;
  g.fillStyle = "#3e2a1f";
  g.fillRect(-iw / 2 - 51, -ih / 2 - 51, iw + 102, ih + 102);
  g.restore();
  g.fillStyle = "#a57950";
  g.fillRect(-iw / 2 - 44, -ih / 2 - 44, iw + 88, ih + 88);
  g.fillStyle = "#f8f2e3";
  g.fillRect(-iw / 2 - 39, -ih / 2 - 39, iw + 78, ih + 78);
  g.fillStyle = "#fff9ef";
  g.fillRect(iw / 2 - 49, ih / 2 + 71, 100, 38);
  g.fillStyle = "#473c2c";
  g.font = `italic 25px ${serif}`;
  g.fillText(
    `Nº  ${String(index + 1).padStart(2, "0")}`,
    iw / 2 - 35,
    ih / 2 + 99,
  );
  g.translate(-iw / 2, -ih / 2);
  if (loaded) g.drawImage(image, 0, 0, iw, ih);
  else print(g, index);

  // Bake a mirrored floor into the texture to keep adjacent strips opaque.
  g.setTransform(1, 0, 0, -0.6, 0, h + 240);
  g.drawImage(wall, 0, h - 400, w, 400, 0, 0, w, 400);
  const polish = g.createLinearGradient(0, 0, 0, 400);
  polish.addColorStop(0, "#493d2d");
  polish.addColorStop(1, "#433324bb");
  g.fillStyle = polish;
  g.fillRect(0, 0, w, 400);
  return wall;
}

export function createGalleryRoom(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器无法绘制展厅。");
  const panels = new Map<
    number,
    { wall: HTMLCanvasElement; image?: HTMLImageElement; portrait: boolean }
  >();
  return (frame: ExhibitionFrame) => {
    const { index, count, label, title, subtitle, scenes } = frame;
    const portrait = canvas.height > canvas.width;
    const w = portrait ? 900 : 1600,
      h = portrait ? 1600 : 900;
    const horizon = portrait ? 554 : 311;
    const f = portrait ? 535 : 694;
    // Camera follows the inscribed polygon, looking at a different wall per scene.
    const walls = count * Math.ceil(6 / count);
    const step = (Math.PI * 2) / walls;
    const radius = 1 / Math.tan(step / 2);
    const drift = frame.reducedMotion
      ? 0
      : -0.028 * Math.sin(frame.progress * Math.PI * 2);
    const turn = (index - 1 + arrival(frame)) * step + frame.yaw + drift;
    const eye = radius - 1.79;
    ctx.save();
    ctx.scale(canvas.width / w, canvas.height / h);
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#9d9982";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#493d2d";
    ctx.fillRect(0, horizon, w, h - horizon);
    for (let i = 0; i < walls; i++) {
      const n = i % count;
      const scene = scenes[n];
      const image =
        n === index
          ? frame.image
          : scene.imageUrl
            ? frame.images.get(scene.imageUrl)
            : undefined;
      const a = i * step - turn;
      const c = Math.cos(a),
        s = Math.sin(a);
      const depth = c * radius - eye;
      if (depth + Math.abs(s) <= 0) continue;
      let cached = panels.get(n);
      // Project vertical strips of the wall texture. Each strip has its own
      // depth, so the vanishing points track the camera even during a turn.
      for (let j = 0; j < 240; j++) {
        const u = j / 120 - 1;
        const z = depth - u * s,
          z1 = z - s / 120;
        if (Math.min(z, z1) <= 0.01) continue;
        const x = w / 2 + (f * (s * radius + u * c)) / z;
        const right = w / 2 + (f * (s * radius + (u + 1 / 120) * c)) / z1;
        if (x > w || right < 0) continue;
        if (!cached || cached.image !== image || cached.portrait !== portrait) {
          cached = { image, portrait, wall: panel(n, portrait, image) };
          panels.set(n, cached);
        }
        const { wall } = cached;
        const scale = (f * 2) / wall.width / z;
        ctx.drawImage(
          wall,
          j * 4,
          0,
          4,
          wall.height,
          x,
          horizon - (wall.height - 240) * scale * 0.5,
          right - x + 1,
          wall.height * scale,
        );
      }
    }

    const top = portrait ? 1102 : 642;
    ctx.fillStyle = "#f8f3e6";
    ctx.fillRect(0, top, w, h - top);
    ctx.fillStyle = "#ae633e";
    ctx.fillRect(0, top, (w * (index + 1)) / count, 6);
    ctx.fillStyle = "#a34c27";
    ctx.font = `600 24px ${sans}`;
    ctx.fillText(
      `VOL. ${String(index + 1).padStart(2, "0")}    /    ${Array.from(label).slice(0, 18).join("")}`,
      70,
      top + 46,
      portrait ? 760 : 620,
    );
    ctx.fillStyle = "#273c34";
    const y = inscription(
      ctx,
      title,
      70,
      top + 75,
      portrait ? 760 : 630,
      portrait ? 145 : 92,
      portrait ? 64 : 57,
      true,
    );
    ctx.fillStyle = "#4c5247";
    inscription(
      ctx,
      subtitle,
      portrait ? 70 : 770,
      portrait ? y + 22 : top + 30,
      760,
      portrait ? 162 : 122,
      portrait ? 34 : 30,
    );
    ctx.restore();
  };
}
