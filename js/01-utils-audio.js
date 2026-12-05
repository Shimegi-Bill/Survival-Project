/* ============================================================
   元素亂鬥 — 共用工具、元素相剋、Web Audio 合成音效同背景音樂
   由 Bill Chiu 開發
   ============================================================ */
(function () {
  'use strict';
  const EB = window.EB = window.EB || {};

  EB.VER = window.__EB_VER || 'dev';
  EB.TAU = Math.PI * 2;
  EB.NOW = 0;

  const clamp = EB.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = EB.lerp = (a, b, t) => a + (b - a) * t;
  EB.rand = (a, b) => a + Math.random() * (b - a);
  EB.randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  EB.pick = a => a[Math.floor(Math.random() * a.length)];
  EB.hyp = Math.hypot;
  EB.easeIn = t => t * t;
  EB.easeOut = t => 1 - (1 - t) * (1 - t);
  EB.angDiff = (a, b) => {
    let d = (b - a) % EB.TAU;
    if (d > Math.PI) d -= EB.TAU;
    if (d < -Math.PI) d += EB.TAU;
    return d;
  };
  EB.shuffle = a => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const $ = EB.$ = s => document.querySelector(s);
  const $$ = EB.$$ = s => Array.from(document.querySelectorAll(s));
  EB.escHTML = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  EB.todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  };

  /* ---------- 顏色工具 ---------- */
  const _rgb = {};
  const rgbOf = EB.rgbOf = h => {
    if (_rgb[h]) return _rgb[h];
    if (!h || h[0] !== '#' || (h.length !== 7 && h.length !== 4)) return [200, 200, 220];
    const hex = h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h;
    const n = parseInt(hex.slice(1), 16);
    return (_rgb[h] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  };
  EB.rgba = (h, a) => {
    const c = rgbOf(h);
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  };
  EB.mix = (h1, h2, t) => {
    const a = rgbOf(h1), b = rgbOf(h2);
    return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
  };

  /* ---------- 四元素 ---------- */
  const EL = EB.EL = {
    fire:  { id: 'fire',  name: '火', c: '#ff5a36', c2: '#ffc04a', dk: '#8a1f10' },
    water: { id: 'water', name: '水', c: '#2f8cff', c2: '#9be0ff', dk: '#123d8a' },
    wind:  { id: 'wind',  name: '風', c: '#22c47e', c2: '#b8ffd8', dk: '#0c5a3a' },
    earth: { id: 'earth', name: '土', c: '#d0943f', c2: '#ffe09a', dk: '#5a3a12' },
  };
  EB.EL_IDS = ['fire', 'water', 'wind', 'earth'];
  // 水剋火、火剋風、風剋土、土剋水
  EB.BEATS = { water: 'fire', fire: 'wind', wind: 'earth', earth: 'water' };
  EB.elemMul = (a, t) => {
    if (!a || !t) return 1;
    if (EB.BEATS[a] === t) return 1.25;
    if (EB.BEATS[t] === a) return 0.8;
    return 1;
  };
  EB.elBadge = el => `<span class="elb e-${el || 'none'}">${el ? EL[el].name : '白'}</span>`;

  /* ---------- Web Audio 合成音效同本機自訂音效／BGM（IndexedDB eb_audio） ---------- */
  const AUDIO_SLOTS = EB.AUDIO_SLOTS = [
    { id: 'swing',  cat: 'sfx', name: '近戰揮擊' },
    { id: 'shoot',  cat: 'sfx', name: '遠程射擊' },
    { id: 'hit',    cat: 'sfx', name: '命中打擊' },
    { id: 'block',  cat: 'sfx', name: '防禦格擋' },
    { id: 'skill',  cat: 'sfx', name: '必殺技能' },
    { id: 'ko',     cat: 'sfx', name: '擊倒 KO' },
    { id: 'goal',   cat: 'sfx', name: '入波得分' },
    { id: 'pick',   cat: 'sfx', name: '拾取精靈' },
    { id: 'win',    cat: 'sfx', name: '對戰勝利' },
    { id: 'lose',   cat: 'sfx', name: '對戰戰敗' },
    { id: 'lobby',  cat: 'bgm', name: '大廳背景音樂' },
    { id: 'battle', cat: 'bgm', name: '對戰背景音樂' },
    { id: 'boss',   cat: 'bgm', name: '任務 / 首領音樂' },
    { id: 'enjoy',  cat: 'bgm', name: '娛樂模式音樂' },
  ];

  const AUDIO_PACK = EB.AUDIO_PACK = { blobs: {}, names: {}, bufs: {}, decoding: {}, src: null, playing: null };

  function audioDB() {
    return new Promise((ok, no) => {
      try {
        const r = indexedDB.open('eb_audio', 1);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('clips')) db.createObjectStore('clips', { keyPath: 'id' });
        };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      } catch (e) { no(e); }
    });
  }
  async function audioDBdo(mode, fn) {
    const db = await audioDB();
    return new Promise((ok, no) => {
      const tx = db.transaction('clips', mode), st = tx.objectStore('clips'), r = fn(st);
      tx.oncomplete = () => ok(r && r.result);
      tx.onerror = () => no(tx.error);
    });
  }
  function stopCustomBGM() {
    if (AUDIO_PACK.src) {
      try { AUDIO_PACK.src.stop(); } catch (e) {}
      try { AUDIO_PACK.src.disconnect(); } catch (e) {}
    }
    AUDIO_PACK.src = null;
    AUDIO_PACK.playing = null;
  }
  async function decodeClip(id) {
    const c = AU.ctx, blob = AUDIO_PACK.blobs[id];
    if (!c || !blob) return null;
    if (AUDIO_PACK.bufs[id]) return AUDIO_PACK.bufs[id];
    if (AUDIO_PACK.decoding[id]) return AUDIO_PACK.decoding[id];
    const p = (async () => {
      try {
        const ab = await blob.arrayBuffer();
        const buf = await new Promise((ok, no) => {
          const ret = c.decodeAudioData(ab.slice(0), ok, no);
          if (ret && typeof ret.catch === 'function') ret.catch(() => {});
        });
        if (AU.ctx === c && AUDIO_PACK.blobs[id] === blob) AUDIO_PACK.bufs[id] = buf;
        return buf;
      } catch (e) { return null; }
      finally { delete AUDIO_PACK.decoding[id]; }
    })();
    AUDIO_PACK.decoding[id] = p;
    return p;
  }
  function predecodeAudioPack() {
    if (!AU.ctx) return;
    for (const id of Object.keys(AUDIO_PACK.blobs)) decodeClip(id);
  }
  EB.loadAudioPack = async function loadAudioPack() {
    stopCustomBGM();
    AUDIO_PACK.blobs = {}; AUDIO_PACK.names = {}; AUDIO_PACK.bufs = {}; AUDIO_PACK.decoding = {};
    try {
      const rows = (await audioDBdo('readonly', st => st.getAll())) || [];
      for (const r of rows) {
        if (r && r.id && r.blob) {
          AUDIO_PACK.blobs[r.id] = r.blob;
          AUDIO_PACK.names[r.id] = r.name || '自訂音訊';
        }
      }
      predecodeAudioPack();
    } catch (e) {}
  };
  EB.audioLocalPut = async function audioLocalPut(id, blob, name) {
    await audioDBdo('readwrite', st => st.put({ id, blob, name: name || '自訂音訊' }));
    AUDIO_PACK.blobs[id] = blob;
    AUDIO_PACK.names[id] = name || '自訂音訊';
    delete AUDIO_PACK.bufs[id];
    delete AUDIO_PACK.decoding[id];
    if (AUDIO_PACK.playing === id) stopCustomBGM();
    if (AU.ctx) decodeClip(id);
  };
  EB.audioLocalDel = async function audioLocalDel(id) {
    await audioDBdo('readwrite', st => st.delete(id)).catch(() => {});
    delete AUDIO_PACK.blobs[id];
    delete AUDIO_PACK.names[id];
    delete AUDIO_PACK.bufs[id];
    delete AUDIO_PACK.decoding[id];
    if (AUDIO_PACK.playing === id) stopCustomBGM();
  };
  EB.audioLocalClear = async function audioLocalClear() {
    await audioDBdo('readwrite', st => st.clear()).catch(() => {});
    stopCustomBGM();
    AUDIO_PACK.blobs = {}; AUDIO_PACK.names = {}; AUDIO_PACK.bufs = {}; AUDIO_PACK.decoding = {};
  };

  const getSet = () => (EB.S && EB.S.set) ? EB.S.set : { sfx: true, bgm: true, sfxVol: 80, bgmVol: 70 };
  const sfxGainOf = st => st.sfx ? (clamp(st.sfxVol == null ? 80 : st.sfxVol, 0, 100) / 100) * 0.65 : 0;
  const bgmGainOf = st => st.bgm ? (clamp(st.bgmVol == null ? 70 : st.bgmVol, 0, 100) / 100) * 0.28 : 0;
  const AU = EB.AU = {
    ctx: null, master: null, sfxG: null, bgmG: null, noiseBuf: null,
    needReset: false, last: {}, hiddenAt: 0,
    make() {
      const st = getSet();
      if (sfxGainOf(st) <= 0 && bgmGainOf(st) <= 0) return; // WEB-37：完全靜音唔開 AudioContext
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      stopCustomBGM();
      AUDIO_PACK.bufs = {}; AUDIO_PACK.decoding = {};
      try { if (this.ctx) this.ctx.close(); } catch (e) {}
      const c = new AC();
      this.ctx = c;
      this.master = c.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(c.destination);
      this.sfxG = c.createGain();
      this.sfxG.gain.value = sfxGainOf(st);
      this.sfxG.connect(this.master);
      this.bgmG = c.createGain();
      this.bgmG.gain.value = bgmGainOf(st);
      this.bgmG.connect(this.master);
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      c.onstatechange = () => { if (c.state !== 'running') AU.needReset = true; };
      // WEB-01：iPhone 解鎖無聲 buffer
      const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource();
      s.buffer = b; s.connect(c.destination); s.start(0);
      try { if (navigator.audioSession) navigator.audioSession.type = bgmGainOf(st) > 0 ? 'playback' : 'ambient'; } catch (e) {}
      this.needReset = false;
      predecodeAudioPack();
      BGM.resync();
    },
    ensure() {
      const st = getSet();
      if (sfxGainOf(st) <= 0 && bgmGainOf(st) <= 0) return;
      if (!this.ctx || this.needReset) { this.make(); return; }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    },
    apply() {
      const st = getSet(), sg = sfxGainOf(st), bg = bgmGainOf(st);
      if (sg <= 0 && bg <= 0) {
        stopCustomBGM();
        try { if (this.ctx) this.ctx.close(); } catch (e) {}
        this.ctx = null;
        AUDIO_PACK.bufs = {}; AUDIO_PACK.decoding = {};
        try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) {}
        return;
      }
      if (!this.ctx) { this.make(); return; }
      this.sfxG.gain.value = sg;
      this.bgmG.gain.value = bg;
      if (bg <= 0) stopCustomBGM();
      else BGM.resync();
      try { if (navigator.audioSession) navigator.audioSession.type = bg > 0 ? 'playback' : 'ambient'; } catch (e) {}
    },
  };

  function playBuf(buf, dest, vol = 0.85, loop = false) {
    const c = AU.ctx; if (!c || !buf || !dest) return null;
    const src = c.createBufferSource();
    src.buffer = buf; src.loop = !!loop;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(dest);
    src.start(0);
    return src;
  }

  EB.testAudioSlot = async function testAudioSlot(id) {
    AU.ensure();
    if (!AU.ctx) return false;
    const sl = AUDIO_SLOTS.find(x => x.id === id);
    if (AUDIO_PACK.blobs[id]) {
      const buf = await decodeClip(id);
      if (buf) {
        if (sl && sl.cat === 'bgm') {
          stopCustomBGM();
          AUDIO_PACK.src = playBuf(buf, AU.bgmG, 0.85, true);
          AUDIO_PACK.playing = id;
          BGM.song = id;
        } else {
          playBuf(buf, AU.sfxG, 0.85, false);
        }
        return true;
      }
    }
    if (sl && sl.cat === 'bgm') BGM.play(id);
    else EB.sfx(id);
    return true;
  };

  function tone(f0, f1, dur, type, vol, delay = 0, dest) {
    const c = AU.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || AU.sfxG);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function sweep(dur, vol, f0, f1, q = 1.2) {
    const c = AU.ctx; if (!c || !AU.noiseBuf) return;
    const t = c.currentTime, s = c.createBufferSource();
    s.buffer = AU.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(AU.sfxG);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function noise(dur, vol, ftype, freq, delay = 0, q = 1, dest) {
    const c = AU.ctx; if (!c || !AU.noiseBuf) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = AU.noiseBuf;
    const f = c.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || AU.sfxG);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  EB.tone = tone; EB.sweep = sweep; EB.noise = noise;

  const SHOT_SND = {
    fireball: [520, 260, 'sawtooth'], flame: [700, 350, 'sawtooth'], flame_wave: [620, 280, 'sawtooth'],
    bubble: [380, 760, 'sine'], needle: [1400, 900, 'triangle'], frost_orb: [980, 560, 'sine'],
    blade: [900, 500, 'triangle'], whirl: [600, 900, 'sine'], wind_bolt: [1100, 650, 'triangle'],
    rock: [220, 120, 'square'], thorn: [500, 300, 'square'], stone_spear: [360, 190, 'square'],
    snowball: [680, 420, 'sine'], dodgeball: [420, 260, 'sawtooth'], mon: [300, 200, 'sine'], pet: [820, 1180, 'sine'],
  };

  EB.sfx = function sfx(n, k) {
    if (!AU.ctx || sfxGainOf(getSet()) <= 0 || (EB.G && EB.G.headless)) return;
    const tnow = performance.now();
    if (AU.last[n] && tnow - AU.last[n] < 45) return;
    AU.last[n] = tnow;
    const customId = AUDIO_PACK.blobs[n] ? n : (['hit2', 'crit', 'fin'].includes(n) && AUDIO_PACK.blobs.hit ? 'hit' : null);
    if (customId) {
      if (AUDIO_PACK.bufs[customId]) playBuf(AUDIO_PACK.bufs[customId], AU.sfxG, 0.9, false);
      else decodeClip(customId);
      return;
    }
    switch (n) {
      case 'shoot': { const s = SHOT_SND[k] || SHOT_SND.fireball; tone(s[0], s[1], 0.09, s[2], 0.09); break; }
      case 'swing': sweep(0.16, 0.4, 700, 3400); break;
      case 'swingFin': sweep(0.28, 0.5, 300, 2600, 0.9); tone(160, 90, 0.2, 'triangle', 0.08); break;
      case 'hit': tone(190, 55, 0.12, 'sine', 0.6); noise(0.05, 0.45, 'bandpass', 2600, 0, 0.9); noise(0.09, 0.28, 'lowpass', 900); break;
      case 'fin': tone(150, 38, 0.26, 'sine', 0.8); noise(0.12, 0.55, 'bandpass', 1800, 0, 0.7); noise(0.3, 0.35, 'lowpass', 600); tone(1100, 300, 0.12, 'square', 0.06); break;
      case 'land': tone(95, 40, 0.14, 'sine', 0.45); noise(0.12, 0.22, 'lowpass', 420); break;
      case 'hit2': noise(0.05, 0.22, 'bandpass', 2200, 0, 1.5); break;
      case 'crit': tone(170, 50, 0.12, 'sine', 0.6); tone(900, 1400, 0.08, 'square', 0.08); noise(0.08, 0.35, 'bandpass', 1600); break;
      case 'ko': tone(420, 70, 0.45, 'sawtooth', 0.14); tone(70, 28, 0.6, 'sine', 0.8); noise(0.45, 0.4, 'lowpass', 900); break;
      case 'skill': tone(220, 880, 0.28, 'sawtooth', 0.09); tone(330, 1320, 0.28, 'triangle', 0.07, 0.03); noise(0.3, 0.18, 'bandpass', 1800); break;
      case 'boom': noise(0.4, 0.5, 'lowpass', 500); tone(120, 40, 0.3, 'sine', 0.3); break;
      case 'kick': tone(140, 60, 0.09, 'sine', 0.4); noise(0.04, 0.25, 'highpass', 1500); break;
      case 'puck': tone(420, 260, 0.05, 'square', 0.14); noise(0.03, 0.25, 'highpass', 2200); break;
      case 'goal': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'square', 0.08, i * 0.09)); noise(1.2, 0.18, 'bandpass', 1200, 0.1, 0.4); break;
      case 'coin': tone(988, 988, 0.07, 'square', 0.07); tone(1319, 1319, 0.16, 'square', 0.07, 0.07); break;
      case 'click': tone(880, 660, 0.04, 'triangle', 0.08); break;
      case 'heal': tone(520, 1040, 0.3, 'sine', 0.1); break;
      case 'dash': noise(0.16, 0.25, 'bandpass', 900, 0, 0.6); break;
      case 'backstep': sweep(0.12, 0.22, 1200, 500); break;
      case 'guard': sweep(0.12, 0.25, 1800, 700); break;
      case 'block': tone(1250, 900, 0.09, 'square', 0.09); noise(0.07, 0.4, 'bandpass', 3200, 0, 2); tone(160, 90, 0.08, 'sine', 0.35); break;
      case 'freeze': tone(1800, 2600, 0.2, 'triangle', 0.06); noise(0.2, 0.15, 'highpass', 4000); break;
      case 'win': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.12, i * 0.12)); break;
      case 'lose': [440, 392, 349, 262].forEach((f, i) => tone(f, f, 0.35, 'triangle', 0.1, i * 0.18)); break;
      case 'spawn': tone(160, 320, 0.2, 'sine', 0.08); break;
      case 'wave': [392, 523, 659].forEach((f, i) => tone(f, f, 0.18, 'square', 0.07, i * 0.1)); break;
      case 'count': tone(660, 660, 0.12, 'square', 0.08); break;
      case 'go': tone(990, 990, 0.3, 'square', 0.1); break;
      case 'pick': tone(700, 1400, 0.12, 'sine', 0.1); break;
      case 'scroll': tone(660, 1320, 0.16, 'triangle', 0.12); tone(880, 1760, 0.14, 'sine', 0.08, 0.05); break;
      case 'pet': tone(960, 1440, 0.11, 'sine', 0.08); break;
      case 'levelup': [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.02, 0.2, 'triangle', 0.1, i * 0.07)); break;
      case 'capture': [440, 554, 659].forEach((f, i) => tone(f, f, 0.14, 'sine', 0.09, i * 0.06)); break;
      case 'lap': [587, 740, 880].forEach((f, i) => tone(f, f, 0.16, 'square', 0.07, i * 0.07)); break;
      case 'rankup': [523, 659, 784, 988, 1319].forEach((f, i) => tone(f, f, 0.26, 'triangle', 0.12, i * 0.1)); break;
      case 'cardflip': sweep(0.1, 0.16, 1400, 2800); break;
    }
  };

  const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
  const SONGS = {
    lobby:  { bpm: 102, chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], lead: 'triangle', drums: false },
    battle: { bpm: 142, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], lead: 'square', drums: true },
    boss:   { bpm: 154, chords: [[52, 55, 59], [53, 57, 60], [50, 53, 57], [55, 59, 62]], lead: 'sawtooth', drums: true },
    enjoy:  { bpm: 126, chords: [[60, 64, 67], [65, 69, 72], [62, 65, 69], [67, 71, 74]], lead: 'triangle', drums: true },
  };
  const BGM = EB.BGM = {
    song: null, step: 0, next: 0, timer: null,
    play(name) {
      if (this.song === name) return;
      this.song = name; this.step = 0;
      if (AUDIO_PACK.playing && AUDIO_PACK.playing !== name) stopCustomBGM();
      this.resync();
      if (!this.timer) this.timer = setInterval(() => this.tick(), 30);
    },
    stop() { this.song = null; stopCustomBGM(); },
    resync() {
      if (AU.ctx) this.next = AU.ctx.currentTime + 0.08;
      const bgOn = bgmGainOf(getSet()) > 0;
      if (this.song && AUDIO_PACK.blobs[this.song] && AU.ctx && bgOn && AU.ctx.state === 'running' && !document.hidden) {
        if (AUDIO_PACK.playing !== this.song || !AUDIO_PACK.src) {
          const id = this.song;
          decodeClip(id).then(buf => {
            if (buf && BGM.song === id && bgmGainOf(getSet()) > 0 && !document.hidden && AU.ctx && AU.ctx.state === 'running' && !AUDIO_PACK.src) {
              AUDIO_PACK.src = playBuf(buf, AU.bgmG, 0.85, true);
              AUDIO_PACK.playing = id;
            }
          });
        }
      }
    },
    tick() {
      const c = AU.ctx;
      if (!c || !this.song || bgmGainOf(getSet()) <= 0 || c.state !== 'running' || document.hidden) {
        if (AUDIO_PACK.src) stopCustomBGM();
        return;
      }
      if (AUDIO_PACK.blobs[this.song]) {
        if (!AUDIO_PACK.src && AUDIO_PACK.bufs[this.song]) {
          AUDIO_PACK.src = playBuf(AUDIO_PACK.bufs[this.song], AU.bgmG, 0.85, true);
          AUDIO_PACK.playing = this.song;
        } else if (!AUDIO_PACK.bufs[this.song] && !AUDIO_PACK.decoding[this.song]) {
          decodeClip(this.song);
        }
        return;
      }
      if (AUDIO_PACK.src) stopCustomBGM();
      const sg = SONGS[this.song] || SONGS.lobby, st = 60 / sg.bpm / 2;
      if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
      while (this.next < c.currentTime + 0.15) {
        const i = this.step, bar = Math.floor(i / 8) % sg.chords.length, ch = sg.chords[bar], k = i % 8;
        const d = this.next - c.currentTime;
        if (k === 0 || k === 4) tone(NOTE(ch[0] - 24), NOTE(ch[0] - 24), st * 3.6, 'triangle', 0.45, d, AU.bgmG);
        const arp = [0, 1, 2, 1, 2, 0, 1, 2][k], oct = (k >= 4 && sg.drums) ? 12 : 0;
        tone(NOTE(ch[arp] + oct), NOTE(ch[arp] + oct), st * 0.9, sg.lead, sg.drums ? 0.11 : 0.16, d, AU.bgmG);
        if (sg.drums) {
          if (k % 2 === 1) noise(0.04, 0.2, 'highpass', 7000, d, 1, AU.bgmG);
          if (k === 0 || k === 4) tone(110, 45, 0.12, 'sine', 0.65, d, AU.bgmG);
          if (k === 2 || k === 6) noise(0.1, 0.28, 'bandpass', 1800, d, 0.8, AU.bgmG);
        }
        this.step++; this.next += st;
      }
    },
  };

  /* ---------- 介面提示、橫額、彈出框 ---------- */
  let toastT = 0;
  EB.toast = function toast(t, ms = 1900) {
    const e = $('#toast'); if (!e) return;
    e.textContent = t; e.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => e.classList.remove('on'), ms);
  };
  EB.banner = function banner(t) {
    if (EB.G && EB.G.headless) return;
    const e = $('#banner'); if (!e) return;
    e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
  };
  const bn = $('#banner');
  if (bn) bn.addEventListener('animationend', () => bn.classList.remove('on'));

  EB.olAt = 0;
  EB.anyOl = () => $$('.ol.on').length > 0;
  EB.openOl = id => {
    $$('.ol.on').forEach(o => o.classList.remove('on'));
    const el = $(id);
    if (el) el.classList.add('on');
    EB.olAt = performance.now();
  };
  EB.closeOl = id => {
    const el = $(id);
    if (el) el.classList.remove('on');
    EB.needDraw = true;
  };
})();
