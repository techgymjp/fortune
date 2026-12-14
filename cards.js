'use strict';
// 30枚のラッキーカード（1日1枚）。宗教色のないモチーフで構成。
(() => {
  const CARDS = [
    { e: '🌅', k: '日進月歩' }, { e: '🌈', k: '雲外蒼天' }, { e: '🍀', k: '笑門来福' }, { e: '⭐', k: '初志貫徹' },
    { e: '🌊', k: '順風満帆' }, { e: '🏔️', k: '不撓不屈' }, { e: '🌸', k: '百花繚乱' }, { e: '🌱', k: '心機一転' },
    { e: '🦋', k: '天真爛漫' }, { e: '🐳', k: '大器晩成' }, { e: '🦉', k: '有言実行' }, { e: '🐈', k: '和気藹々' },
    { e: '🐠', k: '勇往邁進' }, { e: '🐦', k: '意気揚々' }, { e: '🔑', k: '万事如意' }, { e: '🧭', k: '前途洋々' },
    { e: '🪁', k: '青雲之志' }, { e: '🎈', k: '明朗快活' }, { e: '🌳', k: '晴耕雨読' }, { e: '🪶', k: '光風霽月' },
    { e: '💎', k: '切磋琢磨' }, { e: '⛵', k: '七転八起' }, { e: '🌻', k: '笑顔満開' }, { e: '🌙', k: '花鳥風月' },
    { e: '🌠', k: '一期一会' }, { e: '🍎', k: '健康第一' }, { e: '🎵', k: '歓天喜地' }, { e: '💡', k: '創意工夫' },
    { e: '🚀', k: '勇気凛々' }, { e: '👑', k: '有終之美' },
  ];
  const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const SANS = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Noto Sans JP","Noto Sans","Noto Sans Thai","Noto Sans Arabic","Meiryo",Tahoma,sans-serif';
  const SERIF = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif';

  function wrapLines(ctx, text, maxW) {
    // スペース区切りの言語は単語単位、それ以外は文字単位で折り返す
    const tokens = /\s/.test(text) ? text.split(/(\s+)/) : Array.from(text);
    const lines = [];
    let line = '';
    tokens.forEach((tk) => {
      const test = line + tk;
      if (ctx.measureText(test).width > maxW && line.trim()) { lines.push(line.trim()); line = tk.trimStart(); }
      else line = test;
    });
    if (line.trim()) lines.push(line.trim());
    return lines;
  }

  // カード画像を描いて dataURL を返す
  function render(n, opts) {
    const c = CARDS[n - 1];
    const Wc = 600, Hc = 900;
    const cv = document.createElement('canvas');
    cv.width = Wc; cv.height = Hc;
    const x = cv.getContext('2d');
    x.direction = opts.dir === 'rtl' ? 'rtl' : 'ltr';
    const hue = (n * 37) % 360;

    // 背景
    const bg = x.createLinearGradient(0, 0, 0, Hc);
    bg.addColorStop(0, `hsl(${hue},70%,88%)`);
    bg.addColorStop(1, `hsl(${(hue + 40) % 360},75%,70%)`);
    x.fillStyle = bg;
    x.fillRect(0, 0, Wc, Hc);

    // 放射状の光
    x.save();
    x.translate(Wc / 2, 330);
    for (let i = 0; i < 24; i++) {
      x.rotate(Math.PI / 12);
      x.fillStyle = i % 2 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.06)';
      x.beginPath(); x.moveTo(0, 0); x.lineTo(-40, -700); x.lineTo(40, -700); x.closePath(); x.fill();
    }
    x.restore();

    // 水玉
    for (let i = 0; i < 26; i++) {
      const px = (i * 137.5 + n * 53) % Wc, py = (i * 89.3 + n * 71) % Hc;
      x.fillStyle = 'rgba(255,255,255,.18)';
      x.beginPath(); x.arc(px, py, 6 + (i % 4) * 4, 0, Math.PI * 2); x.fill();
    }

    // 枠
    x.strokeStyle = '#fff'; x.lineWidth = 14;
    x.strokeRect(22, 22, Wc - 44, Hc - 44);
    x.strokeStyle = `hsl(${hue},60%,45%)`; x.lineWidth = 3;
    x.strokeRect(40, 40, Wc - 80, Hc - 80);
    // 四隅の星
    x.fillStyle = '#ffd54f';
    [[40, 40], [Wc - 40, 40], [40, Hc - 40], [Wc - 40, Hc - 40]].forEach(([sx, sy]) => star(x, sx, sy, 16, 7));

    // ヘッダー
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = `hsl(${hue},55%,30%)`;
    x.font = `bold 26px ${SANS}`;
    x.fillText(`LUCKY CARD  ${String(n).padStart(2, '0')} / 30`, Wc / 2, 86);

    // 中央のメダル
    const cy = 330;
    const md = x.createRadialGradient(Wc / 2, cy - 30, 20, Wc / 2, cy, 170);
    md.addColorStop(0, '#fffdf2'); md.addColorStop(1, '#ffe08a');
    x.fillStyle = md;
    x.beginPath(); x.arc(Wc / 2, cy, 160, 0, Math.PI * 2); x.fill();
    x.lineWidth = 8; x.strokeStyle = '#f4b400'; x.stroke();
    x.lineWidth = 2; x.strokeStyle = '#fff';
    x.beginPath(); x.arc(Wc / 2, cy, 146, 0, Math.PI * 2); x.stroke();
    x.font = `150px ${EMOJI}`;
    x.fillText(c.e, Wc / 2, cy + 8);

    // 四字熟語（デザイン要素）
    x.font = `bold 76px ${SERIF}`;
    x.lineWidth = 10; x.strokeStyle = '#fff';
    x.strokeText(c.k, Wc / 2, 570);
    x.fillStyle = `hsl(${hue},65%,28%)`;
    x.fillText(c.k, Wc / 2, 570);

    // 各言語のタイトル
    x.font = `bold 38px ${SANS}`;
    x.fillStyle = '#3a2a10';
    const lines = wrapLines(x, opts.title, Wc - 120).slice(0, 2);
    lines.forEach((ln, i) => x.fillText(ln, Wc / 2, 650 + i * 46 - (lines.length - 1) * 23));

    // 願いの一言
    x.font = `22px ${SANS}`;
    x.fillStyle = 'rgba(40,30,10,.75)';
    const bl = wrapLines(x, opts.blessing, Wc - 140).slice(0, 2);
    bl.forEach((ln, i) => x.fillText(ln, Wc / 2, 740 + i * 28));

    // フッター
    x.font = `bold 20px ${SANS}`;
    x.fillStyle = `hsl(${hue},55%,30%)`;
    x.fillText(opts.date ? `${opts.appTitle}  ·  ${opts.date}` : opts.appTitle, Wc / 2, 822);
    return cv.toDataURL('image/png');
  }

  function star(x, cx, cy, R, r) {
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r : R, a = -Math.PI / 2 + (i * Math.PI) / 5;
      x.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    x.closePath(); x.fill();
  }

  window.LUCKY_CARDS = { list: CARDS, render, total: CARDS.length };
})();
