'use strict';
// 言葉を表面に描いたガラス玉のスプライトを作る
(() => {
  const GLASS = ['#e0245e', '#2f6fed', '#12b76a', '#f59e0b', '#9b5de5', '#00b8c8', '#ff6fa8', '#7cc242', '#ff7a59', '#5b5bd6', '#14a3a3', '#d946ef'];
  const GOLD = '#f4c430';
  const SANS = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Noto Sans JP","Noto Sans","Noto Sans Thai","Noto Sans Arabic","Meiryo",Tahoma,sans-serif';

  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function tone([r, g, b], k, a) {
    const f = (c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
    return `rgba(${f(r)},${f(g)},${f(b)},${a})`;
  }

  // text: 言葉, opts: { gold, color, scale(解像度倍率), size(基準の大きさ) }
  function make(text, opts = {}) {
    const s = opts.scale || 2;
    const base = opts.gold ? hexRgb(GOLD) : hexRgb(opts.color || GLASS[Math.floor(Math.random() * GLASS.length)]);
    const meas = document.createElement('canvas').getContext('2d');
    // 玉の大きさはそろえ、文字は大きいまま球に巻きつける。
    // 長い言葉は裏側に回り込むが、玉が回ると見える部分が変わり、一部からでも類推できる。
    const R = (opts.gold ? 44 : 40) * (opts.size || 1);
    const rr0 = R - 2;
    let fs = 25 * (opts.size || 1);
    meas.font = `bold ${fs}px ${SANS}`;
    let tw = meas.measureText(text).width;
    const MAX_ARC = 5.2; // 一周の8割強まで
    if (tw / rr0 > MAX_ARC) { fs *= MAX_ARC * rr0 / tw; meas.font = `bold ${fs}px ${SANS}`; tw = meas.measureText(text).width; }
    const arc = tw / rr0;
    const fsz = fs;

    // 文字を平面に描く
    const tc = document.createElement('canvas');
    const tW = Math.ceil((tw + 12) * s), tH = Math.ceil(fsz * 1.6 * s);
    tc.width = tW; tc.height = tH;
    const t = tc.getContext('2d');
    t.scale(s, s);
    t.font = `bold ${fsz}px ${SANS}`;
    t.textAlign = 'center'; t.textBaseline = 'middle';
    t.lineJoin = 'round';
    t.lineWidth = 4; t.strokeStyle = 'rgba(0,0,0,.55)';
    t.strokeText(text, tW / s / 2, tH / s / 2);
    t.fillStyle = '#fff';
    t.fillText(text, tW / s / 2, tH / s / 2);

    const pad = R * 0.25;
    const D = Math.ceil((R + pad) * 2 * s);
    const c = document.createElement('canvas');
    c.width = D; c.height = D;
    const x = c.getContext('2d');
    x.translate(D / 2, D / 2);
    x.scale(s, s);

    // 外側の光
    const glow = x.createRadialGradient(0, 0, R * 0.9, 0, 0, R + pad);
    glow.addColorStop(0, tone(base, 0.4, opts.gold ? 0.28 : 0.06));
    glow.addColorStop(1, tone(base, 0.3, 0));
    x.fillStyle = glow;
    x.beginPath(); x.arc(0, 0, R + pad, 0, Math.PI * 2); x.fill();

    // ガラスの本体：透き通っていて、後ろの地球や星が見える。
    // 本物のガラスのように、真ん中は薄く、ふちほど色が濃く見える
    const body = x.createRadialGradient(0, 0, 0, 0, 0, R);
    body.addColorStop(0, tone(base, 0.35, opts.gold ? 0.2 : 0.12));
    body.addColorStop(0.55, tone(base, 0.15, opts.gold ? 0.26 : 0.18));
    body.addColorStop(0.8, tone(base, 0, 0.3));
    body.addColorStop(0.94, tone(base, -0.1, 0.5));
    body.addColorStop(0.985, tone(base, -0.3, 0.62));
    body.addColorStop(1, tone(base, -0.3, 0.2));
    x.fillStyle = body;
    x.beginPath(); x.arc(0, 0, R, 0, Math.PI * 2); x.fill();

    // 光の屈折（下側が明るく見える）
    const caustic = x.createRadialGradient(R * 0.2, R * 0.45, 0, R * 0.2, R * 0.45, R * 0.6);
    caustic.addColorStop(0, tone(base, 0.75, 0.45));
    caustic.addColorStop(1, tone(base, 0.75, 0));
    x.fillStyle = caustic;
    x.beginPath(); x.arc(0, 0, R, 0, Math.PI * 2); x.fill();

    // ここまでがガラス玉の土台。文字は描画のたびに球面へ貼る（玉が自転するため）
    const baseCanvas = c;
    // 表面の反射（文字の上に重ねる層）
    const overlay = document.createElement('canvas');
    overlay.width = D; overlay.height = D;
    const ox = overlay.getContext('2d');
    ox.translate(D / 2, D / 2);
    ox.scale(s, s);
    drawSurface(ox);
    function drawSurface(x) {
      // ふち
      x.lineWidth = 0.6;
      x.strokeStyle = tone(base, 0.85, 0.5);
      x.beginPath(); x.arc(0, 0, R - 0.4, 0, Math.PI * 2); x.stroke();
      // 光の当たる側（左上）と、反対側（右下）の縁だけ少し明るい
      const rim = x.createLinearGradient(-R, -R, R, R);
      rim.addColorStop(0, 'rgba(255,255,255,.55)'); rim.addColorStop(0.35, 'rgba(255,255,255,0)');
      rim.addColorStop(0.75, 'rgba(255,255,255,0)'); rim.addColorStop(1, 'rgba(255,255,255,.3)');
      x.strokeStyle = rim; x.lineWidth = 0.9;
      x.beginPath(); x.arc(0, 0, R - 1.2, 0, Math.PI * 2); x.stroke();
      // ハイライト
      x.save();
      x.translate(-R * 0.38, -R * 0.45);
      x.rotate(-0.6);
      const hl = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.42);
      hl.addColorStop(0, 'rgba(255,255,255,.95)');
      hl.addColorStop(0.5, 'rgba(255,255,255,.35)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = hl;
      x.scale(1, 0.55);
      x.beginPath(); x.arc(0, 0, R * 0.42, 0, Math.PI * 2); x.fill();
      x.restore();
      x.fillStyle = 'rgba(255,255,255,.8)';
      x.beginPath(); x.arc(R * 0.5, R * 0.48, R * 0.06, 0, Math.PI * 2); x.fill();
      // 金色の玉はキラキラ
      if (opts.gold) {
        x.fillStyle = '#fffbe0';
        for (let i = 0; i < 7; i++) {
          const a = i * 2.4, d = R * (0.3 + (i % 3) * 0.2);
          const sx = Math.cos(a) * d, sy = Math.sin(a) * d, sz = 1.5 + (i % 2) * 1.5;
          x.beginPath(); x.moveTo(sx, sy - sz * 2); x.lineTo(sx + sz * 0.5, sy); x.lineTo(sx, sy + sz * 2); x.lineTo(sx - sz * 0.5, sy); x.closePath(); x.fill();
          x.beginPath(); x.moveTo(sx - sz * 2, sy); x.lineTo(sx, sy + sz * 0.5); x.lineTo(sx + sz * 2, sy); x.lineTo(sx, sy - sz * 0.5); x.closePath(); x.fill();
        }
      }
    }
    return { base: baseCanvas, overlay, text: tc, tW, tH, s, rr: R - 2, arc, R, D: D / s, color: `rgb(${base.join(',')})`, light: tone(base, 0.5, 1) };
  }

  // 自転している玉を描く。rot: 自転の角度（ラジアン）
  // 文字の画像を細い縦の帯に分け、球面上の経度に合わせて位置・幅・明るさを変えて描く。
  function draw(ctx, o, rot) {
    const D = o.D;
    ctx.drawImage(o.base, -D / 2, -D / 2, D, D);
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, o.R - 1, 0, Math.PI * 2); ctx.clip();
    const s = o.s, rr = o.rr, tWl = o.tW / s, tHl = o.tH / s;
    const step = 1; // 論理ピクセル単位の帯
    const TAU = Math.PI * 2;
    // 裏側（透けて左右反転に見える）→ 表側 の順に描く
    for (const back of [true, false]) {
      for (let u = 0; u < tWl; u += step) {
        let th = (u + step / 2 - tWl / 2) / rr + rot;
        th = ((th + Math.PI) % TAU + TAU) % TAU - Math.PI; // -π〜π
        const ct = Math.cos(th);
        if (back ? ct > -0.03 : ct <= 0.03) continue;
        const x0 = rr * Math.sin((u - tWl / 2) / rr + rot);
        const x1 = rr * Math.sin((u + step - tWl / 2) / rr + rot);
        const w = Math.abs(x1 - x0) + 0.35;
        const ac = Math.abs(ct);
        const hv = 0.8 + 0.2 * ac;
        // 裏側の文字はガラス越しなので薄く、少し小さく見える
        const hh = back ? hv * 0.9 : hv;
        ctx.globalAlpha = back ? 0.12 + 0.28 * Math.sqrt(ac) : 0.2 + 0.8 * Math.sqrt(ac);
        const xs = back ? 0.9 : 1;
        ctx.drawImage(o.text, u * s, 0, step * s, o.tH, Math.min(x0, x1) * xs - 0.15, -tHl * hh / 2, w * xs, tHl * hh);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.drawImage(o.overlay, -D / 2, -D / 2, D, D);
  }

  window.GlassOrb = { make, draw, GLASS };
})();
