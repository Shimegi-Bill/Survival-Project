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

  /* ---------- 全域手繪向量圖示庫（取代系統 Emoji） ---------- */
  EB.ICO = {
    fire:    '<path fill="#ff5a26" stroke="#1b1018" stroke-width="1.4" d="M12 2c2 4 6 6 6 11a6 6 0 1 1-12 0c0-3 2-6 4-8 0 2 1 3 2 3-1-2 0-4 0-6z"/><path fill="#ffd86b" d="M12 10c1.5 2 3 3.4 3 5.5a3 3 0 1 1-6 0c0-2 1.2-3.5 3-5.5z"/>',
    water:   '<path fill="#3da4ff" stroke="#1b1018" stroke-width="1.4" d="M12 2.5C8 8 5.5 11.5 5.5 15a6.5 6.5 0 0 0 13 0c0-3.5-2.5-7-6.5-12.5z"/><ellipse cx="10" cy="14" rx="1.6" ry="3" transform="rotate(15 10 14)" fill="#d8f5ff"/>',
    wind:    '<path fill="none" stroke="#3ee08e" stroke-width="2.4" stroke-linecap="round" d="M3 9h12.5a2.5 2.5 0 1 0-2.5-2.5M3 13.5h15.5a2.5 2.5 0 1 1-2.5 2.5M4 17.5h8.5a2 2 0 1 1-2 2"/>',
    earth:   '<polygon fill="#c89248" stroke="#1b1018" stroke-width="1.4" points="4,19 2,12 7,5 16,4 21,11 19,19"/><polygon fill="#ffe09a" points="7,6 15,5 18,10 8,11" opacity=".55"/>',
    bolt:    '<polygon fill="#ffd84d" stroke="#1b1018" stroke-width="1.3" stroke-linejoin="round" points="13,2 5,13 11.5,13 10.5,22 19,11 12.5,11"/>',
    castle:  '<path fill="#b8c8e8" stroke="#1b1018" stroke-width="1.3" d="M4 21V9h3v2h2V8h2v3h2V8h2v3h2V9h3v12H4z"/><rect fill="#ffd34d" x="9.5" y="14" width="5" height="7" rx="2.5"/><polygon fill="#3a78ff" stroke="#1b1018" stroke-width="1.1" points="12,2 15,7 9,7"/>',
    grad:    '<polygon fill="#4e68a8" stroke="#1b1018" stroke-width="1.3" points="12,4 2,9 12,14 22,9"/><path fill="#ffd34d" stroke="#1b1018" stroke-width="1.2" d="M6 12v5c0 2 2.7 3.5 6 3.5s6-1.5 6-3.5v-5l-6 3-6-3z"/><path stroke="#ffd34d" stroke-width="1.8" d="M20 10v7"/>',
    art:     '<path fill="#f5d8b8" stroke="#1b1018" stroke-width="1.4" d="M12 3a9 9 0 0 0 0 18c1.5 0 2.5-1 2.5-2.2 0-.6-.2-1.1-.6-1.5-.4-.4-.6-.9-.6-1.4 0-1.1.9-2 2-2H17a4 4 0 0 0 4-4c0-3.9-4-6.9-9-6.9z"/><circle cx="7.5" cy="11" r="1.4" fill="#ff5a36"/><circle cx="10.5" cy="7.5" r="1.4" fill="#ffd34d"/><circle cx="15" cy="8.5" r="1.4" fill="#3a8aff"/>',
    coin:    '<circle cx="12" cy="12" r="9.5" fill="#ffd34d" stroke="#1b1018" stroke-width="1.5"/><circle cx="12" cy="12" r="6.8" fill="#ffb020"/><polygon fill="#fff3b0" points="12,7 15,12 12,17 9,12"/>',
    whitecard:'<rect x="4" y="2.5" width="16" height="19" rx="3" fill="#f5f8ff" stroke="#1b1018" stroke-width="1.4"/><polygon fill="#8ae0ff" stroke="#2c58a8" stroke-width="1" points="12,6.5 16.5,12 12,17.5 7.5,12"/>',
    card:    '<rect x="6" y="3" width="14" height="17" rx="2.5" fill="#3a72d8" stroke="#1b1018" stroke-width="1.3"/><rect x="3.5" y="5.5" width="14" height="16.5" rx="2.5" fill="#ffd34d" stroke="#1b1018" stroke-width="1.3"/><polygon fill="#3a72d8" points="10.5,9.5 13.5,13.5 10.5,17.5 7.5,13.5"/>',
    sword:   '<path fill="#e8f2ff" stroke="#1b1018" stroke-width="1.3" stroke-linejoin="round" d="M19.5 3.5l1 1-9.5 10.5-2-2L19.5 3.5z"/><path fill="#ffd34d" stroke="#1b1018" stroke-width="1.2" d="M7 11l6 6-1.5 1.5-2.2-2.2-3 3.2-1.8-1.8 3.2-3L5.5 12.5z"/>',
    shield:  '<path fill="#3880f0" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" d="M12 2.5L4.5 5.5v6c0 5 3.2 8.8 7.5 10 4.3-1.2 7.5-5 7.5-10v-6L12 2.5z"/><path fill="#ffd34d" d="M11 6h2v11h-2zM7.5 10h9v2h-9z"/>',
    map:     '<polygon fill="#f5e2b0" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" points="3,5 9,3 15,5 21,3 21,19 15,21 9,19 3,21"/><path stroke="#b8762c" stroke-width="1.4" d="M9 3v16M15 5v16"/><path fill="none" stroke="#e23e28" stroke-width="1.6" stroke-dasharray="2 2" d="M6 12c3-2 7 3 12-2"/>',
    scroll:  '<path fill="#ffe8b8" stroke="#1b1018" stroke-width="1.3" d="M6 4h11a3 3 0 0 1 3 3v1H8v11a2 2 0 0 1-2 2 2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path fill="#ffd34d" stroke="#1b1018" stroke-width="1.2" d="M8 8h10v10a2 2 0 0 1-2 2H6"/><path stroke="#b8762c" stroke-width="1.5" d="M10.5 11.5h5M10.5 14.5h4"/>',
    cam:     '<rect x="3" y="6.5" width="18" height="13" rx="3" fill="#687ea8" stroke="#1b1018" stroke-width="1.4"/><polygon fill="#9eb2d8" stroke="#1b1018" stroke-width="1.2" points="8.5,6.5 10,4 14,4 15.5,6.5"/><circle cx="12" cy="13" r="3.8" fill="#5ce1ff" stroke="#1b1018" stroke-width="1.3"/>',
    bot:     '<rect x="4.5" y="7" width="15" height="12" rx="3.5" fill="#70b4ff" stroke="#1b1018" stroke-width="1.4"/><path stroke="#1b1018" stroke-width="1.6" d="M12 3v4"/><circle cx="12" cy="3" r="1.6" fill="#ffd34d" stroke="#1b1018" stroke-width="1"/><circle cx="9" cy="12" r="1.6" fill="#fff"/><circle cx="15" cy="12" r="1.6" fill="#fff"/><path stroke="#1b1018" stroke-width="1.5" stroke-linecap="round" d="M9 15.5h6"/>',
    gear:    '<circle cx="12" cy="12" r="7.5" fill="#9fb2d4" stroke="#1b1018" stroke-width="1.5" stroke-dasharray="3.2 1.6"/><circle cx="12" cy="12" r="4.5" fill="#dce6f7" stroke="#1b1018" stroke-width="1.3"/><circle cx="12" cy="12" r="2" fill="#465878"/>',
    chat:    '<path fill="#ffffff" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" d="M4 5h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9l-4.5 3.5V17H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><circle cx="8.5" cy="11" r="1.2" fill="#2c6ed8"/><circle cx="12" cy="11" r="1.2" fill="#2c6ed8"/><circle cx="15.5" cy="11" r="1.2" fill="#2c6ed8"/>',
    book:    '<path fill="#4a88e8" stroke="#1b1018" stroke-width="1.4" d="M4 4.5h6.5a2 2 0 0 1 1.5.7 2 2 0 0 1 1.5-.7H20v14.5h-6.5a2 2 0 0 0-1.5.8 2 2 0 0 0-1.5-.8H4V4.5z"/><path fill="#fff8e8" d="M6 6.5h4.5v10.5H6zm7.5 0H18v10.5h-4.5z"/>',
    gamepad: '<rect x="2.5" y="7" width="19" height="10" rx="5" fill="#4c6496" stroke="#1b1018" stroke-width="1.4"/><path stroke="#ffd34d" stroke-width="2" stroke-linecap="round" d="M8 10v4M6 12h4"/><circle cx="15.5" cy="10.5" r="1.2" fill="#ff5e5e"/><circle cx="17.8" cy="12.5" r="1.2" fill="#42e098"/>',
    chart:   '<rect x="3.5" y="12" width="4" height="8" rx="1" fill="#42e098" stroke="#1b1018" stroke-width="1.2"/><rect x="10" y="7.5" width="4" height="12.5" rx="1" fill="#ffd34d" stroke="#1b1018" stroke-width="1.2"/><rect x="16.5" y="4" width="4" height="16" rx="1" fill="#4aa8ff" stroke="#1b1018" stroke-width="1.2"/>',
    sound:   '<polygon fill="#ffd34d" stroke="#1b1018" stroke-width="1.3" stroke-linejoin="round" points="4,9.5 8.5,9.5 13.5,5 13.5,19 8.5,14.5 4,14.5"/><path fill="none" stroke="#8be0ff" stroke-width="2" stroke-linecap="round" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
    mute:    '<polygon fill="#9aa8c4" stroke="#1b1018" stroke-width="1.3" points="4,9.5 8.5,9.5 13.5,5 13.5,19 8.5,14.5 4,14.5"/><path stroke="#ff5e5e" stroke-width="2.2" stroke-linecap="round" d="M16.5 9l4.5 6M21 9l-4.5 6"/>',
    music:   '<path fill="#7be0ff" stroke="#1b1018" stroke-width="1.3" d="M9 17.5V6l10-2v11.5"/><circle cx="7" cy="17.5" r="2.8" fill="#ffd34d" stroke="#1b1018" stroke-width="1.3"/><circle cx="17" cy="15.5" r="2.8" fill="#ffd34d" stroke="#1b1018" stroke-width="1.3"/>',
    heart:   '<path fill="#ff4d6d" stroke="#1b1018" stroke-width="1.4" d="M12 20.5S4 15 4 9.5A4.3 4.3 0 0 1 12 6.8a4.3 4.3 0 0 1 8 2.7c0 5.5-8 11-8 11z"/>',
    refresh: '<path fill="none" stroke="#6ef0b8" stroke-width="2.4" stroke-linecap="round" d="M4.5 10a8 8 0 0 1 14-3.5M19.5 14a8 8 0 0 1-14 3.5"/><polygon fill="#6ef0b8" points="19.5,3 20.5,8.5 15,7.5"/><polygon fill="#6ef0b8" points="4.5,21 3.5,15.5 9,16.5"/>',
    pause:   '<rect x="6" y="5" width="4.2" height="14" rx="1.2" fill="#ffe082" stroke="#1b1018" stroke-width="1.3"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" fill="#ffe082" stroke="#1b1018" stroke-width="1.3"/>',
    play:    '<polygon fill="#ffd34d" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" points="6,4 20,12 6,20"/>',
    skip:    '<polygon fill="#ffd34d" stroke="#1b1018" stroke-width="1.3" points="5,5 15,12 5,19"/><rect x="16" y="5" width="3.5" height="14" rx="1" fill="#ffd34d" stroke="#1b1018" stroke-width="1.3"/>',
    prev:    '<polygon fill="currentColor" points="16,5 6,12 16,19"/>',
    next:    '<polygon fill="currentColor" points="8,5 18,12 8,19"/>',
    first:   '<rect x="5" y="5" width="2.8" height="14" fill="currentColor"/><polygon fill="currentColor" points="19,5 9,12 19,19"/>',
    last:    '<polygon fill="currentColor" points="5,5 15,12 5,19"/><rect x="16.2" y="5" width="2.8" height="14" fill="currentColor"/>',
    down:    '<polygon fill="currentColor" points="5,8 19,8 12,17"/>',
    up:      '<polygon fill="currentColor" points="5,16 19,16 12,7"/>',
    close:   '<path stroke="currentColor" stroke-width="2.8" stroke-linecap="round" d="M6 6l12 12M18 6l-12 12"/>',
    lock:    '<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="#ffd34d" stroke="#1b1018" stroke-width="1.4"/><path fill="none" stroke="#e2ecff" stroke-width="2.4" d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    key:     '<circle cx="8" cy="12" r="4" fill="#ffd34d" stroke="#1b1018" stroke-width="1.4"/><path stroke="#ffd34d" stroke-width="2.6" stroke-linecap="round" d="M12 12h8.5M17.5 12v3M20 12v2"/>',
    sparkle: '<path fill="#ffe86b" stroke="#1b1018" stroke-width="1.1" d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/><circle cx="18.5" cy="5.5" r="1.4" fill="#fff"/>',
    star:    '<polygon fill="#ffd34d" stroke="#1b1018" stroke-width="1.3" stroke-linejoin="round" points="12,2.5 15,8.6 21.5,9.5 16.8,14 18,20.5 12,17.4 6,20.5 7.2,14 2.5,9.5 9,8.6"/>',
    crown:   '<path fill="#ffd34d" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" d="M3 18L4.5 7l5 4.5L12 4.5l2.5 7L19.5 7 21 18H3z"/><circle cx="12" cy="4.5" r="1.4" fill="#ff5440"/>',
    trophy:  '<path fill="#ffd34d" stroke="#1b1018" stroke-width="1.3" d="M7 4h10v6a5 5 0 0 1-10 0V4z"/><path fill="none" stroke="#ffd34d" stroke-width="2" d="M7 6H4v3a3 3 0 0 0 3 3M17 6h3v3a3 3 0 0 1-3 3"/><rect x="10.5" y="15" width="3" height="3.5" fill="#ffd34d"/><rect x="8" y="18.5" width="8" height="2.2" rx="1" fill="#e89420"/>',
    gift:    '<rect x="4" y="9" width="16" height="11" rx="2" fill="#ff5a78" stroke="#1b1018" stroke-width="1.4"/><rect x="3" y="6.5" width="18" height="3.5" rx="1" fill="#ff7e96" stroke="#1b1018" stroke-width="1.3"/><rect x="10.5" y="6.5" width="3" height="13.5" fill="#ffd34d"/><circle cx="9.5" cy="5" r="2" fill="#ffd34d" stroke="#1b1018" stroke-width="1.1"/><circle cx="14.5" cy="5" r="2" fill="#ffd34d" stroke="#1b1018" stroke-width="1.1"/>',
    target:  '<circle cx="12" cy="12" r="9" fill="#fff" stroke="#ff4838" stroke-width="2.5"/><circle cx="12" cy="12" r="5.5" fill="#fff" stroke="#ff4838" stroke-width="2.2"/><circle cx="12" cy="12" r="2.4" fill="#ff4838"/>',
    timer:   '<circle cx="12" cy="13" r="7.5" fill="#465c8a" stroke="#1b1018" stroke-width="1.4"/><path stroke="#ffd34d" stroke-width="2" stroke-linecap="round" d="M12 13V9M12 13l3 2M9.5 3.5h5"/>',
    check:   '<circle cx="12" cy="12" r="9.5" fill="#2cc878" stroke="#1b1018" stroke-width="1.4"/><path fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M7.5 12.2l3 3.2 6-6.2"/>',
    finger:  '<polygon fill="#ffd86b" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" points="12,20 5,11 9.5,11 9.5,4 14.5,4 14.5,11 19,11"/>',
    bag:     '<path fill="#ffd34d" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4.5l2 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    save:    '<path fill="#52c8ff" stroke="#1b1018" stroke-width="1.3" d="M5 4h11l3 3v13H5z"/><rect x="8" y="4" width="6" height="5" fill="#e8f4ff"/><rect x="8" y="13" width="8" height="6" fill="#ffd34d"/>',
    question:'<circle cx="12" cy="12" r="9.5" fill="#3a6cd8" stroke="#1b1018" stroke-width="1.4"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" d="M9.5 9.2a2.7 2.7 0 0 1 5.2.8c0 1.8-2.7 2-2.7 3.8"/><circle cx="12" cy="17.2" r="1.2" fill="#fff"/>',
    ban:     '<circle cx="12" cy="12" r="8.5" fill="none" stroke="#ff5252" stroke-width="2.6"/><path stroke="#ff5252" stroke-width="2.6" d="M6.5 6.5l11 11"/>',
    warn:    '<polygon fill="#ffd34d" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" points="12,3 22,20 2,20"/><path stroke="#1b1018" stroke-width="2.2" stroke-linecap="round" d="M12 9v5.5"/><circle cx="12" cy="17" r="1.2" fill="#1b1018"/>',
    users:   '<circle cx="9" cy="8.5" r="3.2" fill="#ffd8b0" stroke="#1b1018" stroke-width="1.2"/><path fill="#4a90ff" stroke="#1b1018" stroke-width="1.2" d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><circle cx="16.5" cy="9.5" r="2.6" fill="#ffd8b0" stroke="#1b1018" stroke-width="1.1"/><path fill="#ff7854" stroke="#1b1018" stroke-width="1.1" d="M14 19c0-2.4 1.6-4.2 4-4.2 1.8 0 3 1.4 3 4.2"/>',
    room:    '<polygon fill="#6ec4ff" stroke="#1b1018" stroke-width="1.4" points="12,2.5 20.5,8 17.5,20 6.5,20 3.5,8"/><polygon fill="#ffd34d" points="12,6 16,12 12,18 8,12"/>',
    tent:    '<polygon fill="#ff6b52" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" points="12,3 3,20 21,20"/><polygon fill="#ffd86b" points="12,4 8,20 16,20"/>',
    mountain:'<polygon fill="#6898c8" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" points="3,20 10,6 14.5,14 17,10 21,20"/><polygon fill="#ffffff" points="10,6 7.8,10.5 12.2,10.5"/>',
    axe:     '<path stroke="#8a4e26" stroke-width="2.6" stroke-linecap="round" d="M6 19L17 6"/><path fill="#c8d8f0" stroke="#1b1018" stroke-width="1.3" d="M12 4c4 0 7 3 6 7-3-1-5-3-6-7z"/>',
    wand:    '<path stroke="#a8682c" stroke-width="2.6" stroke-linecap="round" d="M5 19L15 9"/><polygon fill="#d48cff" stroke="#1b1018" stroke-width="1.3" points="17,3 20.5,6.5 17,10 13.5,6.5"/>',
    bow:     '<path fill="none" stroke="#c8822e" stroke-width="2.4" stroke-linecap="round" d="M8 4c7 3 7 13 0 16"/><path stroke="#dff8ff" stroke-width="1.2" d="M8 4l-3 8 3 8"/><path stroke="#6ee8ff" stroke-width="1.8" d="M4 12h16"/><polygon fill="#ffd34d" points="21,12 17,9.5 18,12 17,14.5"/>',
    pendant: '<path fill="none" stroke="#ffd34d" stroke-width="1.8" d="M7 4c0 4 2.5 5 5 5s5-1 5-5"/><circle cx="12" cy="14.5" r="5" fill="#ffd34d" stroke="#1b1018" stroke-width="1.3"/><polygon fill="#5ce1ff" points="12,11 14.8,14.5 12,18 9.2,14.5"/>',
    armor:   '<path fill="#7c96c8" stroke="#1b1018" stroke-width="1.4" d="M6 5h12l-1 13-5 3-5-3z"/><path fill="#ffd34d" stroke="#1b1018" stroke-width="1.1" d="M3 8a3 3 0 0 1 3-3v5L3 8zm18 0a3 3 0 0 0-3-3v5l3-2z"/>',
    boots:   '<path fill="#a45c34" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" d="M7 5h6v8l5 2a2 2 0 0 1 0 4H7V5z"/><rect x="7" y="5" width="6" height="3" fill="#ffd34d"/>',
    magic:   '<circle cx="12" cy="11" r="6.5" fill="#c870ff" stroke="#1b1018" stroke-width="1.4"/><circle cx="10" cy="9" r="2" fill="#fff" opacity=".8"/><path fill="#7a3eb8" stroke="#1b1018" stroke-width="1.2" d="M6 19h12l-1-3H7z"/>',
    pet:     '<circle cx="12" cy="14.5" r="4.2" fill="#ff9cb8" stroke="#1b1018" stroke-width="1.3"/><circle cx="7" cy="9.5" r="2" fill="#ff9cb8" stroke="#1b1018" stroke-width="1.1"/><circle cx="11" cy="7" r="2" fill="#ff9cb8" stroke="#1b1018" stroke-width="1.1"/><circle cx="15" cy="7.5" r="2" fill="#ff9cb8" stroke="#1b1018" stroke-width="1.1"/><circle cx="17.5" cy="10.5" r="1.8" fill="#ff9cb8" stroke="#1b1018" stroke-width="1.1"/>',
    potion:  '<rect x="9.5" y="3" width="5" height="3" rx="1" fill="#ffd34d" stroke="#1b1018" stroke-width="1.2"/><path fill="#52e898" stroke="#1b1018" stroke-width="1.4" d="M9.5 6h5v3l4 6.5A3 3 0 0 1 16 20H8a3 3 0 0 1-2.5-4.5L9.5 9V6z"/>',
    skull:   '<circle cx="12" cy="10.5" r="6.5" fill="#f0f4ff" stroke="#1b1018" stroke-width="1.4"/><rect x="9" y="15.5" width="6" height="4" rx="1" fill="#f0f4ff" stroke="#1b1018" stroke-width="1.2"/><circle cx="9.8" cy="10.5" r="1.5" fill="#1b1018"/><circle cx="14.2" cy="10.5" r="1.5" fill="#1b1018"/>',
    bomb:    '<circle cx="11" cy="14" r="6.5" fill="#3a4258" stroke="#1b1018" stroke-width="1.4"/><path stroke="#ff7a28" stroke-width="2" d="M15 9l3-3"/><polygon fill="#ffd34d" points="18,3 20,6 22,5 19,8 20,10 17,8"/>',
    crystal: '<polygon fill="#5ce1ff" stroke="#1b1018" stroke-width="1.4" points="12,2.5 20,9 12,21.5 4,9"/><polygon fill="#d8f9ff" points="12,4 16,9 12,18" opacity=".6"/>',
    clover:  '<circle cx="12" cy="7.5" r="3.5" fill="#3ee08e" stroke="#1b1018" stroke-width="1.2"/><circle cx="7.5" cy="12" r="3.5" fill="#3ee08e" stroke="#1b1018" stroke-width="1.2"/><circle cx="16.5" cy="12" r="3.5" fill="#3ee08e" stroke="#1b1018" stroke-width="1.2"/><path stroke="#1f9c64" stroke-width="2.2" d="M12 12v8"/>',
    ball:    '<circle cx="12" cy="12" r="8.5" fill="#fff" stroke="#1b1018" stroke-width="1.4"/><polygon fill="#2c3a58" points="12,8 15,10.5 14,14 10,14 9,10.5"/>',
    magnet:  '<path fill="none" stroke="#ff4838" stroke-width="4" stroke-linecap="round" d="M6.5 6v6a5.5 5.5 0 0 0 11 0V6"/><rect x="4.5" y="4.5" width="4" height="3" fill="#dce6f7" stroke="#1b1018" stroke-width="1"/><rect x="15.5" y="4.5" width="4" height="3" fill="#dce6f7" stroke="#1b1018" stroke-width="1"/>',
    clock:   '<circle cx="12" cy="12" r="8.5" fill="#6aa8ff" stroke="#1b1018" stroke-width="1.4"/><path stroke="#fff" stroke-width="2" stroke-linecap="round" d="M12 7.5V12l3.5 2"/>',
    dice:    '<rect x="4" y="4" width="16" height="16" rx="3.5" fill="#fff8e8" stroke="#1b1018" stroke-width="1.4"/><circle cx="8.5" cy="8.5" r="1.4" fill="#e23828"/><circle cx="12" cy="12" r="1.4" fill="#1b1018"/><circle cx="15.5" cy="15.5" r="1.4" fill="#e23828"/>',
    sliders: '<path stroke="#a8c4f0" stroke-width="2" stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2.3" fill="#ffd34d" stroke="#1b1018" stroke-width="1.1"/><circle cx="15" cy="12" r="2.3" fill="#4aa8ff" stroke="#1b1018" stroke-width="1.1"/><circle cx="10" cy="17" r="2.3" fill="#3ee08e" stroke="#1b1018" stroke-width="1.1"/>',
    ticket:  '<path fill="#ff8448" stroke="#1b1018" stroke-width="1.4" d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4V7z"/><polygon fill="#ffd34d" points="12,8.5 13.5,11 16,11.4 14,13 14.5,15.5 12,14.2 9.5,15.5 10,13 8,11.4 10.5,11"/>',
    box:     '<polygon fill="#d8a25e" stroke="#1b1018" stroke-width="1.4" stroke-linejoin="round" points="12,3 21,7.5 21,16.5 12,21 3,16.5 3,7.5"/><path fill="none" stroke="#1b1018" stroke-width="1.2" d="M3 7.5L12 12l9-4.5M12 12v9"/>',
    eye:     '<path fill="#8ce0ff" stroke="#1b1018" stroke-width="1.4" d="M2.5 12s4-6.5 9.5-6.5S21.5 12 21.5 12s-4 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3" fill="#2c4ca8"/>',
    trident: '<path fill="none" stroke="#ffd34d" stroke-width="2.2" stroke-linecap="round" d="M12 3v18M7 5v5a5 5 0 0 0 10 0V5"/>',
    thumbsup:'<path fill="#ffd34d" stroke="#1b1018" stroke-width="1.3" stroke-linejoin="round" d="M7 10v10H4V10h3zm2 0l3.5-6.5c.8-1 2.2-.3 2.2 1V9h4.5a2 2 0 0 1 2 2.4l-1.2 6.5a2 2 0 0 1-2 1.7H9V10z"/>',
    dotb:    '<circle cx="12" cy="12" r="8" fill="#3a8aff" stroke="#1b1018" stroke-width="1.4"/>',
    dotr:    '<circle cx="12" cy="12" r="8" fill="#ff4d4d" stroke="#1b1018" stroke-width="1.4"/>',
    dotn:    '<circle cx="12" cy="12" r="8" fill="#ffd34d" stroke="#1b1018" stroke-width="1.4"/>',
    one:     '<circle cx="12" cy="12" r="9" fill="#3a8aff" stroke="#1b1018" stroke-width="1.3"/><path stroke="#fff" stroke-width="2.4" stroke-linecap="round" d="M10.5 9l1.8-1.5v9"/>',
    two:     '<circle cx="12" cy="12" r="9" fill="#b86bff" stroke="#1b1018" stroke-width="1.3"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 2-5 4-5 6.5h5"/>',
    avatar:  '<circle cx="12" cy="8.5" r="4" fill="#ffd8b8" stroke="#1b1018" stroke-width="1.3"/><path fill="#4a90ff" stroke="#1b1018" stroke-width="1.3" d="M5 20c0-3.8 3.2-6 7-6s7 2.2 7 6"/>',
    user:    '<circle cx="12" cy="8.5" r="4" fill="#ffd8b8" stroke="#1b1018" stroke-width="1.3"/><path fill="#4a90ff" stroke="#1b1018" stroke-width="1.3" d="M5 20c0-3.8 3.2-6 7-6s7 2.2 7 6"/>',
  };
  EB.ico = (id, cls = '') => {
    const body = EB.ICO[id] || EB.ICO.sparkle;
    return `<svg class="eb-i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  };
  EB.hydrateIcons = (root = document) => {
    root.querySelectorAll('[data-ico]').forEach(el => {
      el.innerHTML = EB.ico(el.dataset.ico);
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => EB.hydrateIcons(document));
  else EB.hydrateIcons(document);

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
