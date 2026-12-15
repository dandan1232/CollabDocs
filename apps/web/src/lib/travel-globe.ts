import {
  arrival,
  inscription,
  sans,
  serif,
  type ExhibitionFrame,
} from "./gallery-frame";
import { locations, sceneCity } from "./travel-cities";
import { landRings } from "./travel-land";

export { cityNames, sceneCity } from "./travel-cities";

type Vec = [number, number, number];
const rad = Math.PI / 180;
const tau = Math.PI * 2;
function sphere(lon: number, lat: number): Vec {
  const radius = Math.cos(lat * rad);
  return [
    radius * Math.sin(lon * rad),
    Math.sin(lat * rad),
    radius * Math.cos(lon * rad),
  ];
}

function place(city: string) {
  const p = locations.get(city);
  return p && sphere(...p);
}

// Interpolate along the shorter great-circle arc, including across the date line.
function flight(a: Vec, b: Vec, t: number): Vec {
  const angle = Math.acos(
    Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])),
  );
  if (angle < 0.00001) return b;
  const u = Math.sin(angle * (1 - t)) / Math.sin(angle);
  const v = Math.sin(angle * t) / Math.sin(angle);
  return [u * a[0] + v * b[0], u * a[1] + v * b[1], u * a[2] + v * b[2]];
}

function projection([vx, vy, vz]: Vec, yaw: number) {
  const lon = Math.atan2(vx, vz) + yaw;
  const lat = Math.atan2(vy, Math.hypot(vx, vz)) - 0.14;
  const c = Math.cos(lon),
    s = Math.sin(lon),
    h = Math.cos(lat),
    k = Math.sin(lat);
  return ([x, y, z]: Vec): Vec => {
    const u = s * x + c * z;
    return [c * x - s * z, k * u - h * y, k * y + h * u];
  };
}

