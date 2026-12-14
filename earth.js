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
  // 細かい模様用：上下左右がつながる繰り返しノイズ（N×N）
  function tileNoise(N, seed, octaves, base) {
    const rnd = mulberry(seed);
    const out = new Float32Array(N * N);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      const g = base << o, grid = new Float32Array(g * g);
      for (let i = 0; i < grid.length; i++) grid[i] = rnd();
      for (let y = 0; y < N; y++) {
        const fy = (y / N) * g, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % g;
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * g, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % g;
          const a = grid[y0 * g + x0], b = grid[y0 * g + x1], c = grid[y1 * g + x0], d = grid[y1 * g + x1];
          out[y * N + x] += amp * ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy);
        }
      }
      total += amp; amp *= 0.55;
    }
    let mn = 1, mx = 0;
    for (let i = 0; i < out.length; i++) { out[i] /= total; mn = Math.min(mn, out[i]); mx = Math.max(mx, out[i]); }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - mn) / (mx - mn);
    return out;
  }
  const DN = 256, DETAIL = tileNoise(DN, 4242, 5, 4);
  // 繰り返しノイズを双線形補間で取り出す（u, v は DN 単位）
  function detail(u, v) {
    const x0f = Math.floor(u), y0f = Math.floor(v), tx = u - x0f, ty = v - y0f;
    const x0 = ((x0f % DN) + DN) % DN, y0 = ((y0f % DN) + DN) % DN, x1 = (x0 + 1) % DN, y1 = (y0 + 1) % DN;
    const a = DETAIL[y0 * DN + x0], b = DETAIL[y0 * DN + x1], c = DETAIL[y1 * DN + x0], d = DETAIL[y1 * DN + x1];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }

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

  // ----- 大気光（夜の地球のふちに見える光） -----
  // 高さ約97kmの酸素原子（557.7nm）が出す緑の光と、約250kmのかすかな赤い光。
  // 視線がこの光る層を通る道のりの長さで明るさが決まる（ふちを横切る視線ほど長く通るので明るい）。
  // a: 視線が地球の中心に一番近づく点の高さ(km)。地球に当たる視線は負になる。
  const AG = (() => {
    const R = EARTH_KM, A0 = -150, STEP = 2.5, N = 181;
    const layers = [[97, 6, 1], [250, 40, 0.05]]; // [高さ, 厚さ(半値幅の約0.6倍), 強さ]  緑の層は半値幅10km程度の薄い層
    function column(a, [h0, w, k]) {
      // ∫ E(h) (R+h)/√((R+h)²-(R+a)²) dh を、u=√(h-a) と置いてなめらかに積分する
      const lo = Math.sqrt(Math.max(0, -a)), hi = Math.sqrt(600 - a), n = 400;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const u = lo + (hi - lo) * (i + 0.5) / n, h = a + u * u;
        if (h < 0) continue;
        sum += k * Math.exp(-(((h - h0) / w) ** 2)) * (R + h) * 2 / Math.sqrt(2 * R + h + a);
      }
      return sum * (hi - lo) / n;
    }
    const g = new Float32Array(N), rd = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = A0 + i * STEP; g[i] = column(a, layers[0]); rd[i] = column(a, layers[1]); }
    // 宇宙側（両側を通る）の一番明るいところを 1 にそろえる
    let mx = 0; for (let i = 0; i < N; i++) if (A0 + i * STEP >= 0) mx = Math.max(mx, 2 * g[i]);
    for (let i = 0; i < N; i++) { g[i] /= mx; rd[i] /= mx; }
    // 表より下（地球の真ん中寄り）は、薄い層を斜めに1回通る近似で続ける
    const thin = (a, h0) => (R + h0) / Math.sqrt((R + h0) ** 2 - (R + a) ** 2);
    const kg = g[0] / thin(A0, 97), kr = rd[0] / thin(A0, 250);
    function at(a) {
      if (a <= A0) return [kg * thin(Math.max(a, -R + 1), 97), kr * thin(Math.max(a, -R + 1), 250)];
      const f = Math.min(N - 1.001, (a - A0) / STEP), i = Math.floor(f), t = f - i;
      return [g[i] + (g[i + 1] - g[i]) * t, rd[i] + (rd[i + 1] - rd[i]) * t];
    }
    return { R, A0, STEP, N, g, rd, kg, kr, at };
  })();
  const AG_GREEN = [150, 255, 105], AG_RED = [255, 80, 60], AG_POWER = 0.32;
  // 低い所を通る光は濃い大気に吸われる（地表と光る層の間が少し暗く見える）
  const agExt = (aKm) => 1 - Math.exp(-Math.max(0, aKm) / 22);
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
    // 共通の形式（昼：RGBA、夜景・雲：0〜255）にそろえる
    const day4 = new Uint8ClampedArray(w * h * 4), lt8 = new Uint8Array(w * h), cl8 = new Uint8Array(cw * ch);
    for (let i = 0; i < w * h; i++) { day4[i * 4] = day[i * 3]; day4[i * 4 + 1] = day[i * 3 + 1]; day4[i * 4 + 2] = day[i * 3 + 2]; lt8[i] = lights[i] * 255; }
    for (let i = 0; i < cw * ch; i++) cl8[i] = clouds[i] * 255;
    return { w, h, day: day4, lights: lt8, water, mw: w, mh: h, clouds: cl8, cw, ch, cloudGain: 0.88, real: false };
  }

  // ----- 本物の衛星画像（NASA Blue Marble / Black Marble / 雲） -----
  function loadImage(src) {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  }
  function pixels(im, maxW) {
    const sc = Math.min(1, maxW / im.width);
    const cw = Math.round(im.width * sc), ch = Math.round(im.height * sc);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, cw, ch);
    return { w: cw, h: ch, data: x.getImageData(0, 0, cw, ch).data };
  }
  async function loadReal(base, fallback, maxW) {
    const [dIm, nIm, cIm] = await Promise.all([loadImage(base + 'earth-day.jpg'), loadImage(base + 'earth-night.jpg'), loadImage(base + 'earth-clouds.jpg')]);
    const d = pixels(dIm, maxW), n = pixels(nIm, d.w), c = pixels(cIm, maxW / 2);
    // 昼の色：少し明るく、宇宙から見た鮮やかさに
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) lut[i] = Math.pow(i / 255, 0.82) * 255 * 1.06;
    const day = new Uint8ClampedArray(d.w * d.h * 4);
    for (let i = 0; i < d.w * d.h; i++) { day[i * 4] = lut[d.data[i * 4]]; day[i * 4 + 1] = lut[d.data[i * 4 + 1]]; day[i * 4 + 2] = lut[d.data[i * 4 + 2]]; }
    // 夜景：暗い背景を落として街の光だけを残す
    const lights = new Uint8Array(d.w * d.h);
    for (let i = 0; i < d.w * d.h; i++) { const v = Math.max(0, (n.data[i * 4] - 28) / 227); lights[i] = Math.pow(v, 1.35) * 255; }
    const clouds = new Uint8Array(c.w * c.h);
    for (let i = 0; i < c.w * c.h; i++) clouds[i] = c.data[i * 4];
    return { w: d.w, h: d.h, day, lights, water: fallback.water, mw: fallback.mw, mh: fallback.mh, clouds, cw: c.w, ch: c.h, cloudGain: 0.92, real: true };
  }


  // ===== GPU（WebGL2）で描く地球 =====
  // 1ピクセルずつの計算をGPUのシェーダーで行う。端末の解像度いっぱいでも軽く、画像もなめらかに拡大される。
  const VS = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS = `#version 300 es
precision highp float;
uniform vec2 uView, uCanvas;
uniform float uF, uK, uCp, uSp, uMoon, uGlow, uCloudShift, uReal, uCloudGain;
uniform mat3 uBasis;
uniform vec3 uSun;
uniform sampler2D uDay, uNight, uCloud, uMask, uDetail, uAirglow;
uniform vec4 uAG; // A0, STEP, N, 地球半径(km)
uniform vec2 uAGk; // 表より下の近似の係数（緑, 赤）
out vec4 outColor;
// 大気光の明るさ（緑, 赤）。aKm: 視線が一番近づく点の高さ
vec2 airglow(float aKm) {
  if (aKm <= uAG.x) {
    float R = uAG.w, rc = R + max(aKm, -R + 1.0);
    return vec2(uAGk.x * (R + 97.0) / sqrt((R + 97.0) * (R + 97.0) - rc * rc), uAGk.y * (R + 250.0) / sqrt((R + 250.0) * (R + 250.0) - rc * rc));
  }
  float u = ((aKm - uAG.x) / uAG.y + 0.5) / uAG.z;
  return texture(uAirglow, vec2(u, 0.5)).rg * 4.0;
}
const float PI = 3.14159265;
float sat(float x) { return clamp(x, 0.0, 1.0); }
// 地球のふちの大気。edge: 地球のふちのピクセル（地表すぐ上の色）
vec4 skyGlow(vec3 d, vec3 lp, float alt, bool edge) {
  float sunAt = dot(lp, uSun);
  float day = sat(sunAt * 3.0 + 0.35);
  float toward = sat(dot(d, uSun) * 0.5 + 0.5);
  float core = edge ? 1.0 : exp(-alt / 0.0016);
  float halo = edge ? 1.0 : exp(-alt / 0.0055);
  float dusk = sat(1.0 - abs(sunAt) * 5.0) * (0.5 + 0.5 * toward);
  float ws = core * 1.4 + halo + 1e-6, wc = core * 1.4 / ws, wh = halo / ws;
  vec3 c = mix(vec3(wc * 215.0 + wh * 45.0, wc * 232.0 + wh * 110.0, wc * 255.0 + wh * 235.0),
               vec3(wc * 255.0 + wh * 80.0, wc * 160.0 + wh * 95.0, wc * 90.0 + wh * 210.0), dusk) / 255.0;
  float a = (core * 0.9 + halo * 0.5) * max(day, dusk * 0.9) * uGlow;
  if (!edge && alt > 0.05) a = 0.0;
  return vec4(c, sat(a));
}
void main() {
  vec2 fr = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) * (uView.x / uCanvas.x);
  float sx = (fr.x - uView.x * 0.5) / uF, sy = (uView.y * 0.5 - fr.y) / uF;
  vec3 d = normalize(vec3(sx, sy * uCp - uSp, sy * uSp + uCp));
  float b = uK * d.y, disc = b * b - (uK * uK - 1.0);
  // 地球のふちはピクセルの何割が地球かを求めて、なめらかにする
  float cov = -b > 0.0 ? sat(disc / max(fwidth(disc), 1e-9) + 0.5) : 0.0;
  float t = -b - sqrt(max(disc, 0.0));
  vec3 q = vec3(0.0, uK, 0.0) + d * t;
  vec3 e = uBasis * q;
  float lat = asin(clamp(e.z, -1.0, 1.0)), lon = atan(e.y, e.x);
  vec2 uv = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  // 経度0/360の継ぎ目で線が出ないよう、継ぎ目のない方の変化量を使う
  vec2 uv2 = vec2(fract(uv.x + 0.5), uv.y);
  vec2 ax = dFdx(uv), ay = dFdy(uv), bx = dFdx(uv2), by = dFdy(uv2);
  vec2 gx = abs(ax.x) < abs(bx.x) ? ax : bx, gy = abs(ay.x) < abs(by.x) ? ay : by;
  float tc = max(0.0, -b);
  vec3 cp = vec3(0.0, uK, 0.0) + d * tc;
  float cpl = length(cp);
  vec3 lp = cp / cpl;
  vec4 sky = skyGlow(d, lp, max(0.0, cpl - 1.0), false);
  // 昼の色
  vec3 c = textureGrad(uDay, uv, gx, gy).rgb;
  if (uReal > 0.5) c = pow(c, vec3(0.82)) * 1.06;
  float land = textureGrad(uMask, uv, gx, gy).r, water = 1.0 - land;
  // 衛星写真より細かい地表の濃淡
  vec2 dsc = vec2(35.0, 17.5);
  float dl = 0.84 + 0.32 * textureGrad(uDetail, uv * dsc, gx * dsc, gy * dsc).r;
  c *= mix(1.0, dl, land);
  float dt = dot(q, uSun);
  float light = sat(dt * 1.2 + 0.06);
  float amb = uMoon * (1.0 - light);
  c = c * light + c * amb * vec3(0.6, 0.72, 1.0) + vec3(0.0, 0.0, 6.0 / 255.0) * amb;
  float dusk = sat(1.0 - abs(dt) * 6.0) * 0.55;
  c.r += (60.0 * dusk * light + 20.0 * dusk) / 255.0; c.g += 18.0 * dusk / 255.0;
  // 雲（衛星画像の雲。ふちを細かくちぎれさせ、厚い雲には凹凸の陰）
  vec2 cuv = vec2(uv.x + uCloudShift, uv.y);
  vec2 s1 = vec2(24.0, 12.0), s2 = vec2(96.0, 48.0);
  // 雲の形を細かくゆがめ、写真の解像度より細かい渦やすじを作る
  vec2 s3 = vec2(48.0, 24.0);
  vec2 wv = vec2(textureGrad(uDetail, cuv * s3, gx * s3, gy * s3).r, textureGrad(uDetail, cuv * s3 + vec2(0.5, 0.25), gx * s3, gy * s3).r) - 0.5;
  float ca0 = textureGrad(uCloud, cuv + wv * vec2(3.0 / 2048.0, 3.0 / 1024.0), gx, gy).r;
  float dn = textureGrad(uDetail, cuv * s1, gx * s1, gy * s1).r * 0.65 + textureGrad(uDetail, cuv * s2 + vec2(0.37, 0.71), gx * s2, gy * s2).r * 0.35;
  float ca = ca0 > 0.01 ? sat((ca0 - 0.5 + (dn - 0.5) * 0.6) * 2.2 + 0.5) * uCloudGain : 0.0;
  float cl = (250.0 * (0.08 + 0.92 * light) * (0.8 + 0.3 * dn) + 60.0 * amb) / 255.0;
  c = mix(c, vec3(cl + 40.0 * dusk / 255.0, cl + 8.0 * dusk / 255.0, cl + 4.0 / 255.0), ca);
  // 夜景
  float lt = textureGrad(uNight, uv, gx, gy).r;
  if (uReal > 0.5) lt = pow(max(0.0, (lt - 0.11) / 0.89), 1.35);
  float dark = 1.0 - sat(dt * 4.0 + 0.3);
  c += lt * dark * (1.0 - ca * 0.65) * (300.0 / 255.0) * vec3(1.0, 0.76, 0.42);
  // 海のきらめき（太陽の反射）
  if (water > 0.1 && dt > 0.0) {
    float sp = max(0.0, dot(q, normalize(uSun - d)));
    c += (pow(sp, 90.0) * 230.0 + pow(sp, 12.0) * 28.0) / 255.0 * water * (1.0 - ca) * vec3(1.0, 0.95, 0.82);
  }
  // 遠くほど大気でかすむ
  float mu = max(0.0, -dot(d, q));
  float haze = pow(1.0 - sat(mu * 3.2), 3.0) * (0.4 + 0.6 * sat(dt * 2.0 + 0.5)) * uGlow;
  float thin = 0.08 * light;
  c = mix(c, vec3(120.0, 175.0, 255.0) / 255.0, vec3(haze * 0.8 + thin * 0.3, haze * 0.8 + thin * 0.5, haze * 0.85 + thin));
  // 大気光（夜側だけ）。地球に当たる視線は、光る層を手前で1回通る
  float aKm = (cpl - 1.0) * uAG.w;
  vec2 agv = airglow(aKm) * ${AG_POWER.toFixed(3)} * uGlow;
  float nightQ = pow(1.0 - sat(dt * 3.0 + 0.35), 2.0);
  c += (vec3(${AG_GREEN.map((v) => (v / 255).toFixed(3)).join(', ')}) * agv.x + vec3(${AG_RED.map((v) => (v / 255).toFixed(3)).join(', ')}) * agv.y) * nightQ * 0.4;
  c = clamp(c, 0.0, 1.0);
  // 宇宙側の大気光は、ふちの両側を通るので2倍
  float nightL = pow(1.0 - sat(dot(lp, uSun) * 3.0 + 0.35), 2.0);
  vec2 ags = agv * 2.0 * nightL * (1.0 - exp(-max(0.0, aKm) / 22.0));
  vec3 agCol = vec3(${AG_GREEN.map((v) => (v / 255).toFixed(3)).join(', ')}) * ags.x + vec3(${AG_RED.map((v) => (v / 255).toFixed(3)).join(', ')}) * ags.y;
  float agA = min(1.0, max(agCol.r, max(agCol.g, agCol.b)));
  // ふちは大気の色と混ぜる（色はあらかじめアルファを掛けた形で出力）
  vec4 edgeSky = skyGlow(d, lp, 0.0, true);
  vec4 skyOut = cov > 0.0 ? edgeSky : sky;
  float sa = skyOut.a * (1.0 - cov);
  vec3 rgb = c * cov + skyOut.rgb * sa + agCol * (1.0 - cov);
  outColor = vec4(min(rgb, vec3(1.0)), min(1.0, cov + sa + agA * (1.0 - cov)));
}`;

  function createGL(o) {
    const canvas = document.createElement('canvas');
    let gl;
    try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false }); } catch (e) { gl = null; }
    if (!gl) return null;
    function shader(type, src) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    }
    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { console.warn('EarthGL', e); return null; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['uView', 'uCanvas', 'uF', 'uK', 'uCp', 'uSp', 'uMoon', 'uGlow', 'uCloudShift', 'uReal', 'uCloudGain', 'uBasis', 'uSun', 'uDay', 'uNight', 'uCloud', 'uMask', 'uDetail', 'uAirglow', 'uAG', 'uAGk']
      .forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const maxAniso = aniso ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // unit: テクスチャ番号, src: 画像 または {w,h,data}, red: 1チャンネル
    function texture(unit, src, red, repeatT) {
      const tx = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tx);
      const ifmt = red ? gl.R8 : gl.RGBA8, fmt = red ? gl.RED : gl.RGBA;
      if (src.data) gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, src.w, src.h, 0, fmt, gl.UNSIGNED_BYTE, src.data);
      else gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, fmt, gl.UNSIGNED_BYTE, src);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeatT ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      if (maxAniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      return tx;
    }
    function fit(im) {
      if (im.width <= maxTex) return im;
      const c = document.createElement('canvas');
      c.width = maxTex; c.height = Math.round(im.height * maxTex / im.width);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      return c;
    }
    // まずは生成したテクスチャ、衛星画像が届いたら差し替える
    const pt = buildTextures();
    let real = false;
    const texs = {};
    texs.day = texture(0, { w: pt.w, h: pt.h, data: new Uint8Array(pt.day.buffer) }, false);
    texs.night = texture(1, { w: pt.w, h: pt.h, data: pt.lights }, true);
    texs.cloud = texture(2, { w: pt.cw, h: pt.ch, data: pt.clouds }, true);
    const L = window.EARTH_LAND, raw = atob(L.bits), mask = new Uint8Array(L.w * L.h);
    for (let i = 0; i < mask.length; i++) if (raw.charCodeAt(i >> 3) & (1 << (i & 7))) mask[i] = 255;
    texs.mask = texture(3, { w: L.w, h: L.h, data: mask }, true);
    const det = new Uint8Array(DN * DN);
    for (let i = 0; i < det.length; i++) det[i] = DETAIL[i] * 255;
    texs.detail = texture(4, { w: DN, h: DN, data: det }, true, true);
    // 大気光の表（緑=R, 赤=G。0〜4 を 0〜255 にして入れる）
    const agd = new Uint8Array(AG.N * 4);
    for (let i = 0; i < AG.N; i++) { agd[i * 4] = Math.min(255, AG.g[i] / 4 * 255); agd[i * 4 + 1] = Math.min(255, AG.rd[i] / 4 * 255); agd[i * 4 + 3] = 255; }
    texs.airglow = gl.createTexture();
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texs.airglow);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, AG.N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, agd);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (o.imageBase !== undefined) {
      Promise.all(['earth-day.jpg', 'earth-night.jpg', 'earth-clouds.jpg'].map((n) => loadImage(o.imageBase + n))).then(([dIm, nIm, cIm]) => {
        gl.deleteTexture(texs.day); gl.deleteTexture(texs.night); gl.deleteTexture(texs.cloud);
        texs.day = texture(0, fit(dIm), false);
        texs.night = texture(1, fit(nIm), true);
        texs.cloud = texture(2, fit(cIm), true);
        real = true;
      }).catch(() => { /* 生成テクスチャのまま */ });
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let res = o.res || 1;
    function setRes(r) {
      res = r;
      canvas.width = Math.round(o.viewW * res * dpr); canvas.height = Math.round(o.viewH * res * dpr);
    }
    setRes(res);
    function draw(ctx, { nadir, heading, sun, time, glow = 1, moon = 0.5 }) {
      const [nx, ny, nz] = nadir, [hx, hy, hz] = heading;
      const rx = hy * nz - hz * ny, ry = hz * nx - hx * nz, rz = hx * ny - hy * nx;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.uniform2f(U.uView, o.viewW, o.viewH); gl.uniform2f(U.uCanvas, canvas.width, canvas.height);
      gl.uniform1f(U.uF, o.f); gl.uniform1f(U.uK, o.k); const pitch = o.getPitch(); gl.uniform1f(U.uCp, Math.cos(pitch)); gl.uniform1f(U.uSp, Math.sin(pitch));
      gl.uniform1f(U.uMoon, 0.22 + 0.33 * moon); gl.uniform1f(U.uGlow, glow);
      gl.uniform1f(U.uCloudShift, (time * 0.00002) % 1); gl.uniform1f(U.uReal, real ? 1 : 0); gl.uniform1f(U.uCloudGain, real ? 0.92 : 0.88);
      // 局所座標（右, 天頂, 進行方向）→ 地球の座標。列が r, n, h
      gl.uniformMatrix3fv(U.uBasis, false, [rx, ry, rz, nx, ny, nz, hx, hy, hz]);
      gl.uniform3f(U.uSun, sun[0], sun[1], sun[2]);
      ['uDay', 'uNight', 'uCloud', 'uMask', 'uDetail', 'uAirglow'].forEach((n, i) => gl.uniform1i(U[n], i));
      gl.uniform4f(U.uAG, AG.A0, AG.STEP, AG.N, AG.R); gl.uniform2f(U.uAGk, AG.kg, AG.kr);
      const order = [texs.day, texs.night, texs.cloud, texs.mask, texs.detail, texs.airglow];
      order.forEach((tx, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tx); });
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      ctx.drawImage(canvas, 0, 0, o.viewW, o.viewH);
    }
    return { draw, setRes, get res() { return res; }, get real() { return real; } };
  }

  // ----- 衛星からのビュー -----
  // altitudeKm: 高度, horizonY: 画面中央での地平線の高さ, hfov: 横の視野角
  function create(opts) {
    const { viewW, viewH } = opts;
    const k = 1 + (opts.altitudeKm || 400) / EARTH_KM; // 地球半径を1としたときの衛星の位置
    const hfov = (opts.hfovDeg || 74) * Math.PI / 180;
    const f = (viewW / 2) / Math.tan(hfov / 2);
    const dip = Math.acos(1 / k); // 地平線の見下ろし角
    const basePitch = dip - Math.atan(((opts.horizonY || viewH * 0.55) - viewH / 2) / f); // カメラを下に向ける角度
    // 見上げる角度。GPUではカメラを本当に上へ向け、CPUでは絵を下へずらして近似する（作り直しは重いので）
    let pitch = basePitch, shiftY = 0, gpu = false;
    function setLook(a) {
      if (gpu) pitch = basePitch - a; else shiftY = f * Math.tan(a);
    }
    // 画面上の位置・地平線の高さ・地球に隠れているか の計算は、GPU・CPU どちらの描き方でも共通
    function makeHelpers() {
    // 画面の x 位置での地平線の高さ（太陽の位置決め用）
    function horizonAt(x) {
      const sx = (x - viewW / 2) / f;
      // 視線の下向き角が dip になる画面の y を求める（近似）
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      let lo = -viewH, hi = viewH * 3;
      for (let it = 0; it < 40; it++) {
        const mid = (lo + hi) / 2, sy = (viewH / 2 - mid) / f;
        let dy = sy * cp - sp; const dl = Math.hypot(sx, dy, sy * sp + cp); dy /= dl;
        const b = k * dy, disc = b * b - (k * k - 1);
        if (disc > 0 && -b - Math.sqrt(disc) > 0) hi = mid; else lo = mid;
      }
      return hi + shiftY;
    }
    // 局所座標の向き → 画面上の位置（画面の後ろ側なら null）
    function project([dx, dy, dz]) {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cy = dy * cp + dz * sp, cz = -dy * sp + dz * cp;
      if (cz <= 0.02) return null;
      return { x: viewW / 2 + f * dx / cz, y: viewH / 2 - f * cy / cz + shiftY };
    }
    // その向きが地球に隠れているか
    function occluded([dx, dy, dz]) {
      const b = k * dy, disc = b * b - (k * k - 1);
      return disc > 0 && -b - Math.sqrt(disc) > 0;
    }
    // 画面上の位置 → 局所座標の向き（project の逆）
    function unproject(x, y) {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const sx = (x - viewW / 2) / f, cy = (viewH / 2 - (y - shiftY)) / f;
      const v = [sx, cy * cp - sp, cy * sp + cp], l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    }
      return { horizonAt, project, occluded, unproject, setLook };
    }
    const shared = makeHelpers();
    if (!opts.noGL) {
      const g = createGL({ ...opts, viewW, viewH, k, f, getPitch: () => pitch });
      if (g) gpu = true;
      if (g) return { ...shared, draw: g.draw, setRes: g.setRes, get res() { return g.res; }, get realTextures() { return g.real; }, gpu: true };
    }
    let tex = buildTextures(); // まずは生成したテクスチャで描き、衛星画像が届いたら差し替える
    if (opts.imageBase !== undefined) {
      const maxW = (navigator.deviceMemory && navigator.deviceMemory <= 2) ? 2048 : 4096;
      loadReal(opts.imageBase, tex, maxW).then((t) => { tex = t; }).catch(() => { /* 生成テクスチャのまま */ });
    }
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
        hit: new Uint8Array(n), cov: new Float32Array(n), qx: new Float32Array(n), qy: new Float32Array(n), qz: new Float32Array(n),
        dx: new Float32Array(n), dy: new Float32Array(n), dz: new Float32Array(n),
        mu: new Float32Array(n), alt: new Float32Array(n), hz: new Float32Array(n),
        core: new Float32Array(n), halo: new Float32Array(n), agS: new Float32Array(n),
        lpx: new Float32Array(n), lpy: new Float32Array(n), lpz: new Float32Array(n), cl: new Float32Array(n),
      };
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      for (let py = 0; py < gh; py++) {
        const sy = (viewH / 2 - (py + 0.5) / res) / f;
        for (let px = 0; px < gw; px++) {
          const i = py * gw + px;
          const sx = ((px + 0.5) / res - viewW / 2) / f;
          // カメラ座標（右=x, 上=y, 前=z）→ 局所座標（右, 天頂, 進行方向）。下向きに pitch 回転
          const ray = (sxx, syy) => {
            let dx = sxx, dy = syy * cp - sp, dz = syy * sp + cp;
            const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
            const b = k * dy, disc = b * b - (k * k - 1);
            const t = disc > 0 ? -b - Math.sqrt(disc) : -1;
            return { dx, dy, dz, b, t };
          };
          const c = ray(sx, sy);
          P.dx[i] = c.dx; P.dy[i] = c.dy; P.dz[i] = c.dz;
          // ふちのピクセルは4か所で当たりを調べ、地球が占める割合（なめらかなふち）を出す
          const hs = 0.25 / res / f;
          let cnt = 0, hr = null;
          for (const [ox, oy] of [[-hs, -hs], [hs, -hs], [-hs, hs], [hs, hs]]) {
            const q = ray(sx + ox, sy + oy);
            if (q.t > 0) { cnt++; if (!hr || q.t < hr.t) hr = q; }
          }
          if (c.t > 0) hr = c;
          // 宇宙側：視線が地球に最も近づく高さ（大気の光の計算用）
          const tc = Math.max(0, -c.b);
          const cpx = c.dx * tc, cpy = k + c.dy * tc, cpz = c.dz * tc, cpl = Math.hypot(cpx, cpy, cpz);
          const alt = Math.max(0, cpl - 1);
          P.alt[i] = alt; P.cl[i] = cpl;
          // 大気の層の濃さ（高さだけで決まるので前もって計算）
          P.lpx[i] = cpx / cpl; P.lpy[i] = cpy / cpl; P.lpz[i] = cpz / cpl;
          P.core[i] = Math.exp(-alt / 0.0016); P.halo[i] = Math.exp(-alt / 0.0055);
          P.agS[i] = Math.exp(-Math.pow((alt - 0.0148) / 0.0011, 2));
          if (hr) {
            const t = hr.t;
            const qx = hr.dx * t, qy = k + hr.dy * t, qz = hr.dz * t;
            P.hit[i] = 1; P.cov[i] = c.t > 0 ? Math.max(cnt, 2) / 4 : Math.min(cnt, 2) / 4;
            if (cnt === 4) P.cov[i] = 1;
            P.qx[i] = qx; P.qy[i] = qy; P.qz[i] = qz;
            P.mu[i] = Math.max(0, -(hr.dx * qx + hr.dy * qy + hr.dz * qz)); // 視線と地面の角度（地平線付近で0）
            P.hz[i] = Math.pow(1 - clamp01(P.mu[i] * 3.2), 3);
          } else P.hit[i] = 0;
        }
      }
    }

    // nadir: 衛星の真下（単位ベクトル）, heading: 進行方向（単位ベクトル）
    // sun: 太陽の向き（局所座標 [右, 天頂, 進行方向]）
    function draw(ctx, { nadir, heading, sun, time, glow = 1, moon = 0.5 }) {
      const moonlight = 0.22 + 0.33 * moon; // 満月ほど明るい（夜も大陸の形がうっすらわかる）
      const [nx, ny, nz] = nadir, [hx, hy, hz] = heading;
      // 右方向 = 進行方向 × 天頂
      const rx = hy * nz - hz * ny, ry = hz * nx - hx * nz, rz = hx * ny - hy * nx;
      const [lx, ly, lz] = sun;

      const { w, h, day, lights, water, mw, mh, clouds, cw, ch, cloudGain } = tex;
      // 地球のふちの大気（高さ a は地球半径を1とした単位。0.001 ≒ 6km）
      // 昼：地表すぐ上は白っぽい水色、上へ行くほど濃い青になって宇宙の黒に溶ける。
      const sky = [0, 0, 0, 0];
      function skyGlow(i, edge) {
        const dx = P.dx[i], dy = P.dy[i], dz = P.dz[i];
        // ふちのその場所に日が当たっているか（視線が地球に一番近づく点の向き）
        const sunAt = P.lpx[i] * lx + P.lpy[i] * ly + P.lpz[i] * lz; // 1:真昼 0:日の出入り -:夜
        const day = clamp01(sunAt * 3 + 0.35);
        const toward = clamp01((dx * lx + dy * ly + dz * lz) * 0.5 + 0.5);
        const core = edge ? 1 : P.core[i], halo = edge ? 1 : P.halo[i]; // edge: 地球のふちのピクセル
        const dusk = clamp01(1 - Math.abs(sunAt) * 5) * (0.5 + 0.5 * toward);
        const wsum = core * 1.4 + halo + 1e-6, wc = core * 1.4 / wsum, wh = halo / wsum;
        // 色：地表近く（白っぽい水色）と上空（濃い青）を重みで混ぜる。日の出入りは地表近くが橙
        let rr = mix(wc * 215 + wh * 45, wc * 255 + wh * 80, dusk);
        let gg = mix(wc * 232 + wh * 110, wc * 160 + wh * 95, dusk);
        let bb = mix(wc * 255 + wh * 235, wc * 90 + wh * 210, dusk);
        let aa = (core * 0.9 + halo * 0.5) * Math.max(day, dusk * 0.9) * glow;
        // 大気光（夜側。ふちの両側を通るので2倍）。ふちのピクセルは地球側で足す
        if (!edge) {
          const night = (1 - day) * (1 - day), [ga, ra] = AG.at(P.alt[i] * EARTH_KM);
          const ex = agExt(P.alt[i] * EARTH_KM);
          const kG = ga * 2 * AG_POWER * glow * night * ex, kR = ra * 2 * AG_POWER * glow * night * ex;
          const ar = AG_GREEN[0] * kG + AG_RED[0] * kR, agg = AG_GREEN[1] * kG + AG_RED[1] * kR, ab = AG_GREEN[2] * kG + AG_RED[2] * kR;
          const agA = Math.min(1, Math.max(ar, agg, ab) / 255);
          const sa = clamp01(aa), A = Math.min(1, sa + agA);
          if (A > 0) { rr = (rr * sa + ar) / A; gg = (gg * sa + agg) / A; bb = (bb * sa + ab) / A; }
          aa = A;
        }
        sky[0] = Math.min(255, rr); sky[1] = Math.min(255, gg); sky[2] = Math.min(255, bb);
        sky[3] = clamp01(aa);
      }
      const data = img.data;
      const cloudShift = time * 0.00002; // 雲はゆっくり流れる
      for (let i = 0, n = gw * gh; i < n; i++) {
        const o = i * 4;
        if (!P.hit[i]) {
          if (P.alt[i] < 0.05) { skyGlow(i, false); data[o] = sky[0]; data[o + 1] = sky[1]; data[o + 2] = sky[2]; data[o + 3] = sky[3] * 255; }
          else data[o + 3] = 0;
          continue;
        }
        const qx = P.qx[i], qy = P.qy[i], qz = P.qz[i];
        // 地球の座標（ECEF）→ 緯度経度
        const ex = qx * rx + qy * nx + qz * hx;
        const ey = qx * ry + qy * ny + qz * hy;
        const ez = qx * rz + qy * nz + qz * hz;
        const lat = Math.asin(ez < -1 ? -1 : ez > 1 ? 1 : ez);
        const lon = Math.atan2(ey, ex);
        const fu = lon / TAU + 0.5, fv = 0.5 - lat / Math.PI; // 0〜1
        // 昼の色（衛星画像）を双線形補間で取る
        let x0, y0, ax, ay, i00, i10, i01, i11;
        {
          const u = fu * w - 0.5, v = Math.min(h - 1.001, Math.max(0, fv * h - 0.5));
          x0 = Math.floor(u); y0 = v | 0; ax = u - x0; ay = v - y0;
          const xa = ((x0 % w) + w) % w, xb = (xa + 1) % w;
          i00 = y0 * w + xa; i10 = y0 * w + xb; i01 = i00 + w; i11 = i10 + w;
        }
        const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
        let r = day[i00 * 4] * w00 + day[i10 * 4] * w10 + day[i01 * 4] * w01 + day[i11 * 4] * w11;
        let g = day[i00 * 4 + 1] * w00 + day[i10 * 4 + 1] * w10 + day[i01 * 4 + 1] * w01 + day[i11 * 4 + 1] * w11;
        let b = day[i00 * 4 + 2] * w00 + day[i10 * 4 + 2] * w10 + day[i01 * 4 + 2] * w01 + day[i11 * 4 + 2] * w11;
        // 夜の街明かり（同じ解像度）
        const lt = (lights[i00] * w00 + lights[i10] * w10 + lights[i01] * w01 + lights[i11] * w11) / 255;
        // 海（陸地マスクから）
        const wat = water[Math.min(mh - 1, (fv * mh) | 0) * mw + (((fu * mw) | 0) % mw)];
        // 衛星写真より細かい地表の濃淡（近くで見てもぼやけないように）
        if (wat < 0.5) { const dl = 0.84 + 0.32 * detail(fu * 9000, fv * 4500); r *= dl; g *= dl; b *= dl; }
        // 光（地面の法線＝交点の位置）
        const dot = qx * lx + qy * ly + qz * lz;
        const light = clamp01(dot * 1.2 + 0.06);
        const amb = moonlight * (1 - light); // 夜側は月明かりでうっすら見える
        r = r * light + r * amb * 0.6; g = g * light + g * amb * 0.72; b = b * light + b * amb * 1.0 + 6 * amb;
        // 夕焼け色（明暗の境目）
        const dusk = clamp01(1 - Math.abs(dot) * 6) * 0.55;
        r += 60 * dusk * light + 20 * dusk; g += 18 * dusk;
        // 雲（衛星画像の雲。少しずつ流れる）
        let cu = (fu + cloudShift) % 1; if (cu < 0) cu += 1;
        const cxf = cu * cw - 0.5, cyf = Math.min(ch - 1.001, Math.max(0, fv * ch - 0.5));
        const cx0 = Math.floor(cxf), cy0 = cyf | 0, cfx = cxf - cx0, cfy = cyf - cy0;
        const ca0 = ((cx0 % cw) + cw) % cw, ca1 = (ca0 + 1) % cw, crow = cy0 * cw, crow2 = crow + cw;
        const ca0r = ((clouds[crow + ca0] * (1 - cfx) + clouds[crow + ca1] * cfx) * (1 - cfy) + (clouds[crow2 + ca0] * (1 - cfx) + clouds[crow2 + ca1] * cfx) * cfy) / 255;
        // 雲のふちを細かくちぎれさせ、厚い雲には凹凸の陰をつける（写真の解像度を補う）
        let ca = 0, cshade = 1;
        if (ca0r > 0.01) {
          const cu2 = cu * 6000, cv2 = fv * 3000;
          const dn = detail(cu2, cv2) * 0.65 + detail(cu2 * 4.1 + 17, cv2 * 4.1 + 31) * 0.35;
          ca = clamp01((ca0r - 0.5 + (dn - 0.5) * 0.6) * 1.7 + 0.5) * cloudGain;
          cshade = 0.8 + 0.3 * dn;
        }
        const cl = 250 * (0.08 + 0.92 * light) * cshade + 60 * amb;
        r = mix(r, cl + 40 * dusk, ca); g = mix(g, cl + 8 * dusk, ca); b = mix(b, cl + 4, ca);
        // 夜景
        const dark = 1 - clamp01(dot * 4 + 0.3);
        if (dark > 0 && lt > 0.01) { const li = lt * dark * (1 - ca * 0.65) * 300; r += li; g += li * 0.76; b += li * 0.42; }
        // 海のきらめき（太陽の反射）
        if (wat > 0.1 && dot > 0) {
          const hx2 = lx - P.dx[i], hy2 = ly - P.dy[i], hz2 = lz - P.dz[i];
          const sp2 = (qx * hx2 + qy * hy2 + qz * hz2) / Math.hypot(hx2, hy2, hz2);
          if (sp2 > 0.85) { const s2 = (Math.pow(sp2, 90) * 230 + Math.pow(sp2, 12) * 28) * wat * (1 - ca); r += s2; g += s2 * 0.95; b += s2 * 0.82; }
        }
        // 遠くほど大気でかすむ（地平線付近が青白く光る）
        const haze = P.hz[i] * (0.4 + 0.6 * clamp01(dot * 2 + 0.5)) * glow;
        const thin = 0.08 * light; // 大気の青み（真下でもうっすら）
        r = mix(r, 120, haze * 0.8 + thin * 0.3); g = mix(g, 175, haze * 0.8 + thin * 0.5); b = mix(b, 255, haze * 0.85 + thin);
        // 大気光（夜側）：地球に当たる視線は光る層を手前で1回通る
        const nq = 1 - clamp01(dot * 3 + 0.35);
        if (nq > 0) {
          const [ga, ra] = AG.at((P.cl[i] - 1) * EARTH_KM), kk = AG_POWER * glow * nq * nq * 0.4;
          r += (AG_GREEN[0] * ga + AG_RED[0] * ra) * kk; g += (AG_GREEN[1] * ga + AG_RED[1] * ra) * kk; b += (AG_GREEN[2] * ga + AG_RED[2] * ra) * kk;
        }
        const cov = P.cov[i];
        if (cov < 1) {
          skyGlow(i, true);
          const sa = sky[3] * (1 - cov), A = cov + sa;
          r = (r * cov + sky[0] * sa) / A; g = (g * cov + sky[1] * sa) / A; b = (b * cov + sky[2] * sa) / A;
          data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = A * 255;
        } else { data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255; }
      }
      cctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(canvas, 0, shiftY, viewW, viewH);
      ctx.restore();
    }

    function setRes(r) { if (r !== res) { res = r; setup(); } }
    setup();
    return { ...shared, draw, setRes, get res() { return res; }, get realTextures() { return tex.real; }, gpu: false };
  }

  window.EarthView = { create };
})();
