'use strict';
(() => {
  // ===== 設定 =====
  const W = 480, H = 720;
  const GAME_TIME = 180; // 3分間のエクササイズ
  const MAX_LIVES = 5;
  const HUD_H = 100;
  const SK = 'unki-wo-ageru-';
  const RANK_NAMES = ['大凶', '凶', '末吉', '小吉', '吉', '中吉', '大吉', '超大吉'];
  const RANK_MIN = [0, 150, 400, 800, 1300, 2000, 3000, 4200];
  const START_RANK = 2; // 末吉からスタート
  const MISS_PENALTY = 80; // ポジティブな言葉を見逃すと運気が下がる
  // 徳を積むほど「ことばレベル」が上がり、難しい言葉が混ざる
  const LEVEL_MIN = [0, 30, 80, 150, 250, 400];
  const LEVEL_MIX = [ // [hard, expert] の割合
    [0, 0], [0.25, 0], [0.45, 0], [0.5, 0.15], [0.45, 0.35], [0.4, 0.55],
  ];
  const levelOf = (virtue) => { let l = 1; LEVEL_MIN.forEach((m, i) => { if (virtue >= m) l = i + 1; }); return l; };
  const SKY = [
    ['#0b0a1a', '#1c1838'], ['#111030', '#2a2350'], ['#1a1a4a', '#3b2f66'], ['#22306a', '#5b3f7a'],
    ['#2f4a8f', '#a0587a'], ['#3f6fb5', '#e08a6a'], ['#5a9ad6', '#f3b46a'], ['#f0b84a', '#fff1b0'],
  ];
  const SANS = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Noto Sans JP","Noto Sans","Noto Sans Thai","Noto Sans Arabic","Meiryo",Tahoma,sans-serif';
  const SERIF = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif';
  const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const FONT = (size) => `bold ${size}px ${SANS}`;
  const t = (k, v) => I18N.t(k, v);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // ===== DOM =====
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const titleEl = $('title'), resultEl = $('result');
  let scale = 1;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = `${W * scale}px`;
    canvas.style.height = `${H * scale}px`;
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ===== 保存データ =====
  const store = {
    get best() { return Number(localStorage.getItem(SK + 'best')) || 0; },
    set best(v) { localStorage.setItem(SK + 'best', String(v)); },
    get virtue() { return Number(localStorage.getItem(SK + 'virtue')) || 0; },
    set virtue(v) { localStorage.setItem(SK + 'virtue', String(v)); },
    get cards() {
      try { return JSON.parse(localStorage.getItem(SK + 'cards')) || { count: 0, last: '' }; } catch (e) { return { count: 0, last: '' }; }
    },
    set cards(v) { localStorage.setItem(SK + 'cards', JSON.stringify(v)); },
  };
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ===== サウンド（WebAudioで生成） =====
  const Sound = (() => {
    let ac = null, master = null, bgmGain = null, sfxGain = null, noiseBuf = null;
    let muted = localStorage.getItem(SK + 'muted') === '1';
    function init() {
      if (ac) { if (ac.state === 'suspended') ac.resume(); return true; }
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ac.destination);
        bgmGain = ac.createGain(); bgmGain.gain.value = 0.32; bgmGain.connect(master);
        sfxGain = ac.createGain(); sfxGain.gain.value = 0.8; sfxGain.connect(master);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        return true;
      } catch (e) { return false; }
    }
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    function note(midi, time, dur, { type = 'sine', vol = 0.2, dest, attack = 0.005, partials = null } = {}) {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(vol, time + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      g.connect(dest || sfxGain);
      (partials || [[1, 1]]).forEach(([mul, amp]) => {
        const o = ac.createOscillator();
        o.type = type; o.frequency.value = hz(midi) * mul;
        let out = o;
        if (amp !== 1) { const pg = ac.createGain(); pg.gain.value = amp; o.connect(pg); out = pg; }
        out.connect(g);
        o.start(time); o.stop(time + dur + 0.05);
      });
    }
    // 鈴のような明るいベル音
    const BELL = [[1, 1], [2, 0.5], [3, 0.25], [4.2, 0.12]];
    function bell(midi, time, dur = 0.6, vol = 0.16) { note(midi, time, dur, { partials: BELL, vol }); }
    function hat(time, vol = 0.05) {
      const s = ac.createBufferSource(); s.buffer = noiseBuf;
      const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
      const g = ac.createGain(); g.gain.setValueAtTime(vol, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
      s.connect(f).connect(g).connect(bgmGain); s.start(time); s.stop(time + 0.06);
    }

    // ----- BGM：明るいペンタトニックのループ（I-V-vi-IV） -----
    const PENTA = [0, 2, 4, 7, 9];
    const CHORDS = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]; // C G Am F
    const BASS = [36, 43, 45, 41];
    let bgm = null;
    function makeMelody() {
      // 4小節×8分音符のモチーフを作り、繰り返して覚えやすくする
      const steps = [];
      let deg = 7;
      for (let i = 0; i < 32; i++) {
        if (i % 8 === 7 || Math.random() < 0.18) { steps.push(null); continue; }
        deg = Math.max(3, Math.min(12, deg + pick([-2, -1, -1, 0, 1, 1, 2])));
        const oct = Math.floor(deg / 5), p = PENTA[deg % 5];
        steps.push(60 + oct * 12 + p);
      }
      return steps;
    }
    function startBgm() {
      if (!init() || bgm) return;
      bgm = { next: ac.currentTime + 0.1, step: 0, melody: makeMelody(), tempo: 1, timer: null };
      bgm.timer = setInterval(scheduleBgm, 50);
    }
    function scheduleBgm() {
      if (!bgm) return;
      const eighth = 60 / (118 * bgm.tempo) / 2;
      while (bgm.next < ac.currentTime + 0.25) {
        const s = bgm.step, bar = Math.floor(s / 8) % 4, inBar = s % 8, tm = bgm.next;
        if (inBar === 0) CHORDS[bar].forEach((m) => note(m, tm, eighth * 7.5, { type: 'triangle', vol: 0.05, dest: bgmGain, attack: 0.05 }));
        if (inBar % 2 === 0) note(BASS[bar] + (inBar === 4 ? 12 : 0), tm, eighth * 1.8, { type: 'triangle', vol: 0.2, dest: bgmGain });
        if (inBar % 2 === 1) hat(tm);
        const m = bgm.melody[s % 32];
        if (m) note(m + 12, tm, eighth * 1.6, { type: 'square', vol: 0.035, dest: bgmGain });
        if (inBar === 0 && bar === 0 && Math.random() < 0.5) bell(84 + pick(PENTA), tm + eighth * 4, 0.8, 0.04);
        bgm.step++;
        if (bgm.step % 64 === 0) bgm.melody = makeMelody();
        bgm.next += eighth;
      }
    }
    function stopBgm() {
      if (!bgm) return;
      clearInterval(bgm.timer);
      bgm = null;
    }
    function setTempo(x) { if (bgm) bgm.tempo = x; }

    // ----- 効果音 -----
    const LUCKY_SCALE = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];
    const sfx = {
      // ポジティブな言葉：コンボで音程が上がる「キラリン♪」
      good(combo) {
        if (!init()) return;
        const now = ac.currentTime, base = LUCKY_SCALE[combo % LUCKY_SCALE.length];
        bell(base, now, 0.5, 0.14);
        bell(base + 7, now + 0.06, 0.5, 0.11);
        bell(base + 12, now + 0.12, 0.7, 0.09);
        for (let i = 0; i < 3; i++) note(96 + pick(PENTA), now + 0.15 + i * 0.04, 0.15, { vol: 0.03 }); // キラキラ
      },
      // 金色の言葉：ファンファーレ＋鈴のシャワー
      gold() {
        if (!init()) return;
        const now = ac.currentTime;
        [72, 76, 79, 84].forEach((m, i) => note(m, now + i * 0.07, 0.35, { type: 'square', vol: 0.05 }));
        [72, 76, 79, 84].forEach((m) => note(m, now + 0.3, 0.9, { type: 'triangle', vol: 0.06, attack: 0.02 }));
        for (let i = 0; i < 10; i++) bell(88 + PENTA[i % 5] + (i > 4 ? 12 : 0), now + 0.3 + i * 0.05, 0.6, 0.05);
      },
      milestone() {
        if (!init()) return;
        const now = ac.currentTime;
        [79, 84, 88, 91].forEach((m, i) => bell(m, now + i * 0.06, 0.6, 0.08));
      },
      rankUp() {
        if (!init()) return;
        const now = ac.currentTime;
        [72, 76, 79, 84, 88].forEach((m, i) => note(m, now + i * 0.08, 0.3, { type: 'triangle', vol: 0.12 }));
        bell(96, now + 0.45, 1.2, 0.08);
      },
      miss() { if (init()) note(57, ac.currentTime, 0.2, { type: 'triangle', vol: 0.12 }); },
      bad() {
        if (!init()) return;
        const now = ac.currentTime;
        note(52, now, 0.5, { type: 'sawtooth', vol: 0.08 });
        note(46, now + 0.15, 0.7, { type: 'sawtooth', vol: 0.08 });
      },
      complete() {
        if (!init()) return;
        const now = ac.currentTime;
        const seq = [72, 76, 79, 84, 79, 84, 88];
        seq.forEach((m, i) => note(m, now + i * 0.12, 0.3, { type: 'square', vol: 0.05 }));
        [72, 76, 79, 84, 88].forEach((m) => note(m, now + 0.85, 1.6, { type: 'triangle', vol: 0.05, attack: 0.03 }));
        for (let i = 0; i < 14; i++) bell(84 + PENTA[i % 5] + 12 * (i % 2), now + 0.85 + i * 0.07, 0.7, 0.04);
      },
      reveal() {
        if (!init()) return;
        const now = ac.currentTime;
        for (let i = 0; i < 6; i++) bell(84 + PENTA[i % 5], now + i * 0.1, 0.5, 0.05);
      },
    };
    function setMuted(m) {
      muted = m;
      localStorage.setItem(SK + 'muted', m ? '1' : '0');
      if (master) master.gain.value = m ? 0 : 0.9;
    }
    return { init, startBgm, stopBgm, setTempo, sfx, setMuted, get muted() { return muted; } };
  })();
  const sfx = Sound.sfx;
  $('muteBtn').textContent = Sound.muted ? '🔇' : '🔊';
  $('muteBtn').addEventListener('click', () => {
    Sound.setMuted(!Sound.muted);
    $('muteBtn').textContent = Sound.muted ? '🔇' : '🔊';
  });

  // ===== 状態 =====
  let state = 'title'; // title | play | over | complete | result
  let g = null;
  const stars = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * H * 0.8, r: Math.random() * 1.5 + 0.3, p: Math.random() * 6 }));

  function newGame() {
    return {
      t: 0, score: RANK_MIN[START_RANK], lives: MAX_LIVES, combo: 0, maxCombo: 0, tapped: 0, goldTapped: [], allTapped: [],
      cards: [], fx: [], texts: [], rings: [], spawnTimer: 0.4, rank: START_RANK, banner: null, shake: 0, flash: 0,
      overReason: '', endTimer: 0, completed: false, paused: false, level: levelOf(store.virtue),
    };
  }
  function rankIndex(score) {
    let r = 0;
    RANK_MIN.forEach((m, i) => { if (score >= m) r = i; });
    return r;
  }

  // ===== 言葉の生成 =====
  function spawnWord() {
    const tt = g.t, words = I18N.pack.words;
    const badRatio = Math.min(0.45, 0.27 + tt * 0.001 + (g.level - 1) * 0.015);
    const r = Math.random();
    // レベルに応じて、やさしい／難しい／上級の言葉から選ぶ
    const [pHard, pExpert] = LEVEL_MIX[g.level - 1];
    const q = Math.random();
    const tier = q < pExpert && words.expert ? words.expert : q < pExpert + pHard && words.hard ? words.hard : words;
    let type, text;
    if (r < 0.06) { type = 'gold'; text = pick(words.gold); }
    else if (r < 0.06 + badRatio) { type = 'bad'; text = pick(tier.bad); }
    else { type = 'good'; text = pick(tier.good); }

    let size = 22;
    ctx.font = FONT(size);
    let w = ctx.measureText(text).width;
    while (w > W - 70 && size > 14) { size -= 1; ctx.font = FONT(size); w = ctx.measureText(text).width; }
    w += 30;
    const h = 46;
    let x = 0;
    for (let i = 0; i < 12; i++) {
      x = w / 2 + 8 + Math.random() * (W - w - 16);
      if (g.cards.every((c) => c.y > HUD_H + 120 || Math.abs(c.x - x) > (c.w + w) / 2 + 6)) break;
    }
    // 3分間で徐々に速く
    const speed = Math.min(230, 75 + tt * 0.95) * (1 + (g.level - 1) * 0.04) * (0.85 + Math.random() * 0.3);
    g.cards.push({
      type, text, size, w, h, x, baseX: x, y: HUD_H - h, vy: speed,
      sway: Math.random() < 0.25 + Math.min(0.4, tt / 300) ? 10 + Math.random() * 20 : 0,
      phase: Math.random() * Math.PI * 2, rot: (Math.random() - 0.5) * 0.12,
    });
  }

  // ===== 入力 =====
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (state !== 'play' || g.paused) return;
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) / scale, py = (e.clientY - rect.top) / scale;
    for (let i = g.cards.length - 1; i >= 0; i--) {
      const c = g.cards[i];
      if (Math.abs(px - c.x) <= c.w / 2 + 4 && Math.abs(py - c.y) <= c.h / 2 + 4) { hitWord(c, i); return; }
    }
  });

  const LUCKY_COLORS = ['#ffd54f', '#ff8a65', '#f48fb1', '#81d4fa', '#a5d6a7', '#ce93d8', '#fff'];
  function hitWord(c, i) {
    if (c.type === 'bad') {
      c.hit = true;
      endGame('over', t('touchedBad', { w: c.text }));
      return;
    }
    g.cards.splice(i, 1);
    g.combo++;
    g.maxCombo = Math.max(g.maxCombo, g.combo);
    g.tapped++;
    g.allTapped.push(c.text);
    const mult = comboMult();
    const gold = c.type === 'gold';
    const pts = Math.round((gold ? 50 : 10) * mult);
    g.score += pts;

    // ラッキーな演出：光の輪・星・クローバー・キラキラ
    g.rings.push({ x: c.x, y: c.y, r: 10, max: gold ? 160 : 70, life: gold ? 0.7 : 0.45, maxLife: gold ? 0.7 : 0.45, color: gold ? '#ffe27a' : '#fff6c8' });
    g.fx.push({ kind: 'ghost', card: c, life: 0.35, max: 0.35 });
    const n = gold ? 34 : 14;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = 90 + Math.random() * (gold ? 320 : 220);
      const kind = Math.random() < (gold ? 0.25 : 0.12) ? 'emoji' : 'star';
      g.fx.push({
        kind, x: c.x, y: c.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, life: 0.9, max: 0.9,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, size: 5 + Math.random() * 6,
        color: gold ? pick(['#ffe27a', '#fff', '#ffd54f', '#ffb300']) : pick(LUCKY_COLORS),
        emoji: pick(gold ? ['🍀', '⭐', '✨', '🌈'] : ['🍀', '✨', '⭐']),
      });
    }
    g.texts.push({ x: c.x, y: c.y - 8, text: `+${pts}`, color: gold ? '#ffe27a' : '#fff', life: 1, max: 1, size: gold ? 34 : 26, pop: true });
    if (gold) {
      g.flash = 0.35;
      g.texts.push({ x: W / 2, y: H / 2 - 80, text: `✨ ${c.text} ✨`, color: '#fff3b0', life: 1.4, max: 1.4, size: 32, pop: true });
      sfx.gold();
    } else sfx.good(g.combo);

    if (g.combo % 10 === 0) {
      g.banner = { text: `${t('combo', { n: g.combo })}  ×${comboMult()}`, life: 1.1, max: 1.1, rainbow: true };
      sfx.milestone();
    }
    const r = rankIndex(g.score);
    if (r > g.rank) {
      g.rank = r;
      g.banner = { text: `${t('rankUp')}  ${rankLabel(r)}`, life: 1.6, max: 1.6 };
      g.flash = Math.max(g.flash, 0.25);
      sfx.rankUp();
    }
  }
  // 運勢名：日本語は大吉などの漢字、他の言語はその言語圏での言い方
  const rankLabel = (i) => I18N.pack.ranks[i].sub || RANK_NAMES[i];
  // 幅に収まるようにフォントサイズを調整
  function fitFont(text, maxW, size, min, family) {
    let sz = size;
    ctx.font = `bold ${sz}px ${family}`;
    while (ctx.measureText(text).width > maxW && sz > min) { sz -= 1; ctx.font = `bold ${sz}px ${family}`; }
    return sz;
  }
  const comboMult = () => 1 + Math.min(4, Math.floor(g.combo / 10)) * 0.5;

  function endGame(kind, reason) {
    state = kind; // over | complete
    g.overReason = reason;
    g.completed = kind === 'complete';
    g.endTimer = kind === 'complete' ? 2.6 : 1.8;
    Sound.stopBgm();
    if (kind === 'over') {
      g.shake = 0.5;
      sfx.bad();
      if (navigator.vibrate) navigator.vibrate(200);
    } else {
      sfx.complete();
      for (let k = 0; k < 120; k++) {
        g.fx.push({ kind: 'confetti', x: Math.random() * W, y: -20 - Math.random() * 300, vx: (Math.random() - 0.5) * 60, vy: 120 + Math.random() * 160,
          life: 3, max: 3, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, size: 6 + Math.random() * 6, color: pick(LUCKY_COLORS) });
      }
    }
  }

  // ===== 更新 =====
  function update(dt) {
    if (!g) return;
    g.fx = g.fx.filter((f) => {
      f.life -= dt;
      f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt;
      if (f.kind === 'star' || f.kind === 'emoji') { f.vy += 380 * dt; f.vx *= 0.98; }
      if (f.rot !== undefined) f.rot += f.vr * dt;
      return f.life > 0;
    });
    g.rings = g.rings.filter((r) => { r.life -= dt; r.r = r.max * (1 - r.life / r.maxLife) + 10; return r.life > 0; });
    g.texts = g.texts.filter((x) => { x.life -= dt; x.y -= 45 * dt; return x.life > 0; });
    if (g.banner) { g.banner.life -= dt; if (g.banner.life <= 0) g.banner = null; }
    if (g.shake > 0) g.shake -= dt;
    if (g.flash > 0) g.flash -= dt;

    if (state === 'over' || state === 'complete') {
      g.endTimer -= dt;
      if (g.endTimer <= 0) showResult();
      return;
    }
    if (state !== 'play' || g.paused) return;

    g.t += dt;
    if (g.t >= GAME_TIME) {
      g.t = GAME_TIME;
      g.cards = [];
      endGame('complete', t('completeSub'));
      return;
    }
    Sound.setTempo(GAME_TIME - g.t < 30 ? 1.12 : 1);
    g.spawnTimer -= dt;
    if (g.spawnTimer <= 0) {
      spawnWord();
      g.spawnTimer = Math.max(0.5, 1.25 - g.t * 0.0045) * (0.75 + Math.random() * 0.5);
    }
    for (let i = g.cards.length - 1; i >= 0; i--) {
      const c = g.cards[i];
      c.y += c.vy * dt;
      if (c.sway) c.x = Math.max(c.w / 2 + 4, Math.min(W - c.w / 2 - 4, c.baseX + Math.sin(g.t * 2 + c.phase) * c.sway));
      if (c.y - c.h / 2 > H) {
        g.cards.splice(i, 1);
        if (c.type !== 'bad') {
          g.lives--;
          g.combo = 0;
          sfx.miss();
          g.score = Math.max(0, g.score - MISS_PENALTY);
          g.texts.push({ x: Math.min(W - 90, Math.max(90, c.x)), y: H - 40, text: `${t('missed')}: ${c.text}  -${MISS_PENALTY}`, color: '#b9bcff', life: 1.2, max: 1.2, size: 16 });
          const nr = rankIndex(g.score);
          if (nr < g.rank) {
            g.rank = nr;
            g.banner = { text: `${t('rankDown')}  ${rankLabel(nr)}`, life: 1.4, max: 1.4, down: true };
          }
          if (g.lives <= 0) { endGame('over', t('missedTooMany')); return; }
        }
      }
    }
  }

  // ===== 描画 =====
  function lerpColor(a, b, k) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = (s) => Math.round(((pa >> s) & 255) + ((((pb >> s) & 255) - ((pa >> s) & 255)) * k));
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  }
  let skyT = 0;
  function drawBackground(time) {
    const score = g ? g.score : 0;
    const r = rankIndex(score);
    const target = r < RANK_MIN.length - 1 ? r + (score - RANK_MIN[r]) / (RANK_MIN[r + 1] - RANK_MIN[r]) : RANK_MIN.length - 1;
    skyT += (target - skyT) * 0.05;
    const i = Math.min(SKY.length - 2, Math.floor(skyT)), f = Math.min(1, skyT - i);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, lerpColor(SKY[i][0], SKY[i + 1][0], f));
    grad.addColorStop(1, lerpColor(SKY[i][1], SKY[i + 1][1], f));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const starA = Math.max(0, 1 - skyT / 6);
    ctx.fillStyle = '#fff';
    stars.forEach((s) => {
      ctx.globalAlpha = starA * (0.5 + 0.5 * Math.sin(time * 2 + s.p));
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    // 昇る太陽（運気とともに上がる）
    const sunY = H - 40 - Math.min(1, skyT / 7) * 220;
    const glow = ctx.createRadialGradient(W / 2, sunY, 10, W / 2, sunY, 260);
    glow.addColorStop(0, `rgba(255,246,200,${0.2 + skyT * 0.09})`);
    glow.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(255,236,170,${0.25 + skyT * 0.09})`;
    ctx.beginPath(); ctx.arc(W / 2, sunY, 46, 0, Math.PI * 2); ctx.fill();

    // なだらかな丘
    const hills = [['rgba(20,24,60,.55)', H - 110, 30, 0.012], ['rgba(14,16,40,.75)', H - 70, 24, 0.018]];
    hills.forEach(([col, base, amp, fr], k) => {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 12) ctx.lineTo(x, base + Math.sin(x * fr + k * 2) * amp);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    });
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function starPath(cx, cy, R, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r : R, a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    ctx.closePath();
  }

  function drawWord(c, time, alpha = 1, extraScale = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.scale(extraScale, extraScale);
    const x = -c.w / 2, y = -c.h / 2;
    if (c.type === 'gold') {
      ctx.shadowColor = 'rgba(255,215,100,.9)'; ctx.shadowBlur = 18 + Math.sin(time * 8) * 6;
      const gr = ctx.createLinearGradient(0, y, 0, y + c.h);
      gr.addColorStop(0, '#fff6cc'); gr.addColorStop(1, '#f4c95d');
      ctx.fillStyle = gr;
    } else if (c.hit) {
      ctx.shadowColor = 'rgba(255,0,0,.8)'; ctx.shadowBlur = 20;
      ctx.fillStyle = '#3a1020';
    } else {
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#fffaf0';
    }
    roundRect(x, y, c.w, c.h, 10);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2;
    ctx.strokeStyle = c.type === 'gold' ? '#c48a1c' : c.hit ? '#ff4d4d' : '#e3a33b';
    ctx.stroke();
    ctx.font = FONT(c.size);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = c.type === 'gold' ? '#7a4b00' : c.hit ? '#ff9b9b' : '#2a2238';
    ctx.fillText(c.text, 0, 1);
    ctx.restore();
  }

  function drawHUD() {
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(0, 0, W, HUD_H - 14);
    const r = rankIndex(g.score);
    const hasNext = r < RANK_MIN.length - 1;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4c95d';
    ctx.font = FONT(12);
    ctx.fillText(t('hudFortune'), 14, 20);
    fitFont(rankLabel(r), W / 2 - 40, 32, 13, /[\u4e00-\u9fff]/.test(rankLabel(r)) ? SERIF : SANS);
    ctx.fillStyle = '#fff';
    ctx.fillText(rankLabel(r), 14, 54);

    // 残り時間（中央）
    const left = Math.max(0, GAME_TIME - g.t);
    const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
    ctx.textAlign = 'center';
    ctx.font = FONT(12); ctx.fillStyle = '#f4c95d';
    ctx.fillText(t('hudTime'), W / 2 + 40, 20);
    ctx.font = FONT(26); ctx.fillStyle = left < 30 ? '#ffe27a' : '#fff';
    ctx.fillText(`${mm}:${String(ss).padStart(2, '0')}`, W / 2 + 40, 52);

    ctx.textAlign = 'right';
    ctx.font = FONT(12); ctx.fillStyle = '#f4c95d';
    ctx.fillText(t('hudLuck'), W - 60, 20);
    ctx.font = FONT(26); ctx.fillStyle = '#fff';
    ctx.fillText(g.score, W - 60, 52);

    // 次の運勢までのゲージ
    const bx = 14, by = 64, bw = W - 28 - 46, bh = 8;
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    roundRect(bx, by, bw, bh, 4); ctx.fill();
    const prog = hasNext ? (g.score - RANK_MIN[r]) / (RANK_MIN[r + 1] - RANK_MIN[r]) : 1;
    const gr = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    gr.addColorStop(0, '#ff8a65'); gr.addColorStop(1, '#ffe27a');
    ctx.fillStyle = gr;
    roundRect(bx, by, Math.max(bh, bw * prog), bh, 4); ctx.fill();
    ctx.textAlign = 'left'; ctx.font = FONT(11); ctx.fillStyle = '#ddd';
    ctx.fillText(hasNext ? t('hudToNext', { rank: rankLabel(r + 1), n: RANK_MIN[r + 1] - g.score }) : t('hudMax'), bx, by + 21);

    // 見逃せる回数
    ctx.textAlign = 'right';
    let lifeStr = '';
    for (let i = 0; i < MAX_LIVES; i++) lifeStr += i < g.lives ? '♥' : '♡';
    ctx.fillStyle = '#ff8a8a'; ctx.font = FONT(14);
    ctx.fillText(lifeStr, W - 60, by + 22);

    // 3分間の進行バー
    ctx.fillStyle = 'rgba(255,255,255,.15)';
    ctx.fillRect(0, HUD_H - 16, W, 2);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(0, HUD_H - 16, W * (g.t / GAME_TIME), 2);

    if (g.combo >= 3) {
      ctx.textAlign = 'center';
      ctx.font = FONT(18); ctx.fillStyle = '#ffe27a';
      const mult = comboMult();
      ctx.fillText(`${t('combo', { n: g.combo })}${mult > 1 ? `  ×${mult}` : ''}`, W / 2, H - 16);
    }
  }

  function drawFx(time) {
    g.rings.forEach((r) => {
      ctx.globalAlpha = r.life / r.maxLife;
      ctx.strokeStyle = r.color; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r * 0.7, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.globalAlpha = 1;
    g.fx.forEach((f) => {
      const a = Math.min(1, f.life / f.max * 1.4);
      if (f.kind === 'ghost') { drawWord(f.card, time, f.life / f.max, 1 + (1 - f.life / f.max) * 0.5); return; }
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot || 0);
      if (f.kind === 'star') {
        ctx.fillStyle = f.color;
        starPath(0, 0, f.size, f.size * 0.45); ctx.fill();
      } else if (f.kind === 'emoji') {
        ctx.font = `20px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(f.emoji, 0, 0);
      } else if (f.kind === 'confetti') {
        ctx.fillStyle = f.color;
        ctx.fillRect(-f.size / 2, -f.size / 4, f.size, f.size / 2);
      }
      ctx.restore();
    });
    g.texts.forEach((x) => {
      const k = 1 - x.life / x.max;
      const sc = x.pop ? (k < 0.15 ? 0.6 + k / 0.15 * 0.6 : 1.2 - Math.min(0.2, (k - 0.15))) : 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, x.life / x.max * 1.6);
      ctx.translate(x.x, x.y); ctx.scale(sc, sc);
      ctx.font = FONT(x.size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(80,40,0,.55)'; ctx.strokeText(x.text, 0, 0);
      ctx.fillStyle = x.color; ctx.fillText(x.text, 0, 0);
      ctx.restore();
    });
  }

  function draw(time) {
    ctx.save();
    if (g && g.shake > 0) ctx.translate((Math.random() - 0.5) * 14 * g.shake, (Math.random() - 0.5) * 14 * g.shake);
    drawBackground(time);
    if (g && state !== 'title' && state !== 'result') {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, HUD_H - 14, W, H); ctx.clip(); // HUDの下から出てくる
      g.cards.forEach((c) => drawWord(c, time));
      ctx.restore();
      drawFx(time);
      drawHUD();
      if (g.flash > 0) {
        ctx.fillStyle = `rgba(255,240,180,${g.flash})`;
        ctx.fillRect(0, 0, W, H);
      }
      if (g.banner) {
        const b = g.banner, a = Math.min(1, b.life / 0.4, (b.max - b.life) / 0.2 + 0.2);
        ctx.globalAlpha = a;
        if (b.rainbow) {
          const rg = ctx.createLinearGradient(0, 0, W, 0);
          ['#ff6b6b', '#ffb84d', '#ffe66d', '#7ee081', '#6ec6ff', '#b38cff'].forEach((col, k) => rg.addColorStop(k / 5, col));
          ctx.fillStyle = rg;
          ctx.fillRect(0, H / 2 - 28, W, 56);
          fitFont(b.text, W - 30, 26, 14, SANS); ctx.fillStyle = '#fff';
        } else {
          ctx.fillStyle = b.down ? 'rgba(60,60,110,.9)' : 'rgba(232,121,44,.9)';
          ctx.fillRect(0, H / 2 - 40, W, 80);
          fitFont(b.text, W - 30, 32, 16, /[\u4e00-\u9fff]/.test(b.text) ? SERIF : SANS); ctx.fillStyle = '#fff6d0';
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.25)';
        ctx.strokeText(b.text, W / 2, H / 2);
        ctx.fillText(b.text, W / 2, H / 2);
        ctx.globalAlpha = 1;
      }
      if (state === 'over' || state === 'complete') {
        const done = state === 'complete';
        ctx.fillStyle = done ? 'rgba(255,220,120,.25)' : 'rgba(20,0,10,.55)';
        ctx.fillRect(0, 0, W, H);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `bold 38px ${SANS}`;
        ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.4)';
        const head = done ? t('complete') : t('gameOver');
        ctx.strokeText(head, W / 2, H / 2 - 30);
        ctx.fillStyle = done ? '#fff3b0' : '#ff8a8a';
        ctx.fillText(head, W / 2, H / 2 - 30);
        ctx.font = FONT(18); ctx.fillStyle = '#fff';
        ctx.strokeText(g.overReason, W / 2, H / 2 + 20);
        ctx.fillText(g.overReason, W / 2, H / 2 + 20);
      }
      if (g.paused && state === 'play') {
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, H);
        ctx.font = FONT(24); ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
        ctx.fillText(t('paused'), W / 2, H / 2);
      }
    }
    ctx.restore();
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw(now / 1000);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  document.addEventListener('visibilitychange', () => {
    if (g && state === 'play') {
      g.paused = document.hidden;
      if (document.hidden) Sound.stopBgm(); else Sound.startBgm();
    }
  });

  // ===== 画面遷移 =====
  function refreshTitle() {
    $('titleBest').textContent = store.best;
    $('titleVirtue').textContent = store.virtue;
    $('titleLevel').textContent = levelOf(store.virtue);
    $('titleCards').textContent = `${store.cards.count}/${LUCKY_CARDS.total}`;
    $('howtoLink').href = `howto.html?lang=${encodeURIComponent(I18N.lang)}`;
  }

  function startGame() {
    g = newGame();
    skyT = START_RANK;
    state = 'play';
    titleEl.classList.add('hidden');
    resultEl.classList.add('hidden');
    Sound.init();
    Sound.startBgm();
  }

  let lastShare = '';
  function showResult() {
    state = 'result';
    const score = g.score;
    const r = rankIndex(score);
    const isNew = score > store.best;
    if (isNew) store.best = score;
    const pack = I18N.pack;

    $('kujiNo').textContent = t('cardNo', { n: 1 + Math.floor(Math.random() * 100) });
    const rankEl = $('rankName');
    rankEl.textContent = rankLabel(r);
    rankEl.classList.toggle('low', r <= 1);
    rankEl.classList.toggle('long', Array.from(rankLabel(r)).length > 4);
    $('rankMsg').textContent = pack.ranks[r].msg;

    const cats = $('cats');
    cats.innerHTML = '';
    pack.cats.forEach((name) => {
      const base = 1 + (r / (RANK_NAMES.length - 1)) * 4;
      const st = Math.max(1, Math.min(5, Math.round(base + (Math.random() - 0.5) * 1.6)));
      const li = document.createElement('li');
      const k = document.createElement('span'); k.className = 'k'; k.textContent = name;
      const s = document.createElement('span'); s.className = 's'; s.textContent = '★'.repeat(st) + '☆'.repeat(5 - st);
      li.append(k, s);
      cats.appendChild(li);
    });
    const lucky = g.goldTapped.length ? pick(g.goldTapped) : g.allTapped.length ? pick(g.allTapped) : pick(pack.words.good);
    $('luckyWord').textContent = t('luckyWordVal', { w: lucky });
    $('finalScore').textContent = score;
    $('newRecord').classList.toggle('hidden', !isNew);
    $('stats').textContent = `${t('stats', { n: g.tapped, c: g.maxCombo, s: Math.floor(g.t) })}\n${g.overReason}`;

    // 3分間やり抜いた → 徳が上がり、1日1枚ラッキーカード
    $('completeBadge').classList.toggle('hidden', !g.completed);
    $('virtueGain').classList.toggle('hidden', !g.completed);
    $('cardSection').classList.toggle('hidden', !g.completed);
    lastShare = t('shareText', { rank: rankLabel(r), score });
    if (g.completed) {
      const gain = 10 + r * 5;
      const before = levelOf(store.virtue);
      store.virtue = store.virtue + gain;
      const after = levelOf(store.virtue);
      $('virtueGain').textContent = t('virtueGain', { n: gain, t: store.virtue }) + (after > before ? `\n${t('levelUp', { n: after })}` : '');
      const cs = store.cards, d = today();
      let status, num;
      if (cs.last === d && cs.count > 0) { status = t('cardAlready'); num = cs.count; }
      else if (cs.count >= LUCKY_CARDS.total) { status = t('cardAllDone'); num = 1 + Math.floor(Math.random() * LUCKY_CARDS.total); cs.last = d; store.cards = cs; }
      else { cs.count++; cs.last = d; store.cards = cs; num = cs.count; status = cs.count === LUCKY_CARDS.total ? t('cardAllDone') : t('cardNew'); }
      $('cardStatus').textContent = status;
      showCard(num);
      $('cardProgress').textContent = t('cardProgress', { n: store.cards.count });
      lastShare += ` ${t('shareComplete')}`;
    }

    resultEl.classList.remove('hidden');
    resultEl.scrollTop = 0;
    $('drawStage').classList.remove('hidden');
    $('resultWrap').classList.add('hidden');
    setTimeout(() => {
      $('drawStage').classList.add('hidden');
      $('resultWrap').classList.remove('hidden');
      sfx.reveal();
    }, 1500);
  }

  let shownCard = 0;
  function showCard(num) {
    shownCard = num;
    const url = LUCKY_CARDS.render(num, {
      title: I18N.pack.cards[num - 1],
      blessing: t('charmBlessing'),
      appTitle: t('appTitle'),
      date: today().replace(/-/g, '.'),
      dir: I18N.pack.dir,
    });
    $('cardImg').src = url;
    $('cardImg').alt = I18N.pack.cards[num - 1];
    $('saveCard').href = url;
    $('saveCard').download = `lucky-card-${String(num).padStart(2, '0')}.png`;
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.add('hidden'), 2000);
  }
  // ===== シェア =====
  const shareUrl = () => location.href.split('#')[0].split('?')[0];
  function openShare(u) { window.open(u, '_blank', 'noopener,width=600,height=500'); }
  $('shareBtn').addEventListener('click', async () => {
    if (navigator.share) {
      try { await navigator.share({ title: t('appTitle'), text: lastShare, url: shareUrl() }); } catch (e) { /* キャンセル */ }
    } else copyResult();
  });
  $('shareX').addEventListener('click', () => openShare(`https://twitter.com/intent/tweet?text=${encodeURIComponent(lastShare)}&url=${encodeURIComponent(shareUrl())}&hashtags=${encodeURIComponent('運気を上げる')}`));
  $('shareLine').addEventListener('click', () => openShare(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl())}&text=${encodeURIComponent(lastShare)}`));
  $('shareFb').addEventListener('click', () => openShare(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl())}`));
  $('copyBtn').addEventListener('click', copyResult);
  async function copyResult() {
    try { await navigator.clipboard.writeText(`${lastShare}\n${shareUrl()}`); toast(t('copied')); } catch (e) { toast(t('copyFailed')); }
  }
  // カード画像そのものをシェア（対応端末のみ）
  $('shareCardBtn').addEventListener('click', async () => {
    try {
      const blob = await (await fetch($('cardImg').src)).blob();
      const file = new File([blob], $('saveCard').download, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: t('appTitle'), text: `${lastShare} ${shareUrl()}` });
      } else {
        $('saveCard').click();
      }
    } catch (e) { /* キャンセル */ }
  });

  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('titleBtn').addEventListener('click', () => {
    state = 'title'; g = null; skyT = 0;
    resultEl.classList.add('hidden');
    titleEl.classList.remove('hidden');
    refreshTitle();
  });
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && state === 'title') { e.preventDefault(); startGame(); }
  });

  // 言語切り替え
  I18N.bindSelect($('langSel'));
  document.addEventListener('langchange', () => {
    refreshTitle();
    if (state === 'result' && shownCard) showCard(shownCard);
  });
  I18N.apply();
  refreshTitle();

  // テスト用（URLに #debug を付けたときだけ有効）
  if (location.hash === '#debug') {
    window.__unki = {
      get state() { return state; },
      get game() { return g; },
      finish(score = 2500) { if (g && state === 'play') { g.score = score; g.t = GAME_TIME - 0.01; } },
      tapGood() {
        if (!g) return false;
        const i = g.cards.findIndex((c) => c.type !== 'bad');
        if (i >= 0) hitWord(g.cards[i], i);
        return i >= 0;
      },
    };
  }
})();
