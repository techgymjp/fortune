'use strict';
// 高度400kmの人工衛星から見た地球（透視投影・ピクセル単位でレンダリング）
// 陸地は Natural Earth のデータ。海・植生・雲・夜景・大気はその場で生成する。
(() => {
  const TAU = Math.PI * 2;
  const EARTH_KM = 6371;

  // ----- 乱数とノイズ -----
  function mulberry(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // 経度方向にループするフラクタルノイズ
  function noiseMap(w, h, seed, octaves, base) {
    const rnd = mulberry(seed);
    const out = new Float32Array(w * h);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      const gw = base << o, gh = Math.max(2, (base << o) >> 1);
      const grid = new Float32Array(gw * (gh + 1));
      for (let i = 0; i < grid.length; i++) grid[i] = rnd();
      for (let y = 0; y < h; y++) {
        const fy = (y / h) * gh, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < w; x++) {
          const fx = (x / w) * gw, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
          const x1 = (x0 + 1) % gw;
          const a = grid[y0 * gw + x0], b = grid[y0 * gw + x1];
          const c = grid[(y0 + 1) * gw + x0], d = grid[(y0 + 1) * gw + x1];
          out[y * w + x] += amp * ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy);
        }
      }
      total += amp; amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  }
  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = r * 2 + 1;
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[y * w + ((k + w) % w)];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = s / n;
        s += src[y * w + ((x + r + 1) % w)] - src[y * w + ((x - r + w) % w)];
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
        out[y * w + x] = s / n;
      }
    }
    return out;
  }
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  // ----- 地球のテクスチャ（昼の色・夜景・雲） -----
  function buildTextures() {
    const L = window.EARTH_LAND;
    const w = L.w, h = L.h;
    const raw = atob(L.bits);
    const land = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) if (raw.charCodeAt(i >> 3) & (1 << (i & 7))) land[i] = 1;

    const coast = boxBlur(boxBlur(land, w, h, 3), w, h, 3); // 海岸からの近さ
    const soft = boxBlur(land, w, h, 1); // 海岸線をなめらかに
    const n1 = noiseMap(w, h, 7, 6, 8);
    const n2 = noiseMap(w, h, 21, 5, 16);
    const n3 = noiseMap(w, h, 33, 3, 128); // 街の細かいかたまり
    const day = new Float32Array(w * h * 3);
    let lights = new Float32Array(w * h);
    const water = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const lat = 90 - (y + 0.5) / h * 180, al = Math.abs(lat);
      for (let x = 0; x < w; x++) {
        const i = y * w + x, nz = n1[i], nz2 = n2[i];
        // 陸
        const desert = clamp01(1 - Math.abs(al - 24) / 13) * clamp01((nz - 0.36) * 3) * (1 - clamp01((coast[i] - 0.75) * 3) * 0.5);
        const ice = clamp01(clamp01((al - 64) / 8) + (lat < -60 ? 1 : 0));
        const tundra = clamp01((al - 50) / 12);
        const tropic = clamp01(1 - al / 18);
        let lr = mix(40, 72, nz2), lg = mix(86, 118, nz), lb = mix(38, 50, nz2);
        lr = mix(lr, 26, tropic * 0.5); lg = mix(lg, 92, tropic * 0.4); lb = mix(lb, 34, tropic * 0.5);
        lr = mix(lr, 122, tundra * 0.6); lg = mix(lg, 116, tundra * 0.5); lb = mix(lb, 90, tundra * 0.6);
        lr = mix(lr, mix(190, 226, nz2), desert); lg = mix(lg, mix(150, 186, nz2), desert); lb = mix(lb, mix(98, 130, nz), desert);
        lr = mix(lr, 238, ice); lg = mix(lg, 244, ice); lb = mix(lb, 250, ice);
        // 海
        const shallow = clamp01((coast[i] - 0.04) * 2.4);
        let or = mix(10, 30, shallow) + nz * 8, og = mix(52, 130, shallow) + nz * 16, ob = mix(120, 185, shallow) + nz * 18;
        const sea = clamp01((al - 74) / 6);
        or = mix(or, 214, sea); og = mix(og, 228, sea); ob = mix(ob, 240, sea);
        const k = soft[i];
        day[i * 3] = mix(or, lr, k); day[i * 3 + 1] = mix(og, lg, k); day[i * 3 + 2] = mix(ob, lb, k);
        water[i] = (1 - k) * (1 - sea);
        // 夜景：海岸に近い温帯ほど明るい
        if (land[i] > 0.5) {
          const pop = clamp01(coast[i] * 1.4 - 0.25) * clamp01(1 - Math.abs(al - 32) / 34) * (1 - ice) * (1 - desert * 0.7);
          const city = clamp01((n3[i] - 0.45) * 3.5) * (0.35 + 0.65 * clamp01((nz2 - 0.4) * 3));
          lights[i] = clamp01(pop * city * 1.6);
        }
      }
    }
    // 街の光がにじむように少しぼかして重ねる
    const halo = boxBlur(lights, w, h, 2);
    for (let i = 0; i < w * h; i++) lights[i] = Math.min(1, lights[i] * 0.8 + halo[i] * 0.9);
    // 雲
    const cw = 1024, ch = 512;
    const cn = noiseMap(cw, ch, 99, 5, 20); // 雲のかたまり（数百km規模）
    const clouds = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      const lat = 90 - (y + 0.5) / ch * 180;
      const band = 0.58 + 0.22 * Math.cos(lat * Math.PI / 180 * 3);
      for (let x = 0; x < cw; x++) clouds[y * cw + x] = clamp01((cn[y * cw + x] - 0.6 + band * 0.22) * 4.5);
    }
    return { w, h, day, lights, water, clouds, cw, ch };
  }

  // ----- 衛星からのビュー -----
  // altitudeKm: 高度, horizonY: 画面中央での地平線の高さ, hfov: 横の視野角
  function create(opts) {
    const { viewW, viewH } = opts;
    const k = 1 + (opts.altitudeKm || 400) / EARTH_KM; // 地球半径を1としたときの衛星の位置
    const hfov = (opts.hfovDeg || 74) * Math.PI / 180;
    const f = (viewW / 2) / Math.tan(hfov / 2);
    const dip = Math.acos(1 / k); // 地平線の見下ろし角
    const pitch = dip - Math.atan(((opts.horizonY || viewH * 0.55) - viewH / 2) / f); // カメラを下に向ける角度
    const tex = buildTextures();
    let res = opts.res || 1;
    let gw, gh, canvas, cctx, img, P;

    // 画面の各ピクセルについて、視線が地球に当たる位置（カメラ基準の座標）を前計算する
    function setup() {
      gw = Math.round(viewW * res); gh = Math.round(viewH * res);
      canvas = document.createElement('canvas');
      canvas.width = gw; canvas.height = gh;
      cctx = canvas.getContext('2d');
      img = cctx.createImageData(gw, gh);
      const n = gw * gh;
      P = {
        hit: new Uint8Array(n), qx: new Float32Array(n), qy: new Float32Array(n), qz: new Float32Array(n),
        dx: new Float32Array(n), dy: new Float32Array(n), dz: new Float32Array(n),
        mu: new Float32Array(n), alt: new Float32Array(n),
      };
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      for (let py = 0; py < gh; py++) {
        const sy = (viewH / 2 - (py + 0.5) / res) / f;
        for (let px = 0; px < gw; px++) {
          const i = py * gw + px;
          const sx = ((px + 0.5) / res - viewW / 2) / f;
          // カメラ座標（右=x, 上=y, 前=z）→ 局所座標（右, 天頂, 進行方向）。下向きに pitch 回転
          let dx = sx, dy = sy * cp - sp, dz = sy * sp + cp;
          const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
          P.dx[i] = dx; P.dy[i] = dy; P.dz[i] = dz;
          // 衛星は (0, k, 0)。単位球との交点
          const b = k * dy, disc = b * b - (k * k - 1);
          if (disc > 0 && -b - Math.sqrt(disc) > 0) {
            const t = -b - Math.sqrt(disc);
            const qx = dx * t, qy = k + dy * t, qz = dz * t;
            P.hit[i] = 1; P.qx[i] = qx; P.qy[i] = qy; P.qz[i] = qz;
            P.mu[i] = -(dx * qx + dy * qy + dz * qz); // 視線と地面の角度（地平線付近で0）
          } else {
            // 宇宙側：視線が地球に最も近づく高さ（大気の光の計算用）
            P.hit[i] = 0;
            const tc = Math.max(0, -b);
            const cx = dx * tc, cy = k + dy * tc, cz = dz * tc;
            P.alt[i] = Math.hypot(cx, cy, cz) - 1;
          }
        }
      }
    }

    // nadir: 衛星の真下（単位ベクトル）, heading: 進行方向（単位ベクトル）
    // sun: 太陽の向き（局所座標 [右, 天頂, 進行方向]）
    function draw(ctx, { nadir, heading, sun, time, glow = 1, moon = 0.5 }) {
      const moonlight = 0.12 + 0.28 * moon; // 満月ほど明るい
      const [nx, ny, nz] = nadir, [hx, hy, hz] = heading;
      // 右方向 = 進行方向 × 天頂
      const rx = hy * nz - hz * ny, ry = hz * nx - hx * nz, rz = hx * ny - hy * nx;
      const [lx, ly, lz] = sun;

      const { w, h, day, lights, water, clouds, cw, ch } = tex;
      const data = img.data;
      const cloudShift = time * 0.004;
      for (let i = 0, n = gw * gh; i < n; i++) {
        const o = i * 4;
        if (!P.hit[i]) {
          // 大気の光（地平線のすぐ上の青い層）
          const a = P.alt[i];
          if (a < 0.03) {
            const dx = P.dx[i], dy = P.dy[i], dz = P.dz[i];
            const toward = clamp01((dx * lx + dy * ly + dz * lz) * 0.5 + 0.5);
            const sunUp = clamp01(ly * 3 + 0.6);
            const inten = Math.exp(-a / 0.0045) * (0.35 + 0.65 * sunUp) * glow;
            const warm = Math.pow(toward, 6) * (1 - clamp01(ly * 4));
            let rr = mix(90, 255, warm), gg = 170, bb = mix(255, 90, warm), aa = clamp01(inten * (0.75 + warm));
            // 夜のエアグロー：地平線の少し上に緑の薄い帯
            const ag = Math.exp(-Math.pow((a - 0.0075) / 0.0022, 2)) * (1 - sunUp) * 0.55 * glow;
            rr = mix(rr, 120, ag); gg = mix(gg, 255, ag); bb = mix(bb, 150, ag); aa = Math.max(aa, ag);
            data[o] = rr; data[o + 1] = gg; data[o + 2] = bb; data[o + 3] = aa * 255;
          } else data[o + 3] = 0;
          continue;
        }
        const qx = P.qx[i], qy = P.qy[i], qz = P.qz[i];
        // 地球の座標（ECEF）→ 緯度経度
        const ex = qx * rx + qy * nx + qz * hx;
        const ey = qx * ry + qy * ny + qz * hy;
        const ez = qx * rz + qy * nz + qz * hz;
        const lat = Math.asin(ez < -1 ? -1 : ez > 1 ? 1 : ez);
        const lon = Math.atan2(ey, ex);
        const u = (lon / TAU + 0.5) * w, v = (0.5 - lat / Math.PI) * h;
        // 双線形補間で色を取る（近くで見てもブロック状にならないように）
        const x0 = Math.floor(u), y0 = Math.min(h - 2, Math.max(0, Math.floor(v - 0.5)));
        const fx = u - x0, fy = clamp01(v - 0.5 - y0);
        const xa = ((x0 % w) + w) % w, xb = (xa + 1) % w;
        const i00 = y0 * w + xa, i10 = y0 * w + xb, i01 = i00 + w, i11 = i10 + w;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        let r = day[i00 * 3] * w00 + day[i10 * 3] * w10 + day[i01 * 3] * w01 + day[i11 * 3] * w11;
        let g = day[i00 * 3 + 1] * w00 + day[i10 * 3 + 1] * w10 + day[i01 * 3 + 1] * w01 + day[i11 * 3 + 1] * w11;
        let b = day[i00 * 3 + 2] * w00 + day[i10 * 3 + 2] * w10 + day[i01 * 3 + 2] * w01 + day[i11 * 3 + 2] * w11;
        const wat = water[i00] * w00 + water[i10] * w10 + water[i01] * w01 + water[i11] * w11;
        // 光（地面の法線＝交点の位置）
        const dot = qx * lx + qy * ly + qz * lz;
        const light = clamp01(dot * 1.25 + 0.1);
        const amb = moonlight * (1 - light); // 夜側は月明かりでうっすら青く見える
        r = r * light + r * amb * 0.5; g = g * light + g * amb * 0.6; b = b * light + b * amb * 0.9 + 6 * amb;
        // 夕焼け色（明暗の境目）
        const dusk = clamp01(1 - Math.abs(dot) * 6) * 0.6;
        r += 70 * dusk; g += 25 * dusk;
        // 雲（高いところを流れる）
        let cu = (lon / TAU + 0.5 + cloudShift) % 1; if (cu < 0) cu += 1;
        // 雲も双線形補間でなめらかに
        const cx = cu * cw - 0.5, cy2 = Math.min(ch - 1.001, Math.max(0, v / h * ch - 0.5));
        const cx0 = Math.floor(cx), cy0 = cy2 | 0, cfx = cx - cx0, cfy = cy2 - cy0;
        const ca0 = ((cx0 % cw) + cw) % cw, ca1 = (ca0 + 1) % cw, crow = cy0 * cw, crow2 = Math.min(ch - 1, cy0 + 1) * cw;
        let ca = (clouds[crow + ca0] * (1 - cfx) + clouds[crow + ca1] * cfx) * (1 - cfy) + (clouds[crow2 + ca0] * (1 - cfx) + clouds[crow2 + ca1] * cfx) * cfy;
        ca = ca * ca * (3 - 2 * ca); // 雲のふちをくっきり
        const cl = 250 * (0.1 + 0.9 * light) + 70 * amb;
        r = mix(r, cl + 30 * dusk, ca * 0.88); g = mix(g, cl, ca * 0.88); b = mix(b, cl + 6, ca * 0.88);
        // 夜景
        const dark = 1 - clamp01(dot * 4 + 0.35);
        if (dark > 0) {
          const lt = lights[i00] * w00 + lights[i10] * w10 + lights[i01] * w01 + lights[i11] * w11;
          if (lt > 0) { const li = lt * dark * (1 - ca * 0.6) * 330; r += li; g += li * 0.74; b += li * 0.38; }
        }
        // 海のきらめき（太陽の反射）
        if (wat > 0.1 && dot > 0) {
          let hx2 = lx - P.dx[i], hy2 = ly - P.dy[i], hz2 = lz - P.dz[i];
          const hl = Math.hypot(hx2, hy2, hz2);
          const sp2 = (qx * hx2 + qy * hy2 + qz * hz2) / hl;
          if (sp2 > 0.9) { const s = Math.pow(sp2, 120) * 255 * wat * (1 - ca); r += s; g += s * 0.95; b += s * 0.8; }
        }
        // 遠くほど大気でかすむ（地平線付近が青白く光る）
        const mu = P.mu[i];
        const haze = Math.pow(1 - clamp01(mu * 3.2), 3) * (0.4 + 0.6 * clamp01(dot * 2 + 0.5)) * glow;
        r = mix(r, 120, haze * 0.8); g = mix(g, 175, haze * 0.8); b = mix(b, 255, haze * 0.85);
        data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
      }
      cctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(canvas, 0, 0, viewW, viewH);
      ctx.restore();
    }

    function setRes(r) { if (r !== res) { res = r; setup(); } }
    setup();
    // 画面の x 位置での地平線の高さ（太陽の位置決め用）
    function horizonAt(x) {
      const sx = (x - viewW / 2) / f;
      // 視線の下向き角が dip になる画面の y を求める（近似）
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      let lo = 0, hi = viewH;
      for (let it = 0; it < 30; it++) {
        const mid = (lo + hi) / 2, sy = (viewH / 2 - mid) / f;
        let dy = sy * cp - sp; const dl = Math.hypot(sx, dy, sy * sp + cp); dy /= dl;
        const b = k * dy, disc = b * b - (k * k - 1);
        if (disc > 0 && -b - Math.sqrt(disc) > 0) hi = mid; else lo = mid;
      }
      return hi;
    }
    // 局所座標の向き → 画面上の位置（画面の後ろ側なら null）
    function project([dx, dy, dz]) {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cy = dy * cp + dz * sp, cz = -dy * sp + dz * cp;
      if (cz <= 0.02) return null;
      return { x: viewW / 2 + f * dx / cz, y: viewH / 2 - f * cy / cz };
    }
    // その向きが地球に隠れているか
    function occluded([dx, dy, dz]) {
      const b = k * dy, disc = b * b - (k * k - 1);
      return disc > 0 && -b - Math.sqrt(disc) > 0;
    }
    return { draw, setRes, get res() { return res; }, horizonAt, project, occluded };
  }

  window.EarthView = { create };
})();
