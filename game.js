'use strict';
(() => {
  // ===== 設定 =====
  const W = 480, H = 720;
  const GAME_TIME = 180; // 3分間のエクササイズ
  const MAX_LIVES = 5;
  const HUD_H = 100;
  const SK = 'unki-wo-ageru-';
  // Android アプリ(Capacitor)で動いているか。Web 版では Capacitor がないので何もしない
  const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const plugin = (name) => (NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins[name] : null);
  const SHARE_URL = 'https://techgymjp.github.io/fortune/'; // シェアに付ける URL（Web版・アプリ共通：Web 版のゲーム）
  const RANK_NAMES = ['大凶', '凶', '末吉', '小吉', '吉', '中吉', '大吉', '超大吉'];
  const RANK_MIN = [0, 150, 400, 800, 1300, 2000, 3000, 4200];
  const START_RANK = 2; // 末吉からスタート
  const MISS_PENALTY = 80; // ポジティブな言葉を見逃すと運気が下がる
  const LET_GO_POINTS = 5; // 悪い言葉を素通りさせて忘れると少し運気が上がる
  // 徳を積むほど「ことばレベル」が上がり、難しい言葉が混ざる
  // 徳 = ゲームクリア（3分間やり抜いた）回数。プレイ中の運勢とは関係しない
  const LEVEL_MIN = [0, 2, 5, 9, 14, 20]; // ことばレベルが上がるクリア回数
  const LEVEL_MIX = [ // [hard, expert] の割合
    [0, 0], [0.25, 0], [0.45, 0], [0.5, 0.15], [0.45, 0.35], [0.4, 0.55],
  ];
  // 徳（クリア回数）が上がるごとに、言葉の玉が通過するスピードを少しずつ速くする（1回ごとに+4%、最大+60%）
  const virtueSpeed = (virtue) => 1 + Math.min(0.6, virtue * 0.04);
  const levelOf = (virtue) => { let l = 1; LEVEL_MIN.forEach((m, i) => { if (virtue >= m) l = i + 1; }); return l; };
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
    // 以前の方式（運勢に応じて増える）の値と混ざらないよう、新しい保存先を使う
    get virtue() { return Number(localStorage.getItem(SK + 'toku')) || 0; },
    set virtue(v) { localStorage.setItem(SK + 'toku', String(v)); },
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
    let ac = null, master = null, bgmGain = null, sfxGain = null, noiseBuf = null, verb = null;
    let muted = localStorage.getItem(SK + 'muted') === '1';
    // iPhone のマナーモード中でも鳴るように、音声の種類を「再生」にする。
    // 新しい Safari は audioSession で、古い端末は無音の <audio> を一度流して切り替える。
    let unlocked = false;
    function unlockIOS() {
      if (unlocked) return;
      unlocked = true;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 未対応 */ }
      try {
        const n = 4410, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
        const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
        w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
        v.setUint16(22, 1, true); v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true);
        v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
        const el = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
        el.setAttribute('playsinline', ''); el.volume = 0.01;
        const pr = el.play(); if (pr && pr.catch) pr.catch(() => {});
      } catch (e) { /* 無視 */ }
    }
    // 音の部品（残響・風・ノイズ）を前もって作っておく。ゲーム中に作ると処理が止まって音が途切れるため。
    // latencyHint 'playback'：少し大きめの再生バッファで、描画が重い場面でも音切れしにくくする。
    function build() {
      if (ac) return true;
      try {
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 未対応 */ }
        const AC = window.AudioContext || window.webkitAudioContext;
        try { ac = new AC({ latencyHint: 'playback' }); } catch (e) { ac = new AC(); }
        master = ac.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ac.destination);
        bgmGain = ac.createGain(); bgmGain.gain.value = 0.7; bgmGain.connect(master);
        sfxGain = ac.createGain(); sfxGain.gain.value = 0.8; sfxGain.connect(master);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        verb = makeVerb();
        windBuf();
        // ベル・鉄琴の音色は、ゲーム前に波形として作っておき、鳴らすときは再生するだけにする
        // （1音ごとに発振器を何個も作ると、音が重なる場面で処理が追いつかず音が途切れるため）
        bellBuf = toneBuf(BELL, 2.9);
        chimeBuf = toneBuf(CELESTA, 11.2); // 最も高い音（再生速度 約3.4倍）でも 3.3 秒鳴らせる長さ
        return true;
      } catch (e) { ac = null; return false; }
    }
    function init() {
      unlockIOS();
      if (!build()) return false;
      if (ac.state !== 'running') ac.resume().catch(() => {});
      return true;
    }
    // 音が本当に鳴り始めるまで待つ（最大 2.5 秒。鳴らない端末でもゲームは始められる）
    function ready() {
      if (!init()) return Promise.resolve(false);
      return new Promise((resolve) => {
        const t0 = performance.now(), c0 = ac.currentTime;
        const check = () => {
          if (ac.state === 'running' && ac.currentTime > c0 + 0.15) resolve(true);
          else if (performance.now() - t0 > 2500) resolve(false);
          else { if (ac.state !== 'running') ac.resume().catch(() => {}); setTimeout(check, 50); }
        };
        check();
      });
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
    function bell(midi, time, dur = 0.6, vol = 0.16) {
      if (!bellBuf) { note(midi, time, dur, { partials: BELL, vol }); return; }
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(vol, time + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      g.connect(sfxGain);
      playTone(bellBuf, midi, g, time, time + dur + 0.05);
    }
    // 倍音を足し合わせた音色の波形（基準の高さ TONE_BASE）。鳴らすときは再生速度で音の高さを変える
    const TONE_BASE = 84;
    let bellBuf = null, chimeBuf = null;
    function toneBuf(partials, len) {
      const sr = ac.sampleRate, n = Math.floor(sr * len), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0);
      const f = hz(TONE_BASE);
      for (const [mul, amp] of partials) {
        const w = 2 * Math.PI * f * mul / sr;
        for (let i = 0; i < n; i++) d[i] += amp * Math.sin(w * i);
      }
      return b;
    }
    function playTone(buf, midi, dest, start, stop) {
      const src = ac.createBufferSource();
      src.buffer = buf; src.playbackRate.value = hz(midi) / hz(TONE_BASE);
      src.connect(dest); src.start(start); src.stop(stop);
    }

    // ----- BGM：宇宙の神秘を感じる、ゆったりとした響き -----
    // リディア旋法（明るく浮遊感のある音階）の和音を、長い残響の中でゆっくり移ろわせる。
    const PENTA = [0, 2, 4, 7, 9];
    const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
    // [低音, 和音]：Cmaj7(#11) → Am9 → Fmaj7(#11) → Gadd9/E のように漂う
    const PROG = [
      [36, [55, 59, 64, 66]],
      [33, [55, 60, 64, 71]],
      [29, [57, 60, 64, 71]],
      [28, [55, 59, 62, 69]],
    ];
    const STEPS_PER_CHORD = 16; // 8分音符16個（約7秒）で和音が変わる
    let bgm = null;
    function makeVerb() {
      // 長い残響（宇宙の広がり）：ノイズを減衰させたインパルス応答
      const len = Math.floor(ac.sampleRate * 5.5), ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      const cv = ac.createConvolver(); cv.buffer = ir;
      const wet = ac.createGain(); wet.gain.value = 0.85;
      cv.connect(wet).connect(bgmGain);
      return cv;
    }
    function startBgm() {
      if (!init() || bgm) return;
      if (!verb) verb = makeVerb();
      // BGM ごとの出口（止めるときにふわっと消す）
      const bus = ac.createGain(); bus.gain.setValueAtTime(0.0001, ac.currentTime); bus.gain.exponentialRampToValueAtTime(1, ac.currentTime + 2.5);
      const dry = ac.createGain(); dry.gain.value = 0.55;
      bus.connect(dry).connect(bgmGain); bus.connect(verb);
      // こだま（ベルの音が遠くで返ってくる）
      const delay = ac.createDelay(2); delay.delayTime.value = 0.62;
      const fb = ac.createGain(); fb.gain.value = 0.42;
      const dtone = ac.createBiquadFilter(); dtone.type = 'lowpass'; dtone.frequency.value = 2600;
      delay.connect(dtone).connect(fb).connect(delay); dtone.connect(verb);
      const echo = ac.createGain(); echo.gain.value = 0.5; echo.connect(delay);
      // 和音のやわらかい響き（ゆっくり開いたり閉じたりするフィルター）
      const padF = ac.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 900; padF.Q.value = 0.7;
      const lfo = ac.createOscillator(), lfoG = ac.createGain();
      lfo.frequency.value = 0.05; lfoG.gain.value = 500; lfo.connect(lfoG).connect(padF.frequency); lfo.start();
      padF.connect(bus);
      // 宇宙の風（かすかなノイズ）
      const wind = ac.createBufferSource(); wind.buffer = windBuf(); wind.loop = true;
      const wf = ac.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 700; wf.Q.value = 1.2;
      const wl = ac.createOscillator(), wlg = ac.createGain(); wl.frequency.value = 0.07; wlg.gain.value = 450;
      wl.connect(wlg).connect(wf.frequency); wl.start();
      const wg = ac.createGain(); wg.gain.value = 0.07;
      wind.connect(wf).connect(wg).connect(bus); wind.start();
      bgm = { next: ac.currentTime + 0.2, step: 0, tempo: 1, timer: null, bus, echo, padF, nodes: [lfo, wl, wind], last: 76 };
      bgm.timer = setInterval(scheduleBgm, 100);
      scheduleBgm();
    }
    let wbuf = null;
    function windBuf() {
      if (wbuf) return wbuf;
      wbuf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
      const d = wbuf.getChannelData(0);
      let b = 0;
      for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6; }
      return wbuf;
    }
    // ゆっくり立ち上がって消える和音の1音
    function padNote(midi, time, dur, vol) {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(vol, time + dur * 0.35);
      g.gain.setValueAtTime(vol, time + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      g.connect(bgm.padF);
      for (const det of [-7, 6]) {
        const o = ac.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = hz(midi); o.detune.value = det;
        o.connect(g); o.start(time); o.stop(time + dur + 0.1);
      }
    }
    // 澄んだ鉄琴のような音（こだまに送る）
    const CELESTA = [[1, 1], [3.01, 0.18], [5.4, 0.06]];
    function chime(midi, time, vol) {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(vol, time + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 3.2);
      g.connect(bgm.bus); g.connect(bgm.echo);
      if (chimeBuf) { playTone(chimeBuf, midi, g, time, time + 3.3); return; }
      CELESTA.forEach(([mul, amp]) => {
        const o = ac.createOscillator(); o.frequency.value = hz(midi) * mul;
        const pg = ac.createGain(); pg.gain.value = amp;
        o.connect(pg).connect(g); o.start(time); o.stop(time + 3.3);
      });
    }
    function scheduleBgm() {
      if (!bgm) return;
      const eighth = 60 / (68 * bgm.tempo) / 2;
      // 1.2 秒先まで予約しておく（描画で処理が遅れても音が途切れない）
      if (bgm.next < ac.currentTime) bgm.next = ac.currentTime + 0.05;
      while (bgm.next < ac.currentTime + 1.2) {
        const s = bgm.step, ci = Math.floor(s / STEPS_PER_CHORD) % PROG.length, inC = s % STEPS_PER_CHORD, tm = bgm.next;
        const [bass, chord] = PROG[ci];
        const chordLen = eighth * STEPS_PER_CHORD;
        if (inC === 0) {
          chord.forEach((m) => padNote(m, tm, chordLen * 1.35, 0.05));
          // 深い低音
          note(bass, tm, chordLen * 1.2, { type: 'sine', vol: 0.34, dest: bgm.bus, attack: 1.2 });
          note(bass + 12, tm, chordLen * 1.1, { type: 'sine', vol: 0.1, dest: bgm.bus, attack: 1.6 });
        }
        // きらめく音を、まばらに。終盤は少しだけ増える
        const prob = (inC % 2 === 0 ? 0.42 : 0.14) * (bgm.tempo > 1 ? 1.5 : 1);
        if (Math.random() < prob) {
          // 前の音の近くを漂う（リディア音階）
          const cand = [];
          for (let o = 72; o <= 96; o += 12) LYDIAN.forEach((p) => { const m = o + p; if (Math.abs(m - bgm.last) <= 7 && m !== bgm.last) cand.push(m); });
          const m = pick(cand.length ? cand : [76, 79, 83]);
          bgm.last = m;
          chime(m, tm, 0.1 + Math.random() * 0.06);
        }
        // ときどき、はるか上で星がまたたくような高い音
        if (inC === 8 && Math.random() < 0.35) chime(pick(chord) + 36, tm, 0.04);
        bgm.step++;
        bgm.next += eighth;
      }
    }
    function stopBgm() {
      if (!bgm) return;
      clearInterval(bgm.timer);
      const b = bgm, t = ac.currentTime;
      b.bus.gain.cancelScheduledValues(t);
      b.bus.gain.setValueAtTime(Math.max(0.0001, b.bus.gain.value), t);
      b.bus.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
      setTimeout(() => { b.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* 停止済み */ } }); try { b.bus.disconnect(); } catch (e) { /* 無視 */ } }, 1500);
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
        if (!verb) verb = makeVerb();
        const out = ac.createGain(); out.gain.value = 1; out.connect(sfxGain);
        const wet = ac.createGain(); wet.gain.value = 0.9; out.connect(wet).connect(verb);
        // ガラスが割れる音
        const nz = ac.createBufferSource(); nz.buffer = noiseBuf;
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 0.8;
        const ng = ac.createGain(); ng.gain.setValueAtTime(0.5, now); ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        nz.connect(bp).connect(ng).connect(out); nz.start(now); nz.stop(now + 0.25);
        [100, 106, 95].forEach((m, i) => note(m, now + i * 0.03, 0.35, { vol: 0.05, dest: out }));
        // 重く沈む響き
        const boom = ac.createOscillator(), bg = ac.createGain();
        boom.frequency.setValueAtTime(95, now + 0.05); boom.frequency.exponentialRampToValueAtTime(32, now + 1.4);
        bg.gain.setValueAtTime(0.0001, now); bg.gain.exponentialRampToValueAtTime(0.55, now + 0.08); bg.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
        boom.connect(bg).connect(out); boom.start(now); boom.stop(now + 1.9);
        // 短調の和音が、ゆっくり音程を下げながら消えていく（Dm → B♭m）
        const pad = (notes, t0, dur, vol, fall) => {
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1600, t0); lp.frequency.exponentialRampToValueAtTime(380, t0 + dur);
          const pg = ac.createGain(); pg.gain.setValueAtTime(0.0001, t0); pg.gain.exponentialRampToValueAtTime(vol, t0 + 0.35); pg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          lp.connect(pg).connect(out);
          notes.forEach((m) => [-8, 7].forEach((det) => {
            const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m);
            o.detune.setValueAtTime(det, t0); o.detune.linearRampToValueAtTime(det - fall, t0 + dur);
            o.connect(lp); o.start(t0); o.stop(t0 + dur + 0.05);
          }));
        };
        pad([50, 57, 62, 65], now + 0.35, 1.9, 0.05, 60);
        pad([46, 53, 58, 61], now + 1.7, 3.2, 0.05, 140);
        note(26, now + 1.7, 3.0, { type: 'sine', vol: 0.25, dest: out, attack: 0.3 });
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
    // 広告の表示中などに音を止める・戻す
    function suspend() { if (ac && ac.state === 'running') ac.suspend(); }
    function resume() { if (ac && ac.state === 'suspended') ac.resume(); }
    return { init, build, ready, startBgm, stopBgm, setTempo, sfx, setMuted, suspend, resume, get muted() { return muted; }, get state() { return ac ? ac.state : 'none'; }, get playing() { return !!bgm; } };
  })();
  const sfx = Sound.sfx;
  window.Sound = Sound; // 広告（ads.js）が音を止めるのに使う
  $('muteBtn').textContent = Sound.muted ? '🔇' : '🔊';
  // 最初に画面に触れたときから、タイトル画面でもBGMを流す
  const firstTouch = () => {
    Sound.init();
    if (!document.hidden) Sound.startBgm();
    ['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.removeEventListener(ev, firstTouch, true));
  };
  ['pointerdown', 'keydown', 'touchend'].forEach((ev) => window.addEventListener(ev, firstTouch, true));
  // 音の部品は読み込み直後に作っておく（最初のタッチで鳴らすのは init/resume だけにする）
  setTimeout(() => Sound.build(), 600);
  $('muteBtn').addEventListener('click', () => {
    Sound.setMuted(!Sound.muted);
    $('muteBtn').textContent = Sound.muted ? '🔇' : '🔊';
  });

  // ===== 状態 =====
  let state = 'title'; // title | play | over | complete | result
  let g = null;

  function newGame() {
    return {
      t: 0, score: RANK_MIN[START_RANK], lives: MAX_LIVES, combo: 0, maxCombo: 0, tapped: 0, goldTapped: [], allTapped: [],
      cards: [], queue: [], fx: [], texts: [], rings: [], spawnTimer: 0.4, rank: START_RANK, notes: [], shake: 0, flash: 0,
      overReason: '', endTimer: 0, completed: false, paused: false, level: levelOf(store.virtue),
      speedK: virtueSpeed(store.virtue),
    };
  }
  function rankIndex(score) {
    let r = 0;
    RANK_MIN.forEach((m, i) => { if (score >= m) r = i; });
    return r;
  }

  // ===== 言葉の玉（ガラス玉）の生成 =====
  // 玉は地平線と同じ弧を描く衛星軌道を巡回し、画面を横切っていく。
  // 良い言葉は素通りさせずにキャッチ、悪い言葉は素通りさせて忘れる。
  // 玉は遠く（地平線のあたり）から小さく現れ、衛星軌道を描きながら近づいて横を通り過ぎる。
  // 遠くて小さいうちにキャッチするほど高得点。
  const ORB_RES = Math.min(3, Math.max(2, window.devicePixelRatio || 1)) * 1.6;
  const Z_FAR = 3.0, Z_REF = 1.6, Z_END = 1.0, PERSP = 300;
  // はるか遠く（Z_START）の小さな点として現れ、Z_FAR まで近づいてから軌道パターンどおりに動く。
  // 遠くの区間は通過時間に上乗せするので、近くでの速さ（むずかしさ）は今までと同じ。
  const Z_START = 7.0, FAR_K = 1.55, FAR_SHARE = 1 - 1 / FAR_K;
  const VP = { x: W / 2, y: 380 - 70 }; // 玉がやってくる遠くの一点（地平線の少し上）
  function spawnWord() {
    if (g.cards.filter((c) => !c.passed).length + g.queue.length >= 7) return; // 混みすぎないように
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

    // 出発点：遠くの一点のまわり（真ん中は避ける）
    let X = 0, Y = 0;
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      X = Math.cos(ang) * (0.25 + Math.random() * 0.75);
      Y = Math.sin(ang) * (0.2 + Math.random() * 0.55) + 0.12;
      if (g.cards.every((c) => c.z < Z_FAR - 1.2 && c.p >= FAR_SHARE || Math.hypot(c.X - X, c.Y - Y) > 0.5)) break;
    }
    // 真正面に向かってこないよう、中心から少し外れた道筋にする（必ず画面の端へ通り過ぎる）
    const off = Math.hypot(X, Y);
    if (off < 0.45) { const k = 0.45 / Math.max(off, 1e-3); X *= k; Y *= k; if (off < 1e-3) X = 0.45; }
    // 通過にかかる時間：3分間で短くなり、徳が上がるほど速くなる
    const passT = Math.max(3.6, 8.5 - tt * 0.026) / g.speedK * (0.85 + Math.random() * 0.3);
    const kind = pickOrbit();
    const make = (type, text, delay) => {
      const orb = GlassOrb.make(text, { gold: type === 'gold', scale: ORB_RES });
      const o = ORBITS[kind](X, Y, passT);
      const c = {
        type, text, orb, R: orb.R, X, Y, z: Z_START, p: 0, T: o.T * FAR_K, path: o.path, zf: o.zf, orbit: kind,
        vz: (Z_FAR - Z_END) / o.T * 1.5, x: 0, y: 0, s: 0,
        // 自転：約5秒で一周
        spinA: Math.random() * Math.PI * 2, /* 向きはばらばら（自転の途中から現れる） */ spinV: (Math.random() < 0.5 ? -1 : 1) * (Math.PI * 2) / (4 + Math.random() * 1.5),
      };
      [c.X, c.Y] = c.path(0);
      placeOrb(c);
      if (delay) g.queue.push({ t: delay, c }); else g.cards.push(c);
    };
    make(type, text, 0);
    // 衛星コンステレーション：同じ軌道を、間隔をあけて数機が続けてやってくる
    if (kind === 'train') {
      const n = 2 + (Math.random() < 0.4 ? 1 : 0);
      for (let k = 1; k <= n; k++) {
        const ty = Math.random() < badRatio ? 'bad' : 'good';
        make(ty, pick(ty === 'bad' ? tier.bad : tier.good), k * 0.6);
      }
    }
  }
  // ----- 衛星の軌道パターン（実際の人工衛星の軌道をもとに） -----
  // path(p): 進み具合 p(0→1) での上下左右のずれ、zf(p): 近づき具合(0=遠い,1=すぐそば)、T: 通過時間
  const sgn = (v) => (v < 0 ? -1 : 1);
  const ORBITS = {
    // 低軌道：ゆるく曲がりながら近づく（一番ふつうの衛星）
    leo: (X, Y, T) => { const cv = (Math.random() - 0.5) * 0.5; return { T, zf: (p) => p, path: (p) => [X + cv * p, Y - cv * 0.4 * p] }; },
    // 逆行軌道：向かい合ってすれ違うので、まっすぐ速い
    retro: (X, Y, T) => ({ T: T * 0.62, zf: (p) => p, path: () => [X, Y] }),
    // 極軌道：北から南（または南から北）へ縦に横切る
    polar: (X, Y, T) => {
      const x0 = sgn(X) * (0.5 + Math.random() * 0.4), d = Math.random() < 0.6 ? 1 : -1, y0 = 0.8 * d, y1 = -0.5 * d;
      return { T: T * 1.05, zf: (p) => p, path: (p) => [x0 * (1 - 0.15 * p), y0 + (y1 - y0) * p] };
    },
    // 傾斜軌道の交差：左右に大きく横切る
    cross: (X, Y, T) => {
      const d = Math.random() < 0.5 ? 1 : -1, y = 0.05 + Math.random() * 0.55;
      return { T: T * 1.1, zf: (p) => p, path: (p) => [d * (-1.05 + 2.0 * p), y - 0.25 * p] };
    },
    // 静止軌道：遠くでほとんど止まって見え、しばらくしてから近づいてくる
    geo: (X, Y, T) => ({
      T: T * 1.55,
      zf: (p) => (p < 0.5 ? 0.05 * p / 0.5 : 0.05 + 0.95 * ((p - 0.5) / 0.5) ** 1.5),
      path: (p) => [X * (1 + 0.08 * Math.sin(p * 9)), Y + 0.03 * Math.sin(p * 7)],
    }),
    // 長楕円軌道（モルニヤ軌道）：遠くではゆっくり、近くで一気に回り込む
    molniya: (X, Y, T) => {
      const sx = sgn(X);
      return { T: T * 1.3, zf: (p) => p ** 2.6, path: (p) => [X + sx * 0.75 * p ** 2.5, Y - 0.55 * p ** 2.5] };
    },
    // 軌道上昇（電気推進のらせん）：ぐるりと回りながら近づく
    spiral: (X, Y, T) => {
      const a0 = Math.atan2(Y, X), dir = Math.random() < 0.5 ? 1 : -1;
      return { T: T * 1.25, zf: (p) => p, path: (p) => { const r = 0.28 + 0.34 * p, a = a0 + dir * Math.PI * 2.2 * p; return [Math.cos(a) * r, Math.sin(a) * r * 0.85 + 0.1]; } };
    },
    // ランデブー：途中でいったん止まり（待機点）、それから近づく
    rendezvous: (X, Y, T) => ({
      T: T * 1.35,
      zf: (p) => (p < 0.35 ? 0.5 * Math.sin((p / 0.35) * Math.PI / 2) : p < 0.6 ? 0.5 : 0.5 + 0.5 * ((p - 0.6) / 0.4) ** 1.3),
      path: () => [X, Y],
    }),
    // 衛星コンステレーション：同じ軌道の列（低軌道と同じ動き）
    train: (X, Y, T) => ({ T, zf: (p) => p, path: (p) => [X + 0.2 * sgn(X) * p, Y - 0.1 * p] }),
  };
  // 時間がたつほど、また徳が高いほど、いろいろな軌道が出てくる
  const ORBIT_UNLOCK = [['leo', 0, 5], ['polar', 10, 2], ['cross', 18, 2], ['train', 28, 1.2], ['geo', 38, 1.4], ['retro', 50, 1.4], ['spiral', 62, 1.3], ['molniya', 75, 1.3], ['rendezvous', 90, 1.2]];
  function pickOrbit() {
    const tt = g.t + (g.level - 1) * 12;
    const list = ORBIT_UNLOCK.filter(([, at]) => tt >= at);
    let r = Math.random() * list.reduce((a, [, , w]) => a + w, 0);
    for (const [k, , w] of list) { r -= w; if (r <= 0) return k; }
    return 'leo';
  }
  function placeOrb(c) {
    // 通り過ぎた後は、そばをかすめるように外側へそれていく
    const out = c.z < Z_END ? 1 + (Z_END - c.z) * 3 : 1;
    const X = c.X * out, Y = c.Y * out;
    c.x = VP.x + X * PERSP / c.z;
    c.y = VP.y - Y * PERSP / c.z;
    c.s = Z_REF / c.z;
  }
  // 遠いほど高い倍率（最大×3）
  const distanceMult = (c) => Math.round((1 + 2 * Math.max(0, Math.min(1, (c.z - 1.2) / (Z_FAR - 1.4)))) * 10) / 10;

  // ===== 入力 =====
  // 指を動かさずに離したらタップ、動かしたらスワイプ（軌道を変える）。
  // スワイプの途中でネガティブな言葉に触れても、ゲームオーバーにはならない。
  // 見上げる角度（上下スワイプ）。指で空をつかんで動かす感覚にする
  const LOOK_MIN = -0.25, LOOK_MAX = 1.35;
  const view = { look: 0, vLook: 0, idle: 0 };
  const drag = { active: false, id: null, sx: 0, sy: 0, lx: 0, ly: 0, lt: 0, moved: false, start: 0 };
  const toLogical = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (drag.active) return;
    const p = toLogical(e);
    Object.assign(drag, { active: true, id: e.pointerId, sx: p.x, sy: p.y, lx: p.x, ly: p.y, lt: performance.now(), moved: false, start: performance.now() });
    orbit.vTurn = 0; orbit.vAdv = 0; view.vLook = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.active || e.pointerId !== drag.id) return;
    const p = toLogical(e);
    if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > 12) drag.moved = true;
    if (drag.moved && state !== 'result') {
      const dx = p.x - drag.lx, dy = p.y - drag.ly, now = performance.now(), dt = Math.max(0.008, (now - drag.lt) / 1000);
      // 左右：進行方向を変える／上下：空を見上げる・地球を見下ろす
      const turn = -dx * 0.004, look = dy / 318;
      turnOrbit(turn);
      view.look = Math.max(LOOK_MIN, Math.min(LOOK_MAX, view.look + look));
      orbit.vTurn = turn / dt; view.vLook = look / dt; view.idle = 0;
      drag.lt = now;
    }
    drag.lx = p.x; drag.ly = p.y;
  });
  function endDrag(e) {
    if (!drag.active || e.pointerId !== drag.id) return;
    drag.active = false;
    if (performance.now() - drag.lt > 120) { orbit.vTurn = 0; view.vLook = 0; } // 止めてから離した
    orbit.vTurn = Math.max(-2, Math.min(2, orbit.vTurn));
    view.vLook = Math.max(-3, Math.min(3, view.vLook));
    if (drag.moved || e.type === 'pointercancel') return;
    if (state !== 'play' || g.paused) return;
    // タップ：指を置いた位置と離した位置の両方で判定（言葉は落ち続けているため）
    const p = toLogical(e);
    for (const q of [p, { x: drag.sx, y: drag.sy }]) {
      for (let i = g.cards.length - 1; i >= 0; i--) {
        const c = g.cards[i];
        if (!c.passed && Math.hypot(q.x - c.x, q.y - c.y) <= c.R * c.s + 6) { hitWord(c, i); return; }
      }
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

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
    const dm = distanceMult(c);
    const pts = Math.round((gold ? 50 : 10) * mult * dm);
    g.score += pts;

    // ラッキーな演出：天から光が差し、玉が輝いて光の粒が運気（スコア）へ流れ込む
    const big = gold ? 1.5 : 1, RR = c.R * c.s;
    g.fx.push({ kind: 'beam', x: c.x, y: c.y, w: RR * 2.4 * big, life: gold ? 1.3 : 0.95, max: gold ? 1.3 : 0.95, gold });
    g.fx.push({ kind: 'flare', x: c.x, y: c.y, r: RR * 3.2 * big, life: gold ? 0.9 : 0.6, max: gold ? 0.9 : 0.6, gold });
    g.fx.push({ kind: 'rays', x: c.x, y: c.y, r: RR * 4.5 * big, life: gold ? 1.1 : 0.75, max: gold ? 1.1 : 0.75, rot: Math.random() * 6, vr: 1.6, gold });
    for (let k = 0; k < (gold ? 18 : 9); k++) {
      const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 160;
      g.fx.push({ kind: 'mote', x: c.x, y: c.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: -k * 0.02, life: 2, max: 2, size: 2.5 + Math.random() * 2.5, gold });
    }
    g.flash = Math.max(g.flash, gold ? 0.35 : 0.1);
    g.rings.push({ x: c.x, y: c.y, r: 10, max: gold ? 160 : 70, life: gold ? 0.7 : 0.45, maxLife: gold ? 0.7 : 0.45, color: gold ? '#ffe27a' : '#fff6c8' });
    g.fx.push({ kind: 'ghost', card: c, life: 0.45, max: 0.45 });
    for (let k = 0; k < 12; k++) { // ガラスの破片
      const a = Math.random() * Math.PI * 2, sp = (80 + Math.random() * 200) * c.s;
      g.fx.push({ kind: 'shard', x: c.x + Math.cos(a) * c.R * c.s * 0.6, y: c.y + Math.sin(a) * c.R * c.s * 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.8, max: 0.8, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, size: 4 + Math.random() * 6, color: c.orb.light });
    }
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
    // 得点の数字は景色の邪魔になるので出さず、上の合計スコアだけを光らせる
    g.scorePulse = gold ? 1.4 : 1;
    if (gold) {
      g.flash = 0.35;
      g.texts.push({ x: W / 2, y: H / 2 - 80, text: `✨ ${c.text} ✨`, color: '#fff3b0', life: 1.4, max: 1.4, size: 32, pop: true });
      sfx.gold();
    } else sfx.good(g.combo);

    if (g.combo % 10 === 0) {
      notify(`${t('combo', { n: g.combo })}  ×${comboMult()}`, 'combo');
      sfx.milestone();
    }
    const r = rankIndex(g.score);
    if (r > g.rank) {
      g.rank = r;
      notify(`${t('rankUp')}  ${rankLabel(r)}`, 'up');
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
    saveOrbit(); // この地点が次のスタート地点になる
    g.overReason = reason;
    g.completed = kind === 'complete';
    g.endTimer = kind === 'complete' ? 2.6 : 1.8;
    Sound.stopBgm();
    if (kind === 'over') {
      // 悲しい終わり：触れた衛星が割れ、ほかの衛星は光を失って地球へ沈み、闇が迫る
      g.shake = 0.35;
      g.overT = 0;
      g.endTimer = 3.6;
      g.flash = 0;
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
    updateOrbit(dt, (state === 'play' && !(g && g.paused)) || state === 'title'); // タイトル画面でも衛星は周回している
    if (!g) return;
    g.fx = g.fx.filter((f) => {
      f.life -= dt;
      f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt;
      if (f.kind === 'star' || f.kind === 'emoji' || f.kind === 'shard') { f.vy += (f.kind === 'shard' ? 120 : 380) * dt; f.vx *= 0.98; }
      if (f.rot !== undefined) f.rot += f.vr * dt;
      if (f.kind === 'mote') {
        f.t += dt;
        if (f.t > 0.22) {
          const tx = W - 90, ty = 44, dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy) || 1;
          f.vx += dx / d * 2600 * dt; f.vy += dy / d * 2600 * dt;
          const damp = Math.pow(0.04, dt); f.vx *= damp; f.vy *= damp;
          if (d < 20) { f.life = 0; g.scorePulse = Math.max(g.scorePulse, f.gold ? 1.2 : 0.8); }
        } else { const damp = Math.pow(0.05, dt); f.vx *= damp; f.vy *= damp; }
      }
      return f.life > 0;
    });
    g.rings = g.rings.filter((r) => { r.life -= dt; r.r = r.max * (1 - r.life / r.maxLife) + 10; return r.life > 0; });
    g.texts = g.texts.filter((x) => { x.life -= dt; x.y -= 45 * dt; return x.life > 0; });
    g.notes = g.notes.filter((n) => (n.life -= dt) > 0);
    if (g.shake > 0) g.shake -= dt;
    if (g.flash > 0) g.flash -= dt;
    if (g.scorePulse > 0) g.scorePulse = Math.max(0, g.scorePulse - dt * 3);

    if (state === 'over') {
      const prev = g.overT;
      g.overT += dt;
      // 0.45秒後に、触れた衛星が砕け散る
      if (prev < 0.45 && g.overT >= 0.45) {
        const hc = g.cards.find((c) => c.hit);
        if (hc) {
          g.cards.splice(g.cards.indexOf(hc), 1);
          for (let k = 0; k < 26; k++) {
            const a = Math.random() * Math.PI * 2, sp = (40 + Math.random() * 160) * hc.s;
            g.fx.push({ kind: 'shard', x: hc.x + Math.cos(a) * hc.R * hc.s * 0.5, y: hc.y + Math.sin(a) * hc.R * hc.s * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
              life: 2.2, max: 2.2, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 6, size: 3 + Math.random() * 7, color: pick(['#5a0f1c', '#8a1a2a', '#2a0a12', '#b02a3a']) });
          }
          g.shake = 0.25;
        }
      }
      // ほかの衛星は光を失い、ゆっくり地球へ沈んでいく
      g.cards.forEach((c) => { if (!c.hit) { c.sinkV = (c.sinkV || 0) + dt * 60; c.sink = (c.sink || 0) + c.sinkV * dt; c.fade = Math.max(0, 1 - g.overT / 2.4); } });
    }
    if (state === 'over' || state === 'complete') {
      if (cont.active) { updateContinue(dt); return; }
      const before = g.endTimer;
      g.endTimer -= dt;
      // ゲームオーバーの演出を見届けたころに「広告を見て続ける」を出す（アプリのみ）
      if (state === 'over' && before > g.endTimer && 3.6 - g.endTimer >= CONT_DELAY && !g.offered) {
        g.offered = true;
        if (maybeOfferContinue()) return;
      }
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
    // コンステレーションの後続機
    for (let i = g.queue.length - 1; i >= 0; i--) {
      if ((g.queue[i].t -= dt) <= 0) { g.cards.push(g.queue[i].c); g.queue.splice(i, 1); }
    }
    g.spawnTimer -= dt;
    if (g.spawnTimer <= 0) {
      spawnWord();
      g.spawnTimer = Math.max(0.5, 1.25 - g.t * 0.0045) * (0.75 + Math.random() * 0.5);
    }
    for (let i = g.cards.length - 1; i >= 0; i--) {
      const c = g.cards[i];
      if (c.passed) c.z -= c.vz * dt * 3; // 通り過ぎた後は速く飛び去る（大きくなりすぎる前に画面の外へ）
      else {
        // 軌道パターンにしたがって進む
        c.p = Math.min(1, c.p + dt / c.T);
        if (c.p < FAR_SHARE) {
          // 遠くの区間：見かけの大きさが一定の速さで大きくなるように近づく
          const k = c.p / FAR_SHARE;
          [c.X, c.Y] = c.path(0);
          c.z = 1 / (1 / Z_START + (1 / Z_FAR - 1 / Z_START) * k);
        } else {
          const q = (c.p - FAR_SHARE) / (1 - FAR_SHARE);
          [c.X, c.Y] = c.path(q);
          c.z = c.p >= 1 ? Z_END : Z_FAR - (Z_FAR - Z_END) * c.zf(q);
        }
      }
      c.spinA += c.spinV * dt;
      placeOrb(c);
      const rr = c.R * c.s;
      const offScreen = c.x < -rr || c.x > W + rr || c.y < (c.passed ? -rr : HUD_H - 14 - rr) || c.y > H + rr;
      // 画面の外へ出たら片づける（手前で消さず、そのまま通り過ぎる）
      if (offScreen || c.z <= 0.04) { g.cards.splice(i, 1); if (c.passed) continue; }
      if (c.passed) continue;
      if (offScreen || c.z <= Z_END) {
        // ここで「通り過ぎた」と決まる。以後はタップできず、そのまま飛び去る
        c.passed = true;
        if (c.type === 'bad') {
          // 悪い言葉は素通りさせて忘れる：星屑になって消える
          g.score += LET_GO_POINTS;
          const ex = Math.min(W - 50, Math.max(50, c.x)), ey = Math.min(H - 30, Math.max(HUD_H + 10, c.y));
          notify(`${t('letGo')} +${LET_GO_POINTS}`, 'letgo');
          for (let k = 0; k < 10; k++) {
            g.fx.push({ kind: 'dust', x: ex, y: ey + (Math.random() - 0.5) * 30, vx: (Math.random() - 0.5) * 30, vy: -10 - Math.random() * 30, life: 1.2, max: 1.2, size: 1 + Math.random() * 1.5 });
          }
          const nr = rankIndex(g.score);
          if (nr > g.rank) { g.rank = nr; notify(`${t('rankUp')}  ${rankLabel(nr)}`, 'up'); sfx.rankUp(); }
        } else {
          g.lives--;
          g.combo = 0;
          sfx.miss();
          g.score = Math.max(0, g.score - MISS_PENALTY);
          notify(`${t('missed')}: ${c.text}  -${MISS_PENALTY}`, 'miss');
          const nr = rankIndex(g.score);
          if (nr < g.rank) {
            g.rank = nr;
            notify(`${t('rankDown')}  ${rankLabel(nr)}`, 'down');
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
  let skyT = START_RANK;
  // ===== 背景：高度400kmの人工衛星から見た地球と宇宙 =====
  const HORIZON_Y = 380; // 画面中央での地平線の高さ（地球を広く見せる）
  let earth = null;
  try { earth = EarthView.create({ viewW: W, viewH: H, altitudeKm: 400, horizonY: HORIZON_Y, hfovDeg: 74, res: 1, imageBase: 'img/', noGL: /[?&]nogl/.test(location.search) }); } catch (e) { earth = null; }

  // ----- 衛星軌道：本物の軌道（高度400km・傾斜角51.6°・約90分で一周）を再現 -----
  // 慣性空間での軌道面（P, Q）を u だけ進め、地球の自転（恒星時）で地球固定座標に直す。
  // スワイプで軌道を変えられ、ゲーム終了時の地点が次のスタート地点になる。
  const ORBIT_SPEED = (Math.PI * 2) / (90 * 60); // rad/秒
  const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    rotZ: (a, th) => [a[0] * Math.cos(th) - a[1] * Math.sin(th), a[0] * Math.sin(th) + a[1] * Math.cos(th), a[2]],
  };
  const gmstNow = () => {
    const d = Date.now() / 86400000 + 2440587.5 - 2451545.0;
    return ((((280.46061837 + 360.98564736629 * d) % 360) + 360) % 360) * Math.PI / 180;
  };
  function latLonVec(latDeg, lonDeg) {
    const la = latDeg * Math.PI / 180, lo = lonDeg * Math.PI / 180;
    return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  }
  // 地球固定座標の真下の点と進行方向から、慣性空間の軌道をつくる
  function orbitFrom(nadirE, headingE) {
    const gm = gmstNow();
    return { P: v3.norm(v3.rotZ(nadirE, gm)), Q: v3.norm(v3.rotZ(headingE, gm)), u: 0, vTurn: 0, vAdv: 0 };
  }
  function defaultOrbit() {
    // 日本の上空、国際宇宙ステーションと同じ傾斜角51.6°で北東へ向かう
    const lat = 35.7, lon = 139.7, inc = 51.6 * Math.PI / 180;
    const n = latLonVec(lat, lon);
    const east = [-Math.sin(lon * Math.PI / 180), Math.cos(lon * Math.PI / 180), 0];
    const north = v3.cross(n, east);
    const az = Math.asin(Math.min(1, Math.cos(inc) / Math.cos(lat * Math.PI / 180)));
    return orbitFrom(n, v3.add(v3.mul(north, Math.cos(az)), v3.mul(east, Math.sin(az))));
  }
  let orbit = (() => {
    try {
      const o = JSON.parse(localStorage.getItem(SK + 'orbit2'));
      if (o && Array.isArray(o.n) && Array.isArray(o.h)) return orbitFrom(o.n, o.h);
    } catch (e) { /* 初回 */ }
    return defaultOrbit();
  })();
  // 現在の真下の点・進行方向・右方向（地球固定座標）
  function orbitFrame() {
    const gm = gmstNow();
    const c = Math.cos(orbit.u), s = Math.sin(orbit.u);
    const ni = v3.add(v3.mul(orbit.P, c), v3.mul(orbit.Q, s));
    const hi = v3.add(v3.mul(orbit.P, -s), v3.mul(orbit.Q, c));
    const n = v3.norm(v3.rotZ(ni, -gm)), h = v3.norm(v3.rotZ(hi, -gm));
    return { n, h, r: v3.cross(h, n) };
  }
  function saveOrbit() {
    const f = orbitFrame();
    localStorage.setItem(SK + 'orbit2', JSON.stringify({ n: f.n, h: f.h }));
    orbit = orbitFrom(f.n, f.h);
  }
  // 進行方向を変える（スワイプ左右）
  function turnOrbit(phi) {
    const c = Math.cos(orbit.u), s = Math.sin(orbit.u);
    const ni = v3.add(v3.mul(orbit.P, c), v3.mul(orbit.Q, s));
    const hi = v3.add(v3.mul(orbit.P, -s), v3.mul(orbit.Q, c));
    const ri = v3.cross(hi, ni);
    orbit.P = ni;
    orbit.Q = v3.norm(v3.add(v3.mul(hi, Math.cos(phi)), v3.mul(ri, Math.sin(phi))));
    orbit.u = 0;
  }
  function updateOrbit(dt, moving) {
    if (moving) orbit.u += ORBIT_SPEED * dt;
    if (!drag.active) {
      if (Math.abs(orbit.vTurn) > 1e-4) turnOrbit(orbit.vTurn * dt);
      orbit.u += orbit.vAdv * dt;
      const k = Math.exp(-dt * 2.2);
      orbit.vTurn *= k; orbit.vAdv *= k;
      // 見上げる角度も、離したあと少し流れて止まる
      view.look = Math.max(LOOK_MIN, Math.min(LOOK_MAX, view.look + view.vLook * dt));
      view.vLook *= Math.exp(-dt * 4);
      // プレイ中は、しばらく触らなければ衛星がやってくる地平線へ視線を戻す
      view.idle += dt;
      if (state === 'play' && view.idle > 1.5) view.look *= Math.exp(-dt * 1.6);
    }
    if (earth && earth.setLook) earth.setLook(view.look);
  }
  function orbitPosition(f) {
    const lat = Math.asin(f.n[2]) * 180 / Math.PI, lon = Math.atan2(f.n[1], f.n[0]) * 180 / Math.PI;
    return `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}  ALT 400km`;
  }
  const toLocal = (v, f) => [v3.dot(v, f.r), v3.dot(v, f.n), v3.dot(v, f.h)];

  // ----- 月（満ち欠けつき）-----
  const moonCanvas = document.createElement('canvas');
  const MOON_PX = 64;
  moonCanvas.width = moonCanvas.height = MOON_PX;
  const moonTex = (() => {
    // 海（暗い模様）とクレーター
    const a = new Float32Array(MOON_PX * MOON_PX);
    const blobs = [[-0.25, -0.2, 0.32], [0.2, -0.3, 0.22], [0.1, 0.15, 0.28], [-0.35, 0.3, 0.18], [0.35, 0.1, 0.15]];
    for (let y = 0; y < MOON_PX; y++) {
      for (let x = 0; x < MOON_PX; x++) {
        const u = (x + 0.5) / MOON_PX * 2 - 1, v = (y + 0.5) / MOON_PX * 2 - 1;
        let m = 0;
        blobs.forEach(([bx, by, br]) => { const d = Math.hypot(u - bx, v - by) / br; if (d < 1) m = Math.max(m, (1 - d * d) * 0.45); });
        a[y * MOON_PX + x] = 1 - m + (Math.sin(u * 37) * Math.sin(v * 41)) * 0.03;
      }
    }
    return a;
  })();
  let moonKey = '';
  function renderMoon(sunCam) {
    const key = sunCam.map((v) => v.toFixed(2)).join();
    if (key === moonKey) return;
    moonKey = key;
    const mc = moonCanvas.getContext('2d');
    const img = mc.createImageData(MOON_PX, MOON_PX);
    for (let y = 0; y < MOON_PX; y++) {
      for (let x = 0; x < MOON_PX; x++) {
        const u = (x + 0.5) / MOON_PX * 2 - 1, v = -((y + 0.5) / MOON_PX * 2 - 1);
        const d2 = u * u + v * v, o = (y * MOON_PX + x) * 4;
        if (d2 > 1) { img.data[o + 3] = 0; continue; }
        const nz = -Math.sqrt(1 - d2); // カメラの方を向く面
        const l = Math.max(0, u * sunCam[0] + v * sunCam[1] + nz * sunCam[2]);
        const b = (0.05 + 0.95 * Math.pow(l, 0.8)) * moonTex[y * MOON_PX + x] * 235;
        img.data[o] = b; img.data[o + 1] = b * 0.98; img.data[o + 2] = b * 0.93;
        img.data[o + 3] = 255 * Math.min(1, (1 - Math.sqrt(d2)) * MOON_PX / 2);
      }
    }
    mc.putImageData(img, 0, 0);
  }

  // ----- 本物の星空 -----
  // 恒星は実際の赤経・赤緯から、今の時刻と衛星の位置・向きで見える方向を計算して描く。
  // 宇宙では大気がないので星はまたたかない。
  const SKY = (() => {
    const raw = atob(window.STAR_DATA || ''), n = (raw.length / 6) | 0, dv = new DataView(new ArrayBuffer(raw.length));
    for (let i = 0; i < raw.length; i++) dv.setUint8(i, raw.charCodeAt(i));
    const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n), rad = new Float32Array(n), alpha = new Float32Array(n), bin = new Uint8Array(n);
    // 色指数 B-V → 星の色（青白い星から赤い星まで）
    const COLORS = ['#a9bfff', '#cad7ff', '#f2f3ff', '#fff3e6', '#ffe2bf', '#ffcc94'];
    for (let i = 0; i < n; i++) {
      const ra = dv.getUint16(i * 6, true) / 65535 * Math.PI * 2, dec = dv.getInt16(i * 6 + 2, true) / 32767 * Math.PI / 2;
      const mag = dv.getUint8(i * 6 + 4) / 30 - 1.5, bv = dv.getUint8(i * 6 + 5) / 100 - 0.5;
      x[i] = Math.cos(dec) * Math.cos(ra); y[i] = Math.cos(dec) * Math.sin(ra); z[i] = Math.sin(dec);
      rad[i] = Math.max(0.42, 1.45 - 0.19 * mag);
      alpha[i] = Math.min(1, Math.max(0.16, 0.2 + (6.2 - mag) * 0.16));
      bin[i] = bv < 0 ? 0 : bv < 0.3 ? 1 : bv < 0.6 ? 2 : bv < 0.9 ? 3 : bv < 1.3 ? 4 : 5;
    }
    // 明るい星のにじみ
    const glow = document.createElement('canvas');
    glow.width = glow.height = 32;
    const gc = glow.getContext('2d'), gg = gc.createRadialGradient(16, 16, 0, 16, 16, 16);
    gg.addColorStop(0, 'rgba(255,255,255,.55)'); gg.addColorStop(0.25, 'rgba(255,255,255,.12)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
    gc.fillStyle = gg; gc.fillRect(0, 0, 32, 32);
    // 天の川の明るさ地図（赤経・赤緯の正距円筒図）
    const mw = { data: null, w: 0, h: 0 };
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const cx = c.getContext('2d'); cx.drawImage(im, 0, 0);
      const d = cx.getImageData(0, 0, c.width, c.height).data, a = new Uint8Array(c.width * c.height);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4];
      Object.assign(mw, { data: a, w: c.width, h: c.height });
    };
    im.src = 'img/milkyway.png';
    const MW_W = 72, MW_H = 108;
    const mwCanvas = document.createElement('canvas');
    mwCanvas.width = MW_W; mwCanvas.height = MW_H;
    const mwCtx = mwCanvas.getContext('2d'), mwImg = mwCtx.createImageData(MW_W, MW_H);
    // 星座線：折れ線ごとの点（赤道座標の単位ベクトル）
    const lines = [];
    const lr = atob(window.CONST_LINES || ''), lv = new DataView(new ArrayBuffer(lr.length));
    for (let i = 0; i < lr.length; i++) lv.setUint8(i, lr.charCodeAt(i));
    for (let o = 0; o + 2 <= lr.length;) {
      const m = lv.getUint16(o, true); o += 2;
      const pts = [];
      for (let j = 0; j < m; j++, o += 4) {
        const ra = lv.getUint16(o, true) / 65535 * Math.PI * 2, dec = lv.getInt16(o + 2, true) / 32767 * Math.PI / 2;
        pts.push([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]);
      }
      lines.push(pts);
    }
    return { lines, n, x, y, z, rad, alpha, bin, COLORS, glow, mw, MW_W, MW_H, mwCanvas, mwCtx, mwImg, mwAt: -1, mwKey: '' };
  })();
  function drawSky(f, dayK) {
    if (!earth) return;
    // 局所座標（右・上・前）の各軸を、星の座標（赤道座標）で表す
    const gm = gmstNow();
    const R = v3.rotZ(f.r, gm), N = v3.rotZ(f.n, gm), Hh = v3.rotZ(f.h, gm);
    // 天の川：小さな画像に描いてから引き伸ばす（ぼんやり広がる光）
    const now = performance.now();
    if (SKY.mw.data && earth.unproject && (now - SKY.mwAt > 120 || Math.abs(SKY.mwDay - dayK) > 0.02)) {
      SKY.mwAt = now; SKY.mwDay = dayK;
      const { data, w, h } = SKY.mw, px = SKY.mwImg.data, hz = earth.horizonAt(W / 2) + 40;
      for (let j = 0; j < SKY.MW_H; j++) {
        const sy = (j + 0.5) / SKY.MW_H * H;
        for (let i = 0; i < SKY.MW_W; i++) {
          const o = (j * SKY.MW_W + i) * 4;
          if (sy > hz) { px[o + 3] = 0; continue; }
          const d = earth.unproject((i + 0.5) / SKY.MW_W * W, sy);
          const ex = d[0] * R[0] + d[1] * N[0] + d[2] * Hh[0], ey = d[0] * R[1] + d[1] * N[1] + d[2] * Hh[1], ez = d[0] * R[2] + d[1] * N[2] + d[2] * Hh[2];
          let u = Math.atan2(ey, ex) / (Math.PI * 2); if (u < 0) u += 1;
          const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, ez))) / Math.PI;
          const fx = u * w - 0.5, fy = Math.min(h - 1.001, Math.max(0, v * h - 0.5));
          const x0 = ((Math.floor(fx) % w) + w) % w, x1 = (x0 + 1) % w, y0 = Math.floor(fy), tx = fx - Math.floor(fx), ty = fy - y0;
          const a = data[y0 * w + x0] * (1 - tx) + data[y0 * w + x1] * tx, b = data[(y0 + 1) * w + x0] * (1 - tx) + data[(y0 + 1) * w + x1] * tx;
          const I = (a + (b - a) * ty) / 255;
          px[o] = 200 + 40 * I; px[o + 1] = 205 + 30 * I; px[o + 2] = 235;
          px[o + 3] = Math.min(255, I * 105 * (1 - (1 - dayK) / 0.55 * 0.88)); // 昼側では天の川はほとんど見えない
        }
      }
      SKY.mwCtx.putImageData(SKY.mwImg, 0, 0);
    }
    if (SKY.mw.data) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(SKY.mwCanvas, 0, 0, W, H);
    }
    // 星座線（うすく。星のそばは少しあけて、星を邪魔しない）
    const cp = earth.project, occ = earth.occluded, bright = [];
    const toL = (v) => [v[0] * R[0] + v[1] * R[1] + v[2] * R[2], v[0] * N[0] + v[1] * N[1] + v[2] * N[2], v[0] * Hh[0] + v[1] * Hh[1] + v[2] * Hh[2]];
    ctx.strokeStyle = `rgba(150,180,255,${(0.2 * dayK * dayK).toFixed(3)})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (const pts of SKY.lines) {
      let prev = null;
      for (const v of pts) {
        const l = toL(v), q = occ(l) ? null : cp(l);
        if (q && prev) {
          const dx = q.x - prev.x, dy = q.y - prev.y, d = Math.hypot(dx, dy), gap = 5;
          if (d > gap * 2.5 && d < W * 1.5) {
            const ux = dx / d * gap, uy = dy / d * gap;
            ctx.moveTo(prev.x + ux, prev.y + uy); ctx.lineTo(q.x - ux, q.y - uy);
          }
        }
        prev = q;
      }
    }
    ctx.stroke();
    // 恒星
    for (let b = 0; b < SKY.COLORS.length; b++) {
      ctx.fillStyle = SKY.COLORS[b];
      for (let i = 0; i < SKY.n; i++) {
        if (SKY.bin[i] !== b) continue;
        const sx = SKY.x[i], sy = SKY.y[i], sz = SKY.z[i];
        const l = [sx * R[0] + sy * R[1] + sz * R[2], sx * N[0] + sy * N[1] + sz * N[2], sx * Hh[0] + sy * Hh[1] + sz * Hh[2]];
        const p = cp(l);
        if (!p || p.x < -4 || p.x > W + 4 || p.y < -4 || p.y > H) continue;
        if (occ(l)) continue;
        const a = SKY.alpha[i] * (dayK < 1 ? (i < 60 ? 0.8 : dayK * dayK) : 1);
        if (a < 0.03) continue;
        const r = SKY.rad[i];
        ctx.globalAlpha = a;
        if (r > 0.8) { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        if (i < 40) bright.push(p.x, p.y, r * 6, a);
      }
    }
    for (let k = 0; k < bright.length; k += 4) {
      ctx.globalAlpha = bright[k + 3];
      ctx.drawImage(SKY.glow, bright[k] - bright[k + 2], bright[k + 1] - bright[k + 2], bright[k + 2] * 2, bright[k + 2] * 2);
    }
    ctx.globalAlpha = 1;
  }

  let earthCost = 0, astro = null, astroAt = 0, lastFrame = null, slowT = 0, frameDt = 1 / 60;
  const FIXED_RES = /[?&]fixres/.test(location.search); // 確認用：解像度を固定
  function drawBackground(time) {
    const score = g ? g.score : RANK_MIN[START_RANK];
    const r = rankIndex(score);
    const target = r < RANK_MIN.length - 1 ? r + (score - RANK_MIN[r]) / (RANK_MIN[r + 1] - RANK_MIN[r]) : RANK_MIN.length - 1;
    skyT += (target - skyT) * 0.05;
    const luck = Math.min(1, Math.max(0, skyT / 7)); // 運気が高いほど大気の光が強くなる

    // 太陽と月の位置（現在時刻）
    const now = Date.now();
    if (!astro || now - astroAt > 1000) { astro = Astro.at(new Date(now)); astroAt = now; }
    const f = orbitFrame();
    const sunL = toLocal(astro.sun, f), moonL = toLocal(astro.moon, f);

    // 宇宙空間
    ctx.fillStyle = '#01020a';
    ctx.fillRect(0, 0, W, H);
    // 本物の星空（天の川と恒星）。昼側では明るさに目がなれて暗い星は見えにくくなる
    const dayK = 1 - 0.55 * Math.min(1, Math.max(0, (sunL[1] + 0.25) / 0.3)); // 真下が昼なら星は暗く
    drawSky(f, dayK);

    // 月
    const mp = earth && earth.project(moonL);
    if (mp && mp.y < H) {
      const sunCam = sunL;
      // 月面の座標系（右, 上, 手前）で太陽の向きを表す
      const mdir = v3.norm(moonL);
      const right = v3.norm(v3.cross([0, 1, 0], mdir).map((v) => -v));
      const up = v3.cross(mdir, right);
      renderMoon([v3.dot(sunCam, right), v3.dot(sunCam, up), -v3.dot(sunCam, mdir)]);
      const mr = 15;
      const mg = ctx.createRadialGradient(mp.x, mp.y, mr, mp.x, mp.y, mr * 3);
      mg.addColorStop(0, `rgba(220,225,255,${0.12 * astro.phase + 0.03})`);
      mg.addColorStop(1, 'rgba(220,225,255,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(mp.x, mp.y, mr * 3, 0, Math.PI * 2); ctx.fill();
      ctx.drawImage(moonCanvas, mp.x - mr, mp.y - mr, mr * 2, mr * 2);
    }

    // 太陽（地球の向こうにあるときは地球に隠れる）
    const sp = earth && earth.project(sunL);
    if (sp) drawSun(sp, 1, time);

    // 地球（陸地・海・雲・夜景・大気）
    if (earth) {
      const t0 = performance.now();
      earth.draw(ctx, { nadir: f.n, heading: f.h, sun: sunL, time, glow: 0.75 + luck * 0.6, moon: Math.sin(astro.phase * Math.PI / 2) ** 2 * (moonL[1] > -0.2 ? 1 : 0.4) });
      earthCost = earthCost * 0.95 + (performance.now() - t0) * 0.05;
      if (!FIXED_RES) {
        if (earth.gpu) {
          // GPUで描くときは、実際の1コマの間隔で判断（重い端末だけ解像度を下げる）
          slowT = frameDt > 1 / 40 ? slowT + frameDt : Math.max(0, slowT - frameDt * 0.5);
          if (slowT > 3 && earth.res > 0.6) { earth.setRes(earth.res > 0.8 ? 0.75 : 0.6); slowT = 0; }
        } else if (earthCost > 14 && earth.res > 0.5) { earth.setRes(earth.res > 0.75 ? 0.75 : 0.5); earthCost = 0; }
      }
      // 地平線から昇る太陽のまぶしさ（軌道上の日の出）
      if (sp && !earth.occluded(sunL)) {
        const hy = earth.horizonAt(sp.x);
        if (sp.y < hy && hy - sp.y < 120) drawSun(sp, 1 - (hy - sp.y) / 120, time, true);
      }
    } else {
      ctx.fillStyle = '#123a7a';
      ctx.fillRect(0, HORIZON_Y, W, H - HORIZON_Y);
    }
    return f;
  }
  function drawSun(p, k, time, flareOnly) {
    ctx.save();
    if (!flareOnly) {
      const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 220);
      glow.addColorStop(0, 'rgba(255,255,245,1)');
      glow.addColorStop(0.08, 'rgba(255,245,210,.7)');
      glow.addColorStop(0.3, 'rgba(255,210,140,.15)');
      glow.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - 220, p.y - 220, 440, 440);
      ctx.fillStyle = '#fffef6';
      ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, Math.PI * 2); ctx.fill();
    }
    // 光の筋
    ctx.translate(p.x, p.y);
    ctx.rotate(time * 0.03);
    ctx.globalAlpha = (flareOnly ? 0.55 : 0.3) * k;
    ctx.fillStyle = '#fff6d8';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      const len = i % 2 ? 120 : 260;
      ctx.beginPath(); ctx.moveTo(0, -2.5); ctx.lineTo(len, 0); ctx.lineTo(0, 2.5); ctx.closePath(); ctx.fill();
    }
    if (flareOnly) {
      ctx.globalAlpha = 0.6 * k;
      const fl = ctx.createRadialGradient(0, 0, 0, 0, 0, 90);
      fl.addColorStop(0, 'rgba(255,240,200,1)'); fl.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = fl;
      ctx.beginPath(); ctx.arc(0, 0, 90, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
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

  // ガラス玉を描く
  function drawWord(c, time, alpha = 1, extraScale = 1) {
    const o = c.orb;
    ctx.save();
    // 遠くに現れるときは、ふっと浮かび上がる
    const appear = c.p === undefined || c.passed ? 1 : Math.min(1, c.p / 0.05);
    ctx.globalAlpha = alpha * appear * (c.fade === undefined ? 1 : c.fade);
    ctx.translate(c.x, c.y + (c.sink || 0));
    ctx.scale(extraScale * c.s, extraScale * c.s);
    ctx.rotate(Math.sin(time * 0.8 + c.spin * 10) * 0.06); // ふわりと揺れる
    // 玉は自転していて、球面に貼られた言葉が表面を回っていく
    GlassOrb.draw(ctx, o, c.spinA);
    if (c.fade !== undefined) {
      // 光を失って暗くなる
      ctx.fillStyle = `rgba(8,6,20,${0.75 * (1 - c.fade)})`;
      ctx.beginPath(); ctx.arc(0, 0, o.R, 0, Math.PI * 2); ctx.fill();
    }
    if (c.hit) {
      // 悪い言葉に触れた：ひびが入って赤く光る
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(255,40,60,.45)';
      ctx.beginPath(); ctx.arc(0, 0, c.R, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(255,230,230,.9)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05 + 0.3;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * c.R * 0.5, Math.sin(a) * c.R * 0.5);
        ctx.lineTo(Math.cos(a + 0.25) * c.R * 0.95, Math.sin(a + 0.25) * c.R * 0.95);
      }
      ctx.stroke();
    }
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
    if (g.scorePulse > 0) {
      const k = g.scorePulse;
      ctx.save();
      ctx.translate(W - 60, 52);
      ctx.scale(1 + 0.18 * Math.min(1, k), 1 + 0.18 * Math.min(1, k));
      ctx.shadowColor = 'rgba(255,226,122,.9)'; ctx.shadowBlur = 14 * Math.min(1, k);
      ctx.fillStyle = k > 0.05 ? '#fff3b0' : '#fff';
      ctx.fillText(g.score, 0, 0);
      ctx.restore();
    } else ctx.fillText(g.score, W - 60, 52);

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

    // 衛星の現在地
    // 衛星の位置は一番下に小さく（コンボの表示と重ならないように）
    ctx.textAlign = 'left'; ctx.font = FONT(9); ctx.fillStyle = 'rgba(200,225,255,.6)';
    if (lastFrame) ctx.fillText(`🛰 ${orbitPosition(lastFrame)}`, 10, H - 5);

    // 3分間の進行バー
    ctx.fillStyle = 'rgba(255,255,255,.15)';
    ctx.fillRect(0, HUD_H - 16, W, 2);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(0, HUD_H - 16, W * (g.t / GAME_TIME), 2);

    if (g.combo >= 3) {
      ctx.textAlign = 'center';
      ctx.font = FONT(18); ctx.fillStyle = '#ffe27a';
      const mult = comboMult();
      ctx.fillText(`${t('combo', { n: g.combo })}${mult > 1 ? `  ×${mult}` : ''}`, W / 2, H - 22);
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
    // 光の演出（加算合成で明るく）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    g.fx.forEach((f) => {
      const k = f.life / f.max; // 1→0
      if (f.kind === 'beam') {
        // 天から差す光の柱
        const a = Math.min(1, (1 - k) / 0.12) * Math.pow(k, 0.7);
        const w = f.w * (0.55 + 0.45 * k);
        const gr = ctx.createLinearGradient(f.x - w, 0, f.x + w, 0);
        const col = f.gold ? '255,226,140' : '255,246,210';
        gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(0.35, `rgba(${col},${0.35 * a})`);
        gr.addColorStop(0.5, `rgba(255,255,255,${0.9 * a})`); gr.addColorStop(0.65, `rgba(${col},${0.35 * a})`); gr.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = gr;
        ctx.fillRect(f.x - w, 0, w * 2, f.y + w * 0.4);
        // 柱の上から下へ流れる光
        const vg = ctx.createLinearGradient(0, 0, 0, f.y);
        vg.addColorStop(0, `rgba(${col},0)`); vg.addColorStop(1, `rgba(255,255,255,${0.35 * a})`);
        ctx.fillStyle = vg; ctx.fillRect(f.x - w * 0.25, 0, w * 0.5, f.y);
      } else if (f.kind === 'flare') {
        const rr = f.r * (0.5 + 0.7 * (1 - k));
        const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rr);
        gr.addColorStop(0, `rgba(255,255,255,${0.95 * k})`);
        gr.addColorStop(0.25, f.gold ? `rgba(255,220,120,${0.6 * k})` : `rgba(255,240,200,${0.5 * k})`);
        gr.addColorStop(1, 'rgba(255,220,150,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.fill();
      } else if (f.kind === 'rays') {
        // 回りながら広がる光の筋
        const a = Math.min(1, (1 - k) / 0.15) * k, len = f.r * (0.6 + 0.4 * (1 - k));
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
        const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, len);
        gr.addColorStop(0, `rgba(255,255,255,${0.8 * a})`); gr.addColorStop(1, f.gold ? 'rgba(255,200,80,0)' : 'rgba(255,240,200,0)');
        ctx.fillStyle = gr;
        const n = f.gold ? 16 : 12;
        for (let j = 0; j < n; j++) {
          const w = (j % 2 ? 0.05 : 0.09);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, len * (j % 2 ? 0.7 : 1), -w, w); ctx.closePath(); ctx.fill();
          ctx.rotate(Math.PI * 2 / n);
        }
        ctx.restore();
      } else if (f.kind === 'mote') {
        const rr = f.size * 3;
        const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rr);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, f.gold ? 'rgba(255,215,100,.8)' : 'rgba(255,240,190,.7)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.fill();
        // 光の尾
        ctx.strokeStyle = f.gold ? 'rgba(255,215,100,.5)' : 'rgba(255,245,210,.45)'; ctx.lineWidth = f.size * 0.9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x - f.vx * 0.04, f.y - f.vy * 0.04); ctx.stroke();
      }
    });
    ctx.restore();
    g.fx.forEach((f) => {
      if (f.kind === 'beam' || f.kind === 'flare' || f.kind === 'rays' || f.kind === 'mote') return;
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
      } else if (f.kind === 'shard') {
        ctx.fillStyle = f.color; ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(0, -f.size); ctx.lineTo(f.size * 0.6, f.size * 0.5); ctx.lineTo(-f.size * 0.5, f.size * 0.7); ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else if (f.kind === 'dust') {
        ctx.fillStyle = 'rgba(210,220,255,1)';
        ctx.beginPath(); ctx.arc(0, 0, f.size, 0, Math.PI * 2); ctx.fill();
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

  // ===== 画面下の知らせ（運気低下・運気上昇・コンボ・見逃し など） =====
  // ゲーム画面の真ん中をふさがないよう、下の端に小さく出す
  const NOTE_STYLE = {
    down: { bg: 'rgba(40,40,90,.78)', fg: '#d6d8ff', dot: '#8f95ff' },
    miss: { bg: 'rgba(40,40,90,.7)', fg: '#c9ccff', dot: '#8f95ff' },
    up: { bg: 'rgba(120,70,10,.75)', fg: '#ffe9a8', dot: '#ffc94d' },
    combo: { bg: 'rgba(90,40,110,.72)', fg: '#ffe0ff', dot: '#ff9be0' },
    letgo: { bg: 'rgba(20,30,60,.6)', fg: '#c8d6ff', dot: '#a9c1ff' },
  };
  function notify(text, kind) {
    const life = kind === 'letgo' ? 1.2 : kind === 'up' || kind === 'down' ? 2 : 1.6;
    g.notes.push({ text, kind, life, max: life });
    if (g.notes.length > 3) g.notes.shift();
  }
  function drawNotes() {
    let y = H - 56;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = g.notes.length - 1; i >= 0; i--) {
      const n = g.notes[i], st = NOTE_STYLE[n.kind] || NOTE_STYLE.miss;
      const age = n.max - n.life;
      const a = Math.min(1, age / 0.15, n.life / 0.35);
      const sz = fitFont(n.text, W - 80, 15, 11, SANS);
      const tw = ctx.measureText(n.text).width, bw = tw + 34, bh = 26;
      const yy = y + (1 - Math.min(1, age / 0.15)) * 8;
      ctx.globalAlpha = a;
      ctx.fillStyle = st.bg;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(W / 2 - bw / 2, yy - bh / 2, bw, bh, bh / 2); else ctx.rect(W / 2 - bw / 2, yy - bh / 2, bw, bh); ctx.fill();
      ctx.fillStyle = st.dot;
      ctx.beginPath(); ctx.arc(W / 2 - bw / 2 + 13, yy, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.font = `bold ${sz}px ${SANS}`; ctx.fillStyle = st.fg;
      ctx.fillText(n.text, W / 2 + 6, yy + 1);
      y -= bh + 6;
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function draw(time) {
    ctx.save();
    if (g && g.shake > 0) ctx.translate((Math.random() - 0.5) * 14 * g.shake, (Math.random() - 0.5) * 14 * g.shake);
    lastFrame = drawBackground(time);
    if (g && state !== 'title' && state !== 'result') {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, HUD_H - 14, W, H); ctx.clip(); // HUDの下から出てくる
      g.cards.sort((a, b) => b.z - a.z); // 遠いものから描く
      g.cards.forEach((c) => { if (!c.passed) drawWord(c, time); });
      ctx.restore();
      drawFx(time);
      drawHUD();
      g.cards.forEach((c) => { if (c.passed) drawWord(c, time); }); // そばを通り過ぎていく衛星は一番手前
      if (g.flash > 0) {
        ctx.fillStyle = `rgba(255,240,180,${g.flash})`;
        ctx.fillRect(0, 0, W, H);
      }
      drawNotes();
      if (state === 'over') {
        const T = g.overT || 0, k = Math.min(1, T / 2.2);
        if (T < 0.35) { ctx.fillStyle = `rgba(200,20,40,${0.35 * (1 - T / 0.35)})`; ctx.fillRect(0, 0, W, H); }
        ctx.fillStyle = `rgba(10,0,8,${0.5 * k})`;
        ctx.fillRect(0, 0, W, H);
        const vg = ctx.createRadialGradient(W / 2, H / 2, W * (0.95 - 0.75 * k), W / 2, H / 2, W * 1.15);
        vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(4,0,6,${0.95 * k})`);
        ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
        const ta = Math.max(0, Math.min(1, (T - 0.9) / 1.0)), ra = Math.max(0, Math.min(1, (T - 1.5) / 1.0));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.globalAlpha = ta;
        ctx.font = `bold 38px ${SANS}`;
        ctx.shadowColor = 'rgba(180,20,40,.8)'; ctx.shadowBlur = 18;
        ctx.fillStyle = '#e9a3ab';
        ctx.fillText(t('gameOver'), W / 2, H / 2 - 30 + (1 - ta) * 12);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = ra;
        ctx.font = FONT(17); ctx.fillStyle = '#d8c8cc';
        ctx.fillText(g.overReason, W / 2, H / 2 + 22);
        ctx.globalAlpha = 1;
      }
      if (state === 'complete') {
        const done = true;
        ctx.fillStyle = 'rgba(255,220,120,.25)';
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
      if (g.paused && state === 'play' && !NATIVE) {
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
    frameDt = (now - last) / 1000;
    last = now;
    update(dt);
    draw(now / 1000);
    updateBanner();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  document.addEventListener('visibilitychange', () => {
    if (NATIVE) {
      // アプリ：裏に回ったらポーズ画面にして音を止める（戻ってきたら「再開」で続ける）
      if (document.hidden) {
        if (g && state === 'play') pauseGame();
        Sound.suspend();
      } else if (!Ads.showing) Sound.resume();
      return;
    }
    if (g && state === 'play') {
      g.paused = document.hidden;
      if (document.hidden) Sound.stopBgm(); else Sound.startBgm();
    } else if (state !== 'over' && state !== 'complete') {
      if (document.hidden) Sound.stopBgm(); else if (Sound.state !== 'none') Sound.startBgm();
    }
  });

  // ===== 画面遷移 =====
  function refreshTitle() {
    $('titleBest').textContent = store.best;
    $('titleVirtue').textContent = store.virtue;
    $('titleLevel').textContent = levelOf(store.virtue);
    $('titleCards').textContent = `${store.cards.count}/${LUCKY_CARDS.total}`;
    $('howtoLink').href = `howto.html?lang=${encodeURIComponent(I18N.lang)}`;
    $('privacyLink').href = t('privacyUrl');
    // web-only:start  Google Play のページを今の言語で開く
    for (const id of ['playLinkTitle', 'playLinkResult']) {
      const a = $(id);
      if (a) a.href = `https://play.google.com/store/apps/details?id=jp.techgym.fortune&hl=${encodeURIComponent(I18N.lang)}`;
    }
    // web-only:end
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
    if (g.continues) {
      $('stats').textContent += `\n${t('retries', { n: g.continues })}`;
      lastShare += ` (${t('retries', { n: g.continues })})`;
    }
    if (g.completed) {
      const gain = 1; // クリア1回につき徳+1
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
      setTimeout(() => { if (state === 'result' && !document.hidden) Sound.startBgm(); }, 1200);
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
    // web-only:start
    $('saveCard').href = url;
    $('saveCard').download = cardName(num);
    // web-only:end
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.add('hidden'), 2000);
  }
  // ===== シェア =====
  const shareUrl = () => SHARE_URL;
  // 共有文には全言語で #techgym を付ける（X は hashtags パラメータで付けるので、本文には付けない）
  const TAG = 'techgym';
  const withTag = (text) => `${text} #${TAG}`;
  function openShare(u) { window.open(u, '_blank', 'noopener,width=600,height=500'); }
  $('shareBtn').addEventListener('click', async () => {
    const nativeShare = plugin('Share');
    if (nativeShare) {
      try { await nativeShare.share({ title: t('appTitle'), text: withTag(lastShare), url: shareUrl(), dialogTitle: t('share') }); } catch (e) { /* キャンセル */ }
      return;
    }
    if (navigator.share) {
      try { await navigator.share({ title: t('appTitle'), text: withTag(lastShare), url: shareUrl() }); } catch (e) { /* キャンセル */ }
    } else copyResult();
  });
  // web-only:start
  $('shareX').addEventListener('click', () => openShare(`https://twitter.com/intent/tweet?text=${encodeURIComponent(lastShare)}&url=${encodeURIComponent(shareUrl())}&hashtags=${encodeURIComponent(`運気を上げる,${TAG}`)}`));
  $('shareLine').addEventListener('click', () => openShare(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl())}&text=${encodeURIComponent(withTag(lastShare))}`));
  $('shareFb').addEventListener('click', () => openShare(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl())}`));
  $('copyBtn').addEventListener('click', copyResult);
  // web-only:end
  async function copyResult() {
    try { await navigator.clipboard.writeText(`${withTag(lastShare)}\n${shareUrl()}`); toast(t('copied')); } catch (e) { toast(t('copyFailed')); }
  }
  // カード画像そのものをシェア。アプリでは画像を一時ファイルにして Android の共有メニューを出す（保存先も選べる）
  async function shareImage(url, name, text) {
    try {
      const fsys = plugin('Filesystem'), nativeShare = plugin('Share');
      if (fsys && nativeShare) {
        const r = await fsys.writeFile({ path: name, data: url.split(',')[1], directory: 'CACHE' });
        await nativeShare.share({ title: t('appTitle'), text, files: [r.uri], dialogTitle: t('shareCard') });
        return;
      }
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: t('appTitle'), text });
      } else {
        const a = document.createElement('a'); a.href = url; a.download = name; a.click();
      }
    } catch (e) { /* キャンセル */ }
  }
  const cardName = (n) => `lucky-card-${String(n).padStart(2, '0')}.png`;
  $('shareCardBtn').addEventListener('click', () => shareImage($('cardImg').src, cardName(shownCard), `${withTag(lastShare)} ${shareUrl()}`));

  // ===== コレクション（集めたラッキーカード）=====
  const collEl = $('collection');
  const cardOpts = () => ({ blessing: t('charmBlessing'), appTitle: t('appTitle'), date: '', dir: I18N.pack.dir });
  const collCache = {};
  function cardUrl(num) {
    const key = `${I18N.lang}:${num}`;
    if (!collCache[key]) collCache[key] = LUCKY_CARDS.render(num, { ...cardOpts(), title: I18N.pack.cards[num - 1] });
    return collCache[key];
  }
  function openCollection() {
    if (state !== 'title') return;
    const owned = Math.min(store.cards.count, LUCKY_CARDS.total), grid = $('collGrid');
    $('collCount').textContent = `${owned}/${LUCKY_CARDS.total}`;
    grid.textContent = '';
    for (let n = 1; n <= LUCKY_CARDS.total; n++) {
      const b = document.createElement('button');
      b.className = 'coll-slot' + (n <= owned ? ' owned' : '');
      if (n <= owned) {
        const im = document.createElement('img');
        im.alt = I18N.pack.cards[n - 1];
        b.appendChild(im);
        b.addEventListener('click', () => viewCard(n));
        // 一度に全部描くと重いので、少しずつ描く
        setTimeout(() => { im.src = cardUrl(n); }, n * 30);
      } else {
        b.textContent = String(n);
        b.disabled = true;
      }
      grid.appendChild(b);
    }
    $('collView').classList.add('hidden');
    titleEl.classList.add('hidden');
    collEl.classList.remove('hidden');
    collEl.scrollTop = 0;
  }
  let collShown = 1;
  $('collShare').addEventListener('click', () => shareImage(cardUrl(collShown), cardName(collShown), `${withTag(t('appTitle'))} ${shareUrl()}`));
  function viewCard(n) {
    const url = cardUrl(n);
    $('collImg').src = url;
    $('collImg').alt = I18N.pack.cards[n - 1];
    collShown = n;
    // web-only:start
    $('collSave').href = url;
    $('collSave').download = cardName(n);
    // web-only:end
    $('collView').classList.remove('hidden');
  }
  function closeCollection() {
    collEl.classList.add('hidden');
    titleEl.classList.remove('hidden');
  }
  $('collectionBtn').addEventListener('click', openCollection);
  $('collClose').addEventListener('click', closeCollection);
  $('collBack').addEventListener('click', () => $('collView').classList.add('hidden'));

  // ---------- 全画面広告（アプリのみ） ----------
  // 「プレイを始める」「タイトルへ戻る」「ポーズからの再開」「もう一度」のたびに毎回出す
  let adBusy = false;
  async function withInterstitial(next) {
    if (adBusy) return;
    if (Ads.available) {
      adBusy = true;
      await Ads.showInterstitial(3000);
      adBusy = false;
    }
    next();
  }
  // 音の準備ができてからゲームを始める
  let starting = false;
  async function startFlow() {
    if (starting || adBusy) return;
    starting = true;
    const btns = [$('startBtn'), $('retryBtn')];
    const slow = setTimeout(() => btns.forEach((b) => { b.disabled = true; b.dataset.label = b.textContent; b.textContent = t('soundLoading'); }), 150);
    Sound.init();
    await Sound.ready();
    if (!document.hidden) Sound.startBgm();
    clearTimeout(slow);
    btns.forEach((b) => { if (b.disabled) { b.disabled = false; b.textContent = b.dataset.label; } });
    starting = false;
    withInterstitial(startGame);
  }
  $('startBtn').addEventListener('click', startFlow);
  $('retryBtn').addEventListener('click', startFlow);
  $('titleBtn').addEventListener('click', () => withInterstitial(goTitle));
  function goTitle() {
    $('pause').classList.add('hidden');
    closeContinue();
    state = 'title'; g = null; skyT = START_RANK;
    resultEl.classList.add('hidden');
    titleEl.classList.remove('hidden');
    refreshTitle();
    if (!Sound.playing && !document.hidden) Sound.startBgm();
  }
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && state === 'title' && collEl.classList.contains('hidden') && !adBusy) { e.preventDefault(); startFlow(); }
  });

  // ---------- ポーズ（アプリ：戻るボタン・アプリの切り替え） ----------
  function pauseGame() {
    if (!g || state !== 'play' || g.paused) return;
    g.paused = true;
    Sound.stopBgm();
    $('pause').classList.remove('hidden');
  }
  function resumeGame() {
    withInterstitial(() => {
      $('pause').classList.add('hidden');
      if (g && state === 'play' && g.paused) { g.paused = false; Sound.startBgm(); }
    });
  }
  $('pauseResume').addEventListener('click', resumeGame);
  $('pauseTitle').addEventListener('click', () => withInterstitial(goTitle));

  // ---------- リワード広告：ゲームオーバーから続ける（アプリのみ・1ゲーム3回まで） ----------
  // 悪い言葉に触れた・見逃しすぎたときに、悲しい演出を見届けてから「広告を見て続ける」を出す。数秒で自動的に閉じて結果へ進む
  const CONT_DELAY = 2.6, CONT_WAIT = 6, CONT_MAX = 3;
  const cont = { active: false, busy: false, t: 0 };
  function maybeOfferContinue() {
    if (!Ads.canReward || !g || (g.continues || 0) >= CONT_MAX) return false;
    Object.assign(cont, { active: true, busy: false, t: CONT_WAIT });
    $('contWatch').disabled = false;
    $('contWatch').textContent = t('contWatch');
    $('contNote').textContent = t('contNote', { n: CONT_MAX });
    $('cont').classList.remove('hidden');
    return true;
  }
  function closeContinue() {
    cont.active = false;
    $('cont').classList.add('hidden');
  }
  function updateContinue(dt) {
    if (!cont.active || cont.busy) return;
    cont.t -= dt;
    $('contNext').textContent = t('contNext', { s: Math.max(0, Math.ceil(cont.t)) });
    if (cont.t <= 0) { closeContinue(); if (state === 'over') showResult(); }
  }
  $('contNext').addEventListener('click', () => { if (cont.active && !cont.busy) { closeContinue(); if (state === 'over') showResult(); } });
  $('contWatch').addEventListener('click', async () => {
    if (!cont.active || cont.busy) return;
    cont.busy = true;
    $('contWatch').disabled = true;
    $('contWatch').textContent = t('contLoading');
    const result = await Ads.showRewarded();
    if (result === 'unavailable') {
      $('contNote').textContent = t('contFail');
      setTimeout(() => { closeContinue(); if (state === 'over') showResult(); }, 2000);
      return;
    }
    closeContinue();
    if (result !== 'rewarded') { if (state === 'over') showResult(); return; }
    // 続きから：画面の衛星を片づけ、ライフを1つ以上にして再開（運気・時間・コンボ以外の成績はそのまま）
    g.continues = (g.continues || 0) + 1;
    g.cards = []; g.queue = []; g.fx = []; g.overT = 0; g.shake = 0; g.flash = 0;
    g.lives = Math.max(1, g.lives); g.combo = 0; g.overReason = ''; g.offered = false;
    g.spawnTimer = 1.2;
    state = 'play';
    notify(t('continued'), 'up');
    Sound.startBgm();
  });

  // Android の戻るボタン：プレイ中はポーズ（ポーズ中なら再開）、コレクションは閉じる、タイトル・結果画面ではアプリを終了
  if (plugin('App')) {
    plugin('App').addListener('backButton', () => {
      if (adBusy || cont.busy) return;
      if (!collEl.classList.contains('hidden')) {
        if (!$('collView').classList.contains('hidden')) $('collView').classList.add('hidden'); else closeCollection();
      } else if (state === 'play') { if (g.paused) resumeGame(); else pauseGame(); }
      else if (state === 'title' || state === 'result') plugin('App').exitApp();
    });
  }

  // ---------- バナー広告：タイトル・コレクション・ポーズ・結果画面だけ（プレイ中は出さない） ----------
  function updateBanner() {
    Ads.setBanner(!adBusy && (state === 'title' || state === 'result' || (state === 'play' && g && g.paused)));
  }

  // タイトル画面の下に、バージョン（アプリ版）・プライバシーポリシー・広告の設定（EU など）を出す
  if (window.APP_VERSION && window.APP_VERSION !== 'dev') $('buildInfo').textContent = window.APP_VERSION;
  Ads.initDone.then(() => { if (Ads.privacyOptionsRequired) $('adPrivacy').classList.remove('hidden'); });
  $('adPrivacyLink').addEventListener('click', (e) => { e.preventDefault(); Ads.showPrivacyOptions(); });

  // 言語切り替え
  I18N.bindSelect($('langSel'));
  document.addEventListener('langchange', () => {
    refreshTitle();
    if (state === 'result' && shownCard) showCard(shownCard);
    if (!collEl.classList.contains('hidden')) openCollection();
  });
  I18N.apply();
  refreshTitle();

  // web-only:start  テスト用（URLに #debug を付けたときだけ有効）。アプリには入れない
  if (location.hash === '#debug') {
    window.__unki = {
      get state() { return state; },
      get game() { return g; },
      get audio() { return [Sound.state, Sound.playing]; },
      get realEarth() { return earth && earth.realTextures; },
      get earthRes() { return earth && earth.res; },
      get earthCost() { return earthCost; },
      get earth() { return earth; },
      get view() { return view; },
      note(text, kind) { notify(text, kind); },
      finish(score = 2500) { if (g && state === 'play') { g.score = score; g.t = GAME_TIME - 0.01; } },
      tapGood() {
        if (!g) return false;
        const i = g.cards.findIndex((c) => c.type !== 'bad' && !c.passed);
        if (i >= 0) hitWord(g.cards[i], i);
        return i >= 0;
      },
      tapBad() {
        if (!g) return false;
        const i = g.cards.findIndex((c) => c.type === 'bad' && !c.passed);
        if (i >= 0) hitWord(g.cards[i], i);
        return i >= 0;
      },
    };
  }
  // web-only:end
})();