export function createTravelGlobe(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器无法绘制地球。");
  const land = landRings.map((ring) => {
    const coords = ring.split(" ").map(Number);
    return Array.from({ length: coords.length / 2 }, (_, i) =>
      sphere(coords[i * 2] / 10, coords[i * 2 + 1] / 10),
    );
  });
  const grid = [
    ...Array.from({ length: 11 }, (_, i) =>
      Array.from({ length: 181 }, (_, j) => sphere(j * 2, -75 + i * 15)),
    ),
    ...Array.from({ length: 24 }, (_, i) =>
      Array.from({ length: 91 }, (_, j) => sphere(i * 15, -90 + j * 2)),
    ),
  ];
  function circle(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
  ) {
    g.beginPath();
    g.arc(x, y, r, 0, tau);
  }
  return (frame: ExhibitionFrame) => {
    const { title, subtitle, index, count, image, label, scenes } = frame;
    const city = sceneCity(scenes[index]);
    const prev = index ? sceneCity(scenes[index - 1]) : "";
    const dest = place(city),
      from = place(prev);
    const t = arrival(frame);
    const phase = frame.reducedMotion ? 0.5 : frame.progress;
    const focus =
      dest && from ? flight(from, dest, t) : (dest ?? sphere(84, 25));
    const project = projection(
      focus,
      frame.yaw + 0.22 - Math.sin(phase * tau) * 0.075,
    );
    const portrait = canvas.height > canvas.width;
    const w = portrait ? 900 : 1600,
      h = portrait ? 1600 : 900;
    const cx = portrait ? 450 : 1152,
      cy = portrait ? 524 : 444;
    const r = 340 + 6 * Math.sin(phase * Math.PI);
    ctx.save();
    ctx.scale(canvas.width / w, canvas.height / h);
    ctx.textBaseline = "middle";
    const sky = ctx.createRadialGradient(cx, cy, 40, cx, cy, 1280);
    sky.addColorStop(0, "#2b5963");
    sky.addColorStop(0.47, "#112c39");
    sky.addColorStop(1, "#0a1e2a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    for (let i = 1; i < 230; i++) {
      ctx.fillStyle = `rgba(231,246,234,${((i % 7) + 1) * 0.045})`;
      ctx.fillRect(
        ((Math.sin(347 * i) + 1) * w) / 2,
        ((Math.cos(233 * i) + 1) * h) / 2,
        2,
        2,
      );
    }

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = i % 10 ? "#648788" : "#eacb98";
      ctx.fillRect(-1, -382, 2, i % 10 ? 5 : 15);
      ctx.rotate(tau / 120);
    }
    circle(ctx, 0, 0, r);
    ctx.fillStyle = "#358193";
    ctx.shadowColor = "#70eee1";
    ctx.shadowBlur = 28;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    for (const ring of land) {
      if (!ring.some((point) => project(point)[2] > 0)) continue;
      let started = false;
      for (const point of ring) {
        const [x, y, z] = project(point);
        // Push vertices on the far side just past the circular clip.
        const scale = z < 0 ? (r * 1.003) / (Math.hypot(x, y) || 1) : r;
        if (!started) ctx.moveTo(x * scale, y * scale);
        else ctx.lineTo(x * scale, y * scale);
        started = true;
      }
      ctx.closePath();
    }
    ctx.fillStyle = "#d9c797";
    ctx.fill("evenodd");
    ctx.beginPath();
    for (const line of grid) {
      let visible = false;
      for (const point of line) {
        const [x, y, z] = project(point);
        if (z >= 0) {
          if (visible) ctx.lineTo(x * r, y * r);
          else ctx.moveTo(x * r, y * r);
        }
        visible = z >= 0;
      }
    }
    ctx.strokeStyle = "rgba(16,48,64,.21)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const light = ctx.createRadialGradient(-r * 0.36, -r * 0.41, 0, 0, 0, r);
    light.addColorStop(0, "rgba(255,250,222,.36)");
    light.addColorStop(0.45, "rgba(255,243,217,.04)");
    light.addColorStop(0.83, "rgba(5,38,59,.35)");
    light.addColorStop(0.99, "rgba(0,20,45,.83)");
    light.addColorStop(1, "#99dbcb");
    ctx.fillStyle = light;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();

    if (dest && from && city !== prev) {
      ctx.lineCap = "round";
      ctx.beginPath();
      let visible = false;
      for (let i = 0; i <= 80; i++) {
        const p = (i / 80) * t;
        const [x, y, z] = project(flight(from, dest, p));
        const lift = r + 47 * Math.sin(Math.PI * p);
        const inView = z >= 0 || Math.hypot(x, y) * lift > r;
        if (inView) {
          if (visible) ctx.lineTo(x * lift, y * lift);
          else ctx.moveTo(x * lift, y * lift);
        }
        visible = inView;
      }
      ctx.strokeStyle = "#a7472c";
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = "#ffdf9e";
      ctx.lineWidth = 3;
      ctx.stroke();
      const [x, y, z] = project(from);
      if (z > 0) {
        circle(ctx, x * r, y * r, 6);
        ctx.fillStyle = "#a7472c";
        ctx.fill();
        ctx.stroke();
      }
    }
    if (dest) {
      const [x, y, z] = project(focus);
      const lift = r + (from && prev !== city ? 47 * Math.sin(Math.PI * t) : 0);
      if (z > 0) {
        ctx.translate(x * lift, y * lift);
        circle(ctx, 0, 0, 20 + 5 * Math.sin(phase * tau * 2));
        ctx.fillStyle = "#c046304d";
        ctx.fill();
        circle(ctx, 0, 0, 10);
        ctx.fillStyle = "#d95232";
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#fff2d4";
        ctx.stroke();
        if (t === 1 || !from) {
          ctx.font = `600 27px ${sans}`;
          const bw = ctx.measureText(city).width + 34;
          const offset = Math.max(
            -cx - x * r + bw / 2 + 15,
            Math.min(w - cx - x * r - bw / 2 - 15, 0),
          );
          ctx.fillStyle = "#fff4d9";
          ctx.beginPath();
          ctx.roundRect(offset - bw / 2, -76, bw, 48, 8);
          ctx.fill();
          ctx.fillStyle = "#133742";
          ctx.textAlign = "center";
          ctx.fillText(city, offset, -52);
        }
      }
    }
    ctx.restore();

    const x = portrait ? 65 : 90;
    const width = portrait ? 770 : 614;
    ctx.fillStyle = "#f5c48b";
    ctx.font = `italic 36px ${serif}`;
    ctx.fillText(
      `${String(index + 1).padStart(2, "0")}  /  ${String(count).padStart(2, "0")}`,
      x,
      88,
    );
    ctx.font = `26px ${sans}`;
    ctx.fillStyle = "#bdd2cf";
    ctx.fillText(
      Array.from(label).slice(0, 19).join(""),
      x + 156,
      88,
      width - 156,
    );
    ctx.fillStyle = "#82a9aa";
    ctx.fillRect(x, 132, width, 1.5);
    const y = portrait ? 965 : image ? 201 : 270;
    ctx.fillStyle = "#f5c48b";
    ctx.font = `600 30px ${sans}`;
    ctx.fillText(
      city && prev && city !== prev
        ? `${prev}   →   ${city}`
        : city || "未标注地点",
      x,
      y,
      width,
    );
    ctx.fillStyle = "#fff5de";
    const after = inscription(
      ctx,
      title,
      x,
      y + 47,
      width,
      image ? 136 : 163,
      78,
      true,
    );
    ctx.fillStyle = "#cddfdf";
    const end = inscription(
      ctx,
      subtitle,
      x,
      after + 22,
      width,
      image ? 157 : 232,
      36,
    );
    if (image?.naturalWidth && image.naturalHeight) {
      const scale = Math.min(
        (width - 24) / image.naturalWidth,
        (h - end - (portrait && !subtitle ? 215 : 156)) / image.naturalHeight,
      );
      const iw = image.naturalWidth * scale,
        ih = image.naturalHeight * scale;
      ctx.fillStyle = "#fcf5e2";
      ctx.fillRect(x, end + 28, iw + 20, ih + 20);
      ctx.drawImage(image, x + 10, end + 38, iw, ih);
    }
    ctx.restore();
  };
}
