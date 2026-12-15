export type PaperBookFrame = {
  skipTurn?: boolean;
  title: string;
  subtitle: string;
  label: string;
  index: number;
  count: number;
  progress: number;
  yaw: number;
};

type Point = [x: number, y: number];
type Vertex = [x: number, y: number, z: number];
type Paint = string | CanvasGradient;

function context(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器无法绘制立体书。");
  return ctx;
}

function shorten(text: string, limit: number) {
  const chars = Array.from(text.trim().replace(/\s+/gu, " "));
  return chars.length <= limit ? chars : [...chars.slice(0, limit - 1), "…"];
}

function mixVertex(a: Vertex, b: Vertex, t: number): Vertex {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

const clamp = (a: number, b = 0, c = 1) => Math.max(b, Math.min(a, c)),
  smooth = (a: number) => clamp(a) ** 2 * (3 - 2 * clamp(a)),
  lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const { cos, sin, PI, pow, abs, sqrt } = Math,
  tau = 2 * PI,
  random = (i: number) => {
    const s = sin(i * 433.462 + 213.78) * 13546;
    return s - Math.floor(s);
  };
function tone(a: string, b: string, f: number) {
  const x = parseInt(a.slice(1), 16),
    y = parseInt(b.slice(1), 16);
  return (
    "#" +
    [16, 8, 0]
      .map((s) =>
        Math.round(lerp((x >> s) & 255, (y >> s) & 255, clamp(f)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
/** The renderer keeps only the per-canvas paper texture. Preview and recording
 * can seek to any frame without replaying earlier ones. */
export function createPaperBook(cv: HTMLCanvasElement) {
  const g = context(cv);
  function grad(y: number, h: number, a: string, b: string) {
    const l = g.createLinearGradient(0, y, 0, y + h);
    l.addColorStop(0, a);
    l.addColorStop(1, b);
    return l;
  }
  function glow(
    x: number,
    y: number,
    w: number,
    h: number,
    a: string,
    b = "rgba(0,0,0,0)",
  ) {
    g.save();
    g.translate(x, y);
    g.scale(w, h);
    const l = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    l.addColorStop(0, a);
    l.addColorStop(1, b);
    g.fillStyle = l;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  function circle(x: number, y: number, r: number, c: Paint, ry = r) {
    if (r <= 0 || ry <= 0) return;
    g.beginPath();
    g.ellipse(x, y, r, ry, 0, 0, tau);
    g.fillStyle = c;
    g.fill();
  }
  function poly(
    p: Point[],
    c: Paint | null,
    stroke?: Paint,
    width = 0.8,
    closed = true,
  ) {
    if (!p.length) return;
    g.beginPath();
    g.moveTo(...p[0]);
    for (let i = 1; i < p.length; i++) g.lineTo(...p[i]);
    if (closed) g.closePath();
    if (c) {
      g.fillStyle = c;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = width;
      g.stroke();
    }
  }
  function line(p: Point[], c: Paint, w = 1) {
    poly(p, null, c, w, false);
  }
  // Orthographic camera, with positive y up and positive z towards the reader.
  let originX: number,
    originY: number,
    cosYaw: number,
    sinYaw: number,
    sinPitch: number,
    cosPitch: number,
    zoom: number;
  let tall: boolean,
    fold: number,
    scene: number,
    localTime: number,
    night: number,
    warm: number,
    seconds: number;
  function project(x: number, y: number, z: number): Point {
    return [
      originX + (cosYaw * x + sinYaw * z) * zoom,
      originY + ((cosYaw * z - sinYaw * x) * sinPitch - y * cosPitch) * zoom,
    ];
  }
  function face(ps: Vertex[], c: Paint, stroke?: Paint, width?: number) {
    poly(
      ps.map((a) => project(...a)),
      c,
      stroke,
      width,
    );
  }
  function path(ps: Vertex[], c: Paint, w = 1) {
    line(
      ps.map((a) => project(...a)),
      c,
      w * zoom,
    );
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    cTop = tone(c, "#fff7dc", 0.24),
    cSide = tone(c, "#221927", 0.27),
  ) {
    const xl = x - w / 2,
      xr = x + w / 2,
      zb = z - d / 2,
      zf = z + d / 2,
      s = sinYaw > 0 ? xl : xr;
    face(
      [
        [s, y, zb],
        [s, y, zf],
        [s, y + h, zf],
        [s, y + h, zb],
      ],
      cSide,
    );
    face(
      [
        [xl, y, zf],
        [xr, y, zf],
        [xr, y + h, zf],
        [xl, y + h, zf],
      ],
      c,
    );
    face(
      [
        [xl, y + h, zb],
        [xr, y + h, zb],
        [xr, y + h, zf],
        [xl, y + h, zf],
      ],
      cTop,
    );
  }
  function shade(c: string) {
    return tone(tone(c, "#ec8638", 0.13 * warm), "#13284e", night * 0.52);
  }
  function shadow(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    alpha = 0.27,
  ) {
    const a = project(x, y, z);
    g.save();
    g.transform(
      cosYaw * zoom,
      -sinYaw * sinPitch * zoom,
      sinYaw * zoom,
      cosYaw * sinPitch * zoom,
      ...a,
    );
    glow(0, 0, w, d, "rgba(23,28,35," + alpha + ")");
    g.restore();
  }
  const grain = document.createElement("canvas");
  grain.width = grain.height = 256;
  const ink = context(grain),
    bits = ink.createImageData(256, 256);
  for (let i = 0; i < bits.data.length; i += 4) {
    const v = 255 * random(i);
    bits.data.set([v, v, v, 22], i);
  }
  ink.putImageData(bits, 0, 0);
  const texture = g.createPattern(grain, "repeat");
  function paper(W: number, H: number) {
    const sky = tone(tone("#f7eedc", "#f9dfba", warm), "#102039", night),
      sand = tone(tone("#ede2cb", "#efd3ae", warm), "#243e57", night);
    g.fillStyle = grad(0, H, sky, sand);
    g.fillRect(0, 0, W, H);
    glow(
      originX,
      originY - 195 * zoom,
      810 * zoom,
      800 * zoom,
      tone(tone("#fff8e7", "#fff5d9", warm), "#41627a", night),
      "#fff7db00",
    );
    g.save();
    g.globalAlpha = 0.2;
    for (let j = 0; j < 18; j++) {
      const points: Point[] = [];
      for (let i = 0; i <= 95; i++) {
        const a = (i / 95) * tau,
          r =
            170 +
            13 * j +
            22 * sin(3 * a + j * 0.04) +
            14 * cos(5 * a + 0.3) +
            8 * cos(9 * a);
        points.push([W + 25 + r * 1.16 * cos(a), -36 + r * 0.77 * sin(a)]);
      }
      poly(points, null, tone("#b39b77", "#9caac0", night), 1.15);
    }
    g.restore();
    if (night > 0.01)
      for (let j = 0; j < 99; j++) {
        const x = W * random(j + 100),
          y = H * random(1000 + j) * 0.76;
        if (tall ? y < H * 0.34 : x < W * 0.34 && y > H * 0.22) continue;
        const a = 2.8 + sin(j + seconds * 3) * 1.8;
        g.save();
        g.globalAlpha = night * (0.5 + 0.32 * cos(j + seconds * 2));
        if (j % 6 === 0) {
          line(
            [
              [x - a, y],
              [x + a, y],
            ],
            "#fff2c4",
            1.8,
          );
          line(
            [
              [x, y - a * 1.4],
              [x, y + a * 1.4],
            ],
            "#fff2c4",
            1.8,
          );
        } else circle(x, y, a * 0.5, "#fff2c4");
        g.restore();
      }
  }
  function skyArt() {
    g.save();
    g.translate(originX, originY);
    g.scale(zoom, zoom);
    g.globalAlpha = smooth(fold);
    const sx = [150, -145, 160][scene] + 6 * sin(seconds * 0.54),
      sy = -425 - 5 * localTime;
    if (scene < 2) {
      glow(sx, sy, 202, 202, "#ffbd573f", "#ffbd5700");
      circle(
        sx,
        sy,
        79,
        grad(
          sy - 80,
          160,
          warm > 0.5 ? "#fcab46" : "#ffbd5e",
          warm > 0.5 ? "#d85631" : "#ed7846",
        ),
      );
      for (let i = 0; i < 23; i++) {
        const a = (i / 23) * tau;
        line(
          [
            [sx + 92 * cos(a), sy + 92 * sin(a)],
            [sx + 101 * cos(a), sy + 101 * sin(a)],
          ],
          "#c9854b88",
          1.25,
        );
      }
    } else {
      glow(sx, sy, 170, 170, "#ffdc833d", "#ffda7700");
      g.beginPath();
      g.arc(sx, sy, 66, -1.22, 2.68);
      g.bezierCurveTo(sx + 13, sy + 39, sx + 20, sy - 14, sx + 23, sy - 62);
      g.closePath();
      g.fillStyle = "#ffebb4";
      g.fill();
      const k = clamp((localTime - 2.18) / 1.24);
      if (k > 0 && k < 1) {
        const x = 298 - 592 * k,
          y = -578 + 258 * k,
          l = g.createLinearGradient(x, y, x + 150, y - 65);
        l.addColorStop(0, "#fffce4");
        l.addColorStop(1, "#fffce400");
        g.globalAlpha *= sin(PI * k);
        line(
          [
            [x, y],
            [x + 150, y - 65],
          ],
          l,
          3.3,
        );
        glow(x, y, 20, 20, "#fff6d2cc", "#fff0ca00");
        circle(x, y, 3, "#fff9d5");
      }
    }
    if (scene < 2) {
      [
        [-282, -344, 1.2],
        [284, -284, 0.91],
        [-55, -482, 0.64],
      ].forEach(([x, y, r], j) => {
        x += (-18 + localTime * 8) * (1 - j * 0.27);
        y += 7 * sin(seconds + j);
        g.save();
        g.translate(x, y);
        g.scale(r, r);
        g.shadowOffsetY = 5;
        g.shadowBlur = 7;
        g.shadowColor = "#8358381d";
        g.beginPath();
        g.moveTo(-87, 0);
        g.bezierCurveTo(-86, -16, -71, -24, -46, -22);
        g.bezierCurveTo(-39, -56, 11, -61, 23, -29);
        g.bezierCurveTo(39, -41, 58, -28, 59, -17);
        g.bezierCurveTo(73, -18, 91, -12, 92, 0);
        g.closePath();
        g.fillStyle = "#fff8e6";
        g.fill();
        g.restore();
      });
      for (let i = 0; i < 4; i++) {
        const x = -218 + localTime * 21 + i * 30,
          y = -419 - 16 * sin(i * 1.43) - localTime * 6 - 16 * scene,
          r = [1, 0.79, 0.68, 0.51][i],
          wing = 8 + sin(localTime * 6 + i) * 6;
        g.beginPath();
        g.moveTo(x - 14 * r, y - wing * r);
        g.quadraticCurveTo(x - 4 * r, y - wing * r, x, y);
        g.quadraticCurveTo(
          x + 7 * r,
          y - wing * r,
          x + 16 * r,
          y - (wing - 2) * r,
        );
        g.strokeStyle = "#504a36";
        g.lineWidth = 3 * r;
        g.stroke();
      }
    }
    g.restore();
  }
  function book() {
    const page = shade("#fff4d9"),
      edge = shade("#d9ba8e"),
      cover = shade("#355c4f");
    shadow(0, -97, 6, 646, 430, 0.34);
    shadow(10, -76, 3, 555, 370, 0.48);
    function arc(x: number) {
      return (
        21 * pow(abs(sin((x / 406) * PI)), 0.8) - 12 * pow(1 - abs(x) / 406, 6)
      );
    }
    function layer(
      w: number,
      d: number,
      y: number,
      h: number,
      c: string,
      side: string,
      detail: boolean,
    ) {
      for (const s of [-1, 1]) {
        const a = Array.from({ length: 37 }, (_, j) => (w * s * j) / 36);
        const pts = (z: number, h: number): Vertex[] =>
          a.map<Vertex>((x) => [x, arc(x) + y + h, z]);
        face(pts(d, 0).concat(pts(d, h).reverse()), side);
        if (detail) {
          for (let i = 1; i < 9; i++)
            path(
              pts(d, (i * h) / 9),
              i % 2 ? edge : shade("#ffedcb"),
              i % 3 ? 1.2 : 2.6,
            );
        }
        const x = s * w,
          q = arc(x) + y;
        if (sinYaw * x < 0) {
          face(
            [
              [x, q, d],
              [x, q + h, d],
              [x, q + h, -d],
              [x, q, -d],
            ],
            tone(side, "#583522", 0.23),
          );
          if (detail)
            for (let i = 1; i < 9; i++)
              path(
                [
                  [x, q + (h * i) / 9, -d],
                  [x, q + (h * i) / 9, d],
                ],
                i % 2 ? shade("#b99d72") : edge,
                1.45,
              );
        }
        face(pts(d, h).concat(pts(-d, h).reverse()), c);
      }
    }
    layer(434, 259, -71, 12, cover, shade("#1c4038"), false);
    layer(417, 245, -58, 45, shade("#f1dcad"), shade("#ebd3a6"), true);
    face(
      [
        [207, -14 + arc(207), 207],
        [249, -14 + arc(249), 207],
        [249, -12 + arc(249), 250],
        [207, -12 + arc(207), 250],
      ],
      "#b64e35",
    );
    face(
      [
        [207, arc(207) - 12, 250],
        [249, arc(249) - 12, 250],
        [249, -51, 267],
        [226, -37, 268],
        [205, -52, 268],
      ],
      shade("#c95431"),
    );
    layer(421, 250, -12, 6, page, shade("#fae9c9"), false);
    layer(424, 252, -5, 5, page, shade("#e6c491"), false);
    for (const s of [-1, 1]) {
      const p0 = project(0, arc(0), 0),
        p1 = project(s * 412, arc(412), 0),
        l = g.createLinearGradient(...p0, ...p1);
      ["#6c442451", "#a9895216", "#fffef726", "#be702408", "#88523210"].forEach(
        (c, i) => l.addColorStop([0, 0.12, 0.4, 0.79, 1][i], c),
      );
      const a = Array.from({ length: 61 }, (_, i) => (s * 424 * i) / 60);
      face(
        a
          .map<Vertex>((x) => [x, arc(x), 252])
          .concat(a.reverse().map<Vertex>((x) => [x, arc(x), -252])),
        l,
      );
      for (let i = 0; i < 4; i++)
        path(
          a.map<Vertex>((x) => [x, arc(x) + 0.4, 236 - i * 7]),
          "#9e7c493b",
          1.15,
        );
      path(
        [
          [402 * s, arc(402) + 1, -230],
          [402 * s, arc(402) + 1, 212],
        ],
        "#9e7c493b",
        1.2,
      );
    }
  }
  function turn(k: number) {
    if (k <= 0 || k >= 1) return;
    const a = PI * smooth(k),
      h = sin(a);
    function point(q: number, z: number): Vertex {
      const b = a + 0.65 * h * (1 - q) + (0.07 * h * z) / 250;
      return [
        q * 420 * cos(b),
        q * 420 * sin(b) + 18 * sin(q * PI) - 7 * (1 - q),
        z,
      ];
    }
    g.save();
    g.globalAlpha = smooth(h * 7);
    shadow(195 * cos(a), 14, 0, 456, 335, 0.39);
    for (let i = 0; i < 46; i++) {
      const q = i / 46,
        n = (i + 1) / 46,
        c = shade(
          tone("#fffae7", "#bc9469", 0.12 + 0.12 * h + 0.105 * sin(q * 6 - a)),
        );
      face(
        [point(q, -250), point(n, -250), point(n, 250), point(q, 250)],
        c,
        c,
        1.2,
      );
    }
    for (let i = 0; i < 12; i++)
      path(
        [
          point(0.14, -179 + 29 * i),
          point(i === 11 ? 0.56 : 0.87, -179 + 29 * i),
        ],
        "#856c4638",
        3.4,
      );
    g.restore();
  }
  function peak(
    x: number,
    z: number,
    r: number,
    h: number,
    c: string,
    snow: boolean,
  ) {
    const top: Vertex = [x - r * 0.06, h * fold + 12, z - 12],
      base: Vertex[] = [
        [x - r, 13, z - 10],
        [x - r * 0.59, 15, z + 41],
        [x - r * 0.18, 15, z + 26],
        [x + r * 0.19, 15, z + 76],
        [x + r * 0.62, 15, z + 19],
        [x + r, 13, z - 18],
      ];
    const colors = ["#ffedbf", "#21494a", "#ffeab7", "#142d3b", "#11273a"],
      al = [0.23, 0.05, 0.14, 0.17, 0.33];
    const ridge = [0.24, 0.37, 0.21, 0.31, 0.2, 0.28];
    for (let i = 0; i < 5; i++) {
      const a = base[i],
        b = base[i + 1],
        col = shade(tone(c, colors[i], al[i]));
      face([top, a, b], col, col, 0.7);
      const mid = mixVertex(a, b, 0.45),
        cut = (arr: Vertex, f: number) => mixVertex(top, arr, f);
      if (snow) {
        const s = shade(
          ["#fffbeb", "#fdecd1", "#fffbed", "#ccd8cf", "#c7d7d4"][i],
        );
        face(
          [
            top,
            cut(a, ridge[i]),
            cut(mid, i % 2 ? 0.18 : 0.36),
            cut(b, ridge[i + 1]),
          ],
          s,
          s,
          0.6,
        );
      }
    }
  }
  function pine(x: number, z: number, h: number, id: number, y = 18) {
    const b = shade(
      ["#45684d", "#697942", "#256353", "#2c5445", "#82a05b", "#3c7765"][
        id % 6
      ],
    );
    const w = h * 0.219,
      H = h * fold,
      side = tone(b, "#112c32", 0.36),
      lit = tone(b, "#ffdf81", 0.18);
    shadow(x, y, z, w * 1.64, w * 1.32, 0.41);
    box(x, y, z, w * 0.21, H * 0.4, w * 0.22, shade("#845133"));
    for (let j = 0; j < 3; j++) {
      const a = H * (0.19 + j * 0.21) + y,
        bx = w * (1.11 - 0.19 * j),
        tip: Vertex = [x, y + H * (0.61 + j * 0.195), z];
      const l: Vertex = [x - bx, a, z],
        m: Vertex = [x, a - 4, z + bx * 0.69],
        r: Vertex = [x + bx, a, z],
        v: Vertex = [x - bx * 0.54, a - 2, z + bx * 0.48];
      face([l, v, tip], lit, lit, 0.64);
      face([v, m, tip], b, b, 0.64);
      face([m, r, tip], side, side, 0.64);
      if (j === 0 && id % 3 === 1)
        path([[x, a, z + bx * 0.69], tip], "#fff1a24f", 0.85);
    }
  }
  function trees(list: Parameters<typeof pine>[]) {
    list
      .slice()
      .sort((a, b) => a[1] - b[1] - sinYaw * (a[0] - b[0]))
      .forEach((a) => pine(...a));
  }
  function meadow() {
    const ground = shade(scene === 1 ? "#c4be74" : "#93aa74");
    const a: Vertex[] = Array.from({ length: 45 }, (_, j) => [
      j * 17 - 374,
      17,
      120 + sin(j * 0.32) * 32 + cos(j * 0.71) * 12,
    ]);
    face(
      [[-374, 15, -180], [79, 15, -214], [365, 15, -179], ...a.reverse()],
      ground,
    );
    for (let j = 0; j < 6; j++) {
      const k = 31 + j * 14;
      face(
        [
          [-357, 18, k],
          [-210, 19, k - 19],
          [120, 18, k + 23],
          [351, 18, k + 9],
          [200, 18, k + 34],
        ],
        tone(ground, j % 2 ? "#233f36" : "#ffde7b", 0.08),
      );
    }
    if (!scene) {
      const curve = Array.from({ length: 28 }, (_, i) => [
        65 * sin(i * 0.24) - 69,
        19,
        -178 + i * 14.6,
      ]);
      const pathRiver = (w: number, d: number, c: string) =>
        face(
          curve
            .map<Vertex>(([x, y, z], i) => [x + d - w - i * 1.2, y, z])
            .concat(
              curve
                .map<Vertex>(([x, y, z], i) => [x + d + w + i * 1.2, y, z])
                .reverse(),
            ),
          c,
        );
      pathRiver(54, 0, "#799b82");
      pathRiver(43, 0, "#83bec0");
      pathRiver(28, -7, "#67a8ae");
      for (let j = 0; j < 16; j++) {
        const z = 87 + j * 8,
          x = -94 + 90 * random(j) - 51 * sin(0.024 * z - 0.5);
        path(
          [
            [x, 20, z],
            [x + 12 + 25 * random(3 * j), 20, z],
          ],
          "#e6ffedac",
          2.4,
        );
      }
    }
  }
  function smoke(x: number, y: number, z: number, n: boolean) {
    for (let i = 0; i < 8; i++) {
      const k = (seconds * 0.48 + i / 8) % 1,
        [a, b] = project(
          x - k * (n ? 113 : 49) + 7 * sin(k * 12),
          y + fold * (k * 124),
          z,
        );
      g.save();
      g.globalAlpha = 0.84 * (1 - k) * fold;
      circle(a, b, (7 + 18 * k) * zoom, "#fffaf0");
      circle(a - 11 * k, b + 8 * k, 13 * k * zoom, "#fffaf0");
      g.restore();
    }
  }
  function train() {
    const z = 53,
      H = 90 * fold,
      y = H + 18,
      q = clamp(localTime / 5),
      x = 26 + 244 * q,
      r = shade("#d4482b"),
      black = shade("#253537");
    shadow(0, 18, z, 456, 68, 0.58);
    for (let i = -3; i < 3; i++) {
      const s = i * 110;
      const ring: Vertex[] = Array.from({ length: 25 }, (_, j) => [
        s + 55 + 44 * cos((j * PI) / 24),
        18 + H * (0.12 + 0.64 * sin((j * PI) / 24)),
        z + 26,
      ]);
      face(
        [
          [s, 18, z + 26],
          [s, y, z + 26],
          [s + 110, y, z + 26],
          [s + 110, 18, z + 26],
          ...ring,
        ],
        "#cb9363",
      );
      path(ring, "#825336", 4);
      ring.forEach(([x, h, d], k) => {
        if (k % 2 === 0 && k > 0 && k < 24)
          path(
            [
              [x, h, d],
              [
                x + 11 * cos((k * PI) / 24),
                h + 10 * fold * sin((k * PI) / 24),
                d,
              ],
            ],
            "#f6d6a7",
            2,
          );
      });
      box(s + 1, 18, z, 21, H * 0.95, 50, "#a6714d");
      box(s + 1, 18, z, 33, H * 0.21, 60, "#c68a53");
    }
    box(0, y - 8 * fold, z, 680, 11 * fold, 65, "#724537");
    for (let i = -18; i <= 18; i++)
      box(i * 18, y + 3 * fold, z, 7, 4 * fold, 60, "#8d5637");
    [-19, 19].forEach((v) =>
      box(0, y + 6 * fold, z + v, 680, 5 * fold, 4, "#2e4643"),
    );
    const h = (k: number) => y + fold * (10 + k),
      bb = (
        dx: number,
        dy: number,
        w: number,
        H: number,
        d: number,
        col: string,
        off = 0,
      ) => box(x + dx, h(dy), z + off, w, H * fold, d, col);
    const disk = (
      a: number,
      b: number,
      r: number,
      col: string,
      offset = 27,
    ) => {
      const center = project(x + a, h(b), z + offset);
      g.save();
      g.translate(...center);
      g.transform(
        cosYaw * zoom,
        -sinYaw * sinPitch * zoom,
        0,
        cosPitch * zoom * fold,
        0,
        0,
      );
      circle(0, 0, r, col);
      g.restore();
    };
    for (let i = 1; i <= 2; i++) {
      const a = -115 * i;
      bb(a, 12, 115, 7, 50, black);
      bb(a, 18, 106, 47, 46, r);
      bb(a, 33, 107, 30, 47, "#ffe4ac");
      for (let j = -2; j <= 2; j++)
        bb(a + 19 * j, 37, 14, 21, 2, "#324b4d", 24);
      bb(a, 63, 113, 8, 54, black);
      for (let j = -1; j <= 1; j += 2) {
        disk(a + j * 34, 10, 10, black);
        disk(a + j * 34, 10, 4, "#f9c55c", 28);
      }
    }
    bb(0, 15, 115, 12, 48, r);
    bb(-31, 26, 44, 50, 48, r);
    bb(-31, 46, 30, 24, 2, "#ffc974", 25);
    bb(-31, 48, 23, 20, 2, black, 27);
    bb(-31, 46, 3, 23, 2, "#ffca73", 29);
    bb(-31, 76, 54, 8, 55, black);
    bb(19, 28, 59, 31, 42, black);
    bb(35, 59, 13, 20, 17, black);
    bb(35, 75, 23, 7, 22, r);
    bb(5, 58, 13, 11, 13, "#da8a31");
    bb(49, 29, 7, 30, 44, "#e5943b");
    bb(58, 39, 8, 10, 12, "#ffdc7b");
    bb(55, 12, 17, 10, 53, black);
    [-35, -3, 29].forEach((a) => {
      disk(a, 15, 16, black);
      disk(a, 15, 12, r, 28);
      disk(a, 15, 8, "#8f321e", 29);
      disk(a, 15, 4, "#f5c675", 30);
    });
    path(
      [-35, -3, 29].map((a) => [
        x + a + 7 * sin(x / 16),
        h(15 - 7 * cos(x / 16)),
        z + 32,
      ]),
      "#f0d4aa",
      4,
    );
    smoke(x + 35, h(84), z, true);
  }
  function cabin() {
    const h = (y: number) => 18 + y * fold,
      body = (
        x: number,
        y: number,
        z: number,
        w: number,
        H: number,
        d: number,
        c: string,
      ) => box(x, h(y), z, w, H * fold, d, shade(c));
    for (let j = 7; j >= 0; j--) {
      const x = 44 + 38 * sin(j * 0.74),
        z = 87 + 18 * j;
      box(
        x,
        17,
        z,
        26 + 16 * random(j),
        2,
        10,
        shade("#99764b"),
        shade("#e1c693"),
      );
    }
    shadow(36, 18, -6, 245, 173, 0.63);
    body(35, 0, -7, 217, 126, 148, "#a44f28");
    for (let j = 0; j < 10; j++) body(35, j * 12, -7, 220, 10, 151, "#cc7843");
    face(
      [
        [-74, h(120), 69],
        [35, h(238), 69],
        [144, h(120), 69],
      ],
      shade("#ad552c"),
    );
    for (let j = 0; j < 8; j++) {
      const x = 93 - 11 * j;
      path(
        [
          [35 - x, h(131 + 12 * j), 69],
          [35 + x, h(131 + 12 * j), 69],
        ],
        shade("#e49b5a"),
        8,
      );
    }
    for (const x of [-28, 97]) {
      body(x, 43, 72, 48, 60, 8, "#542f22");
      body(x, 48, 77, 40, 50, 6, "#ffda72");
      body(x, 46, 80, 4, 54, 5, "#68311c");
      body(x, 72, 80, 40, 4, 6, "#6c3929");
      body(x, 39, 80, 54, 5, 15, "#ffc270");
    }
    body(35, 5, 76, 44, 91, 12, "#412e26");
    body(35, 5, 82, 35, 84, 8, "#326356");
    body(22, 42, 86, 6, 6, 3, "#ffcb66");
    body(35, 0, 101, 87, 7, 28, "#895134");
    body(35, 6, 90, 76, 7, 26, "#ae7246");
    body(35, 148, 74, 39, 40, 8, "#67361f");
    body(35, 152, 79, 30, 32, 7, "#ffe78c");
    body(35, 151, 84, 4, 34, 2, "#904126");
    body(35, 165, 84, 31, 4, 2, "#904126");
    for (const s of [1, -1]) {
      const f = (a: number, z: number, d = 0): Vertex => [
        35 + 131 * a * s,
        h(245 - 140 * a + d),
        z,
      ];
      face(
        [f(0, -104), f(1, -104), f(1, 95), f(0, 95)],
        s === -1 ? "#b03c21" : "#ed7d3b",
      );
      for (let j = 0; j < 10; j++)
        path(
          [f(j / 10, -104), f(j / 10, 95)],
          s === -1 ? "#d3592b" : "#ffc276",
          6,
        );
      face([f(0, 95), f(1, 95), f(1, 95, -14), f(0, 95, -14)], "#652b1d");
      path([f(0, 95, 4), f(1, 95, 4)], "#ffda8a", 7);
    }
    body(-39, 186, -44, 27, 82, 33, "#94462e");
    body(-39, 261, -44, 36, 12, 41, "#5f3b29");
    smoke(-39, h(275), -44, false);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++)
        body(162 * side + i * 34, 0, 134, 8, 46 + (i % 2) * 6, 8, "#915830");
      for (let j = 0; j < 2; j++)
        body(162 * side + 68, 10 + 20 * j, 139, 155, 7, 6, "#ca8a52");
    }
  }
  function camp() {
    const h = (y: number) => 18 + y * fold;
    shadow(44, 18, 0, 260, 150, 0.65);
    const a: Vertex = [-112, h(0), 86],
      b: Vertex = [100, h(0), 86],
      c: Vertex = [-4, h(173), 86],
      d: Vertex = [76, h(157), -76],
      e: Vertex = [176, h(0), -76];
    face(
      [b, c, d, e],
      grad(originY - 180 * zoom, 175 * zoom, "#e28b45", "#9d4829"),
    );
    for (let j = 0; j < 3; j++) {
      const f = (p: Vertex, q: Vertex) => mixVertex(p, q, 0.22 + j * 0.28);
      path([f(c, d), f(b, e)], "#ffcf7a64", 2);
    }
    face(
      [a, b, c],
      grad(originY - 145 * zoom, 162 * zoom, "#ef8c31", "#ffde83"),
    );
    face(
      [
        [-69, h(0), 87],
        [-6, h(149), 87],
        [65, h(0), 87],
      ],
      "#622f28",
    );
    face(
      [
        [-40, h(1), 88],
        [-6, h(137), 88],
        [63, h(1), 88],
      ],
      "#281f2b",
    );
    face(
      [
        [-6, h(140), 90],
        [76, h(0), 90],
        [6, h(17), 90],
      ],
      "#ec782d",
    );
    path([a, c, b], "#ffc567", 8);
    path([c, d], "#ffdd8b", 6);
    path([[-161, 16, 128], c, [176, 16, 155]], "#fbd89b", 2);
    for (const x of [-161, 176])
      box(x, 15, x < 0 ? 128 : 155, 4, 22 * fold, 6, "#6d3928");
    const [cx, cy] = project(-66, h(2), 162);
    glow(cx, cy, 175, 70, "#ff8b2794", "#fd8e1600");
    for (let j = 0; j < 7; j++) {
      const q = (j * tau) / 7;
      box(
        -66 + 36 * cos(q),
        h(2),
        162 + 24 * sin(q),
        21,
        10 * fold,
        15,
        "#68656a",
        "#978271",
      );
    }
    glow(cx, cy - 37, 108, 112, "#ffb320aa", "#ffac2700");
    for (let i = 0; i < 8; i++) {
      const k = seconds * 7 + i * 5,
        x = -66 + sin(k) * 12,
        z = 164 + 2 * i;
      face(
        [
          [x - 17, h(10), z],
          [x - 16 + sin(k) * 6, h(34), z],
          [x + cos(k * 0.26) * 15, h(74 + 13 * sin(k) - 5 * i), z],
          [x + 17, h(23), z],
          [x + 11, h(10), z],
        ],
        i < 4 ? "#ff652e" : i < 6 ? "#ffbd2e" : "#fff2a5",
      );
    }
    for (let i = 0; i < 24; i++) {
      const q = (seconds * 0.55 + random(i)) % 1,
        [x, y] = project(-66 + 33 * sin(i * 9 + q * 4), h(26 + 120 * q), 167);
      circle(x, y, 2.8 * (1 - q), "#ffe283");
    }
    for (let j = 0; j < 30; j++) {
      const [x, y] = project(
        -351 + random(j + 4) * 691,
        h(38 + random(j + 77) * 107 + 13 * sin(seconds * 1.5 + j)),
        39 + 80 * random(j * 7),
      );
      if (abs(x - originX) < 150) continue;
      glow(x, y, 10, 10, "#ffcd5396", "#ffcd5300");
      circle(x, y, 1.3 + 0.9 * sin(seconds * 3 + j), "#fff486");
    }
  }
  function landscape() {
    if (fold < 0.02) return;
    g.save();
    g.globalAlpha = smooth(fold * 3.5);
    meadow();
    const m = scene === 0 ? -26 : scene === 1 ? 111 : -86;
    peak(-173, -138, 222, scene === 1 ? 222 : 268, "#769d90", false);
    peak(165, -139, 215, scene === 0 ? 252 : 273, "#578d89", true);
    peak(
      m,
      -97,
      222,
      scene === 0 ? 364 : scene === 1 ? 296 : 333,
      scene === 1 ? "#a5a367" : "#538781",
      true,
    );
    peak(-194, -90, 163, 164, "#587b52", false);
    peak(233, -63, 140, 139, "#678652", false);
    trees([
      [-296, -58, 159, 2],
      [-253, -57, 130, 3],
      [-182, -46, 109, 1],
      [-120, -49, 140, 5],
      [-59, -47, 126, 3],
      [0, -63, 76, 0],
      [116, -65, 105, 4],
      [187, -47, 129, 5],
      [232, -34, 111, 3],
      [308, -33, 180, 0],
      [283, -33, 114, 4],
    ]);
    if (scene === 0) train();
    if (scene === 1) cabin();
    if (scene === 2) camp();
    trees([
      [-342, 98, 196, 0],
      [-294, 158, 135, 3],
      [-242, 161, 82, 4],
      [-203, 171, 94, 5],
      [326, 112, 177, 2],
      [274, 163, 106, 0],
      [352, 171, 83, 4],
      [206, 178, 65, 3],
    ]);
    for (let j = 0; j < 27; j++) {
      const x = (103 + random(j * 4) * 266) * (j % 2 ? -1 : 1),
        z = 177 + random(j) * 30;
      if (scene === 0 && x < 0 && x > -185) continue;
      const d = 5 + random(j) * 6;
      face(
        [
          [x, 17, z],
          [x - d, 17 + fold * d * 1.5, z],
          [x, 17 + d * fold, z],
          [x + d, 17 + fold * d * 2, z],
          [x + 4, 17, z],
        ],
        shade(j % 2 ? "#86a05d" : "#5c8756"),
      );
    }
    g.restore();
  }
  function lettering(frame: PaperBookFrame) {
    const text = tone("#253f36", "#f9efd6", night),
      accent = tone("#b14c2d", "#ffc87c", night),
      muted = tone("#4e5b4f", "#d9dfdb", night);
    const heading = shorten(frame.title, 10).join(""),
      label = shorten(frame.label, 12).join("");
    const page = String(frame.index + 1).padStart(2, "0"),
      pages = String(frame.count).padStart(2, "0");
    let arr = heading.split(/[，,、。]/u).filter(Boolean);
    if (
      arr.length > 2 ||
      arr.some((a) => Array.from(a).length > 5) ||
      arr.length === 0
    ) {
      const letters = Array.from(heading),
        half = Math.ceil(letters.length / 2);
      arr = [
        letters.slice(0, half).join(""),
        letters.slice(half).join(""),
      ].filter(Boolean);
    }
    const a = tall ? 450 : 96,
      y = tall ? 120 : 193,
      lineH = tall ? 112 : 119;
    g.save();
    g.translate(0, 22 * (1 - smooth(localTime / 0.92)));
    g.globalAlpha = smooth(fold);
    g.font = 'bold 27px "Microsoft YaHei",sans-serif';
    const x = tall
      ? a - (Math.min(340, g.measureText(label).width) + 82) / 2
      : a;
    g.lineJoin = "round";
    g.lineCap = "round";
    line(
      [
        [x, y + 6],
        [x + 17, y - 21],
        [x + 25, y - 9],
        [x + 36, y - 29],
        [x + 60, y + 6],
        [x, y + 6],
      ],
      accent,
      3.7,
    );
    line(
      [
        [x + 20, y + 6],
        [x + 25, y - 9],
      ],
      accent,
      3.7,
    );
    circle(x + 9, y - 26, 5, accent);
    g.fillStyle = accent;
    g.textAlign = "left";
    g.fillText(label, x + 82, y + 5, 340);
    g.textAlign = tall ? "center" : "left";
    const lines = arr;
    const maxChars = Math.max(1, ...lines.map((v) => Array.from(v).length)),
      size = Math.min(109, (tall ? 770 : 451) / maxChars);
    g.font =
      "bold " +
      size +
      'px "STKaiti","KaiTi","Kaiti SC","Songti SC","SimSun",serif';
    g.fillStyle = text;
    lines.forEach((s, i) => {
      g.fillText(
        s,
        a,
        y +
          (tall ? 137 : 163) +
          i * lineH +
          (lines.length === 1 ? lineH * 0.46 : 0) +
          (1 - smooth(localTime / 0.99)) * i * 14,
        tall ? 760 : 452,
      );
    });
    const sy = y + (tall ? 323 : 374),
      L = tall ? 18 : 12;
    g.font =
      (tall ? 38 : 34) + 'px "STKaiti","KaiTi","Microsoft YaHei",sans-serif';
    g.fillStyle = muted;
    const phrase = shorten(frame.subtitle, 2 * L);
    let n =
      phrase.findIndex(
        (s, i) =>
          "，。！？、,.".includes(s) &&
          i > 3 &&
          i < L &&
          phrase.length - i <= L + 1,
      ) + 1;
    if (phrase.length <= L) n = phrase.length;
    else if (!n) n = Math.ceil(phrase.length / 2);
    [phrase.slice(0, n), phrase.slice(n)].forEach((s, i) =>
      g.fillText(s.join(""), a, sy + 50 * i, tall ? 770 : 448),
    );
    if (!tall) {
      const yy = 764;
      g.font = "italic 39px Georgia,serif";
      g.fillStyle = accent;
      g.fillText(page, a, yy, 68);
      line(
        [
          [a + 72, yy - 10],
          [a + 232, yy - 10],
        ],
        tone("#bdaf93", "#657d8a", night),
        2.2,
      );
      line(
        [
          [a + 72, yy - 10],
          [
            a + 72 + 160 * clamp((frame.index + frame.progress) / frame.count),
            yy - 10,
          ],
        ],
        accent,
        4,
      );
      g.fillStyle = muted;
      g.font = "italic 30px Georgia,serif";
      g.fillText(pages, a + 254, yy, 115);
    } else {
      g.fillStyle = accent;
      g.font = "italic 41px Georgia";
      g.textAlign = "center";
      g.fillText(page + "   /   " + pages, 450, 1491, 560);
    }
    g.restore();
  }

  return function draw(frame: PaperBookFrame) {
    const { index, count, progress, yaw } = frame;
    tall = cv.height > cv.width;
    // A cycle has three pop-ups. Keep the absolute clock for camera movement,
    // and interpolate the palette only when there is a previous or next page.
    scene = index % 3;
    localTime = clamp(progress) * 5;
    seconds = index * 5 + localTime;
    const atStart = localTime < 2.5;
    const transition =
      !frame.skipTurn && (atStart ? index > 0 : index + 1 < count);
    const distance = atStart ? localTime : localTime - 5;
    const neighbor = atStart ? (scene + 2) % 3 : (scene + 1) % 3;
    const blend = transition ? smooth(0.5 - abs(distance) / 1.15) : 0;
    night = lerp(Number(scene === 2), Number(neighbor === 2), blend);
    warm = lerp(Number(scene === 1), Number(neighbor === 1), blend);
    fold = transition ? smooth((abs(distance) - 0.06) / 0.56) : 1;
    const angle = 0.29 * cos(seconds * 0.44 + 0.37) + clamp(yaw, -0.32, 0.32);
    cosYaw = cos(angle);
    sinYaw = sin(angle);
    sinPitch = sin(0.435 + 0.035 * cos(seconds * 0.8));
    cosPitch = sqrt(1 - sinPitch * sinPitch);
    // Avoid a camera jump while the turning page is visible.
    zoom = (tall ? 0.854 : 1.026) * (1 - 0.023 * cos(PI * (index + progress)));
    originX = tall ? 450 : 1059;
    originY = tall ? 1140 : 610;
    const W = tall ? 900 : 1600,
      H = tall ? 1600 : 900;
    g.save();
    g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    g.lineJoin = "round";
    g.lineCap = "round";
    paper(W, H);
    skyArt();
    book();
    landscape();
    if (transition) turn((distance + 0.53) / 1.06);
    lettering(frame);
    if (texture) {
      g.globalCompositeOperation = "soft-light";
      g.fillStyle = texture;
      g.fillRect(0, 0, W, H);
    }
    g.restore();
  };
}
