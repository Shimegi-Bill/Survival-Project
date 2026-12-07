/* ============================================================
   元素亂鬥 — 美術包系統、高精 2D 角色/寵物/怪物、8 主題地圖、小地圖與主渲染
   ============================================================ */
(function () {
  'use strict';
  const EB = window.EB = window.EB || {};
  const { TAU, clamp, lerp, rand, pick, hyp, easeIn, easeOut, $, rgba, mix, EL, EL_IDS, CH, CHM, MON, PETS, PETM, RANKS, KIND, melOf, chName } = EB;

  const cv = $('#cv');
  let ctx = cv ? cv.getContext('2d') : null;
  EB.W = 0; EB.H = 0; EB.DPR = 1;
  const cam = EB.cam = { x: 0, y: 0, z: 1 };

  /* ---------- 預渲染光暈與繪圖基本形（GAME-07） ---------- */
  const glowCache = {};
  const glowImg = EB.glowImg = function glowImg(col) {
    if (glowCache[col]) return glowCache[col];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.3, rgba(col, 0.55)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (glowCache[col] = c);
  };
  const glow = EB.glow = (c, x, y, size, col, a = 1) => { c.globalAlpha = a; c.drawImage(glowImg(col), x - size / 2, y - size / 2, size, size); c.globalAlpha = 1; };
  const ell = EB.ell = (c, x, y, rx, ry) => { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); c.fill(); };
  const circ = EB.circ = (c, x, y, r) => { c.beginPath(); c.arc(x, y, Math.max(0.1, r), 0, TAU); c.fill(); };
  const rrect = EB.rrect = (c, x, y, w, h, r) => {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath(); c.moveTo(x + rr, y); c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr); c.arcTo(x, y + h, x, y, rr); c.arcTo(x, y, x + w, y, rr); c.closePath();
  };
  function drawStar(c, x, y, r, colr) {
    c.fillStyle = colr; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath(); c.fill();
  }
  const outlineText = EB.outlineText = function outlineText(c, txt, x, y, size, colr, align = 'center') {
    c.font = `700 ${size}px Huninn, "PingFang HK", sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(0,0,0,.78)'; c.lineWidth = Math.max(3, size * 0.42); c.strokeText(txt, x, y);
    c.strokeStyle = '#120822'; c.lineWidth = Math.max(2, size * 0.24); c.strokeText(txt, x, y);
    c.fillStyle = colr; c.fillText(txt, x, y);
  };

  function mkRng(seed = 1337) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 內置 AI＋精繪資產預載器（支援本機外掛與離線容錯） ---------- */
  function safeDataURL(canvas, mime = 'image/png') {
    try { return canvas.toDataURL(mime); } catch (e) { return ''; }
  }
  function extArtBase() {
    try {
      const u = (localStorage.getItem('eb_ext_art_url') || '').trim();
      return u ? (u.endsWith('/') ? u : u + '/') : 'art/';
    } catch (e) { return 'art/'; }
  }
  function isCrossOriginUrl(url) {
    if (!/^https?:\/\//i.test(url)) return false;
    try { return new URL(url, location.href).origin !== location.origin; } catch (e) { return true; }
  }
  const BUILTIN = EB.BUILTIN = {
    ready: false, promise: null, sky: null, cardBack: null,
    channels: {}, tiles: {}, portraits: {}, cards: {}, pets: {}, cats: {},
    url(rel) { return extArtBase() + rel; },
  };
  let skyBackdropUrl = '';
  const chanArtCache = {}, thumbCache = {}, roomStageCache = {}, cardArtCache = {}, rankIconCache = {}, catArtCache = {};
  let cardBackCache = '', refreshTmr = 0;

  function scheduleBuiltinRefresh() {
    clearTimeout(refreshTmr);
    refreshTmr = setTimeout(() => {
      skyBackdropUrl = ''; cardBackCache = '';
      for (const k in chanArtCache) delete chanArtCache[k];
      for (const k in thumbCache) delete thumbCache[k];
      for (const k in roomStageCache) delete roomStageCache[k];
      for (const k in cardArtCache) delete cardArtCache[k];
      for (const k in catArtCache) delete catArtCache[k];
      if (EB.G && EB.G.map) EB.G.ground = EB.renderGround(EB.G.map);
      if (EB.applySkyBackdrop) EB.applySkyBackdrop();
      if (EB.refreshVisibleScreens) EB.refreshVisibleScreens();
      EB.needDraw = true;
    }, 60);
  }

  function loadBuiltinImg(rel, assign) {
    return new Promise(resolve => {
      const img = new Image(), url = BUILTIN.url(rel);
      if (isCrossOriginUrl(url)) img.crossOrigin = 'anonymous';
      let done = false;
      const fin = ok => { if (done) return; done = true; assign(ok ? img : null); if (ok) scheduleBuiltinRefresh(); resolve(ok); };
      img.onload = () => fin(img.naturalWidth > 0);
      img.onerror = () => fin(false);
      img.src = url;
    });
  }

  BUILTIN.reload = function reloadBuiltins() {
    BUILTIN.ready = false;
    const jobs = [
      loadBuiltinImg('bg/sky_islands.webp', im => { BUILTIN.sky = im; }),
      loadBuiltinImg('cards/card_back.webp', im => { BUILTIN.cardBack = im; }),
    ];
    for (const cid of ['beginner', 'hero', 'epic']) jobs.push(loadBuiltinImg(`channels/${cid}.webp`, im => { BUILTIN.channels[cid] = im; }));
    for (const tid of ['arena', 'dragon_shrine', 'ice_cave', 'village', 'lava_canyon', 'pirate_ship']) {
      jobs.push(loadBuiltinImg(`tiles/${tid}.webp`, im => { BUILTIN.tiles[tid] = im; }));
    }
    for (const ch of (CH || [])) jobs.push(loadBuiltinImg(`portraits/${ch.id}.png`, im => { BUILTIN.portraits[ch.id] = im; }));
    for (const kid of ['axe', 'sword', 'wand', 'bow', 'shield', 'pendant', 'armor', 'boots', 'magic']) {
      jobs.push(loadBuiltinImg(`cards/k_${kid}.png`, im => { BUILTIN.cards[kid] = im; }));
    }
    for (const p of (PETS || [])) jobs.push(loadBuiltinImg(`pets/${p.id}.png`, im => { BUILTIN.pets[p.id] = im; }));
    for (const cat of ['bigmatch', 'quest', 'enjoy', 'battle', 'train']) {
      jobs.push(loadBuiltinImg(`ui/cat_${cat}.webp`, im => { BUILTIN.cats[cat] = im; }));
    }
    BUILTIN.promise = Promise.all(jobs).then(() => { BUILTIN.ready = true; scheduleBuiltinRefresh(); return true; });
    return BUILTIN.promise;
  };
  BUILTIN.reload();

  /* ---------- 2003 日系奇幻浮空島天空全景＆頻道場景圖（優先使用 art/ 實景原畫） ---------- */

  function drawCloudBank(g, cx, cy, sc, r) {
    g.save(); g.translate(cx, cy); g.scale(sc, sc);
    g.fillStyle = 'rgba(130,206,255,.55)';
    for (const [ox, oy, rx, ry] of [[-42, 8, 34, 16], [0, 10, 48, 19], [46, 8, 32, 15]]) ell(g, ox, oy, rx, ry);
    g.fillStyle = '#ffffff';
    for (const [ox, oy, rx, ry] of [[-38, 2, 30, 17], [-10, -8, 34, 24], [22, -4, 30, 20], [44, 4, 24, 15]]) ell(g, ox, oy, rx, ry);
    g.restore();
  }

  function drawSkyIsland(g, x, y, sc, flip = 1) {
    g.save(); g.translate(x, y); g.scale(sc * flip, sc);
    // 塊狀浮空懸崖岩石底座
    g.fillStyle = '#422510'; g.strokeStyle = '#241207'; g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-165, 0); g.lineTo(-142, 74); g.lineTo(-96, 128); g.lineTo(-40, 172); g.lineTo(18, 154);
    g.lineTo(68, 192); g.lineTo(122, 132); g.lineTo(156, 68); g.lineTo(168, 0); g.closePath();
    g.fill(); g.stroke();
    // 岩層受光塊面
    g.fillStyle = '#734822';
    g.beginPath(); g.moveTo(-152, 2); g.lineTo(-124, 72); g.lineTo(-42, 148); g.lineTo(-22, 76); g.lineTo(-68, 2); g.closePath(); g.fill();
    g.fillStyle = '#996532';
    g.beginPath(); g.moveTo(-120, 4); g.lineTo(-92, 60); g.lineTo(-48, 86); g.lineTo(-42, 4); g.closePath(); g.fill();
    g.fillStyle = '#5e3819';
    g.beginPath(); g.moveTo(10, 4); g.lineTo(-4, 98); g.lineTo(58, 156); g.lineTo(106, 114); g.lineTo(138, 4); g.closePath(); g.fill();
    // 微型浮空瀑布流
    g.fillStyle = 'rgba(130,235,255,.82)'; g.fillRect(62, 6, 16, 166);
    g.fillStyle = '#ffffff'; g.fillRect(66, 6, 5, 162);
    ell(g, 70, 172, 18, 7);
    // 翠綠青苔與草坪頂層
    g.fillStyle = '#287a1c';
    g.beginPath(); g.moveTo(-174, 4); g.quadraticCurveTo(-90, 22, 0, 14); g.quadraticCurveTo(95, 22, 176, 2);
    g.lineTo(166, -18); g.lineTo(-162, -18); g.closePath(); g.fill();
    g.fillStyle = '#5bd22c'; ell(g, 0, -14, 174, 34);
    g.fillStyle = '#8ff249'; ell(g, -34, -19, 120, 22);
    // 樹冠灌木
    for (const [tx, ty, tr] of [[-98, -32, 34], [-58, -44, 40], [-14, -26, 28], [108, -28, 32]]) {
      g.fillStyle = '#24751b'; circ(g, tx, ty + 6, tr);
      g.fillStyle = '#48b82c'; circ(g, tx - 3, ty, tr * 0.9);
      g.fillStyle = '#8ef04e'; circ(g, tx - 8, ty - tr * 0.25, tr * 0.55);
    }
    // 草地碎花點綴
    for (const [fx, fy, fc] of [[-120, -10, '#fff27a'], [-40, -6, '#ffffff'], [32, -14, '#ff98be'], [80, -8, '#fff27a']]) {
      g.fillStyle = fc; circ(g, fx, fy, 4);
    }
    g.restore();
  }

  EB.renderSkyBackdrop = function renderSkyBackdrop() {
    if (BUILTIN.sky && BUILTIN.sky.naturalWidth > 0) return BUILTIN.url('bg/sky_islands.webp');
    if (skyBackdropUrl) return skyBackdropUrl;
    const W = 960, H = 540, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0774e8');
    sky.addColorStop(0.45, '#34b5ff');
    sky.addColorStop(0.82, '#a8e8ff');
    sky.addColorStop(1, '#e8fbff');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);

    // 淡柔彩虹弧光（右上遠空）
    const rbCols = ['#ff5e6c', '#ffa63a', '#ffe84d', '#5de86e', '#46c6ff', '#9f78ff'];
    g.save();
    rbCols.forEach((colr, idx) => {
      g.strokeStyle = colr; g.globalAlpha = 0.14; g.lineWidth = 11;
      g.beginPath(); g.arc(W * 0.72, H * 0.88, 490 - idx * 10, Math.PI * 1.12, Math.PI * 1.72); g.stroke();
    });
    g.restore();

    // 蓬鬆積雲層
    drawCloudBank(g, 150, 118, 1.35);
    drawCloudBank(g, 430, 88, 1.15);
    drawCloudBank(g, 760, 128, 1.45);
    drawCloudBank(g, 600, 196, 1.05);

    // 遠景青翠山脈剪影（GAME-36 大氣遠景層次）
    g.fillStyle = '#6ec8b8';
    g.beginPath(); g.moveTo(0, H);
    for (const [mx, my] of [[0, 395], [140, 340], [280, 378], [470, 315], [640, 368], [820, 326], [960, 375], [960, H]]) g.lineTo(mx, my);
    g.closePath(); g.fill();
    g.fillStyle = '#4aa68a';
    g.beginPath(); g.moveTo(0, H);
    for (const [mx, my] of [[0, 435], [190, 390], [360, 428], [550, 378], [760, 415], [960, 392], [960, H]]) g.lineTo(mx, my);
    g.closePath(); g.fill();

    // 水平面雲霧柔光
    const mist = g.createLinearGradient(0, 360, 0, H);
    mist.addColorStop(0, 'rgba(232,251,255,0)');
    mist.addColorStop(1, 'rgba(232,251,255,.72)');
    g.fillStyle = mist; g.fillRect(0, 360, W, H - 360);

    // 左右兩側標誌性浮空草原島（保持正中央開揚）
    drawSkyIsland(g, 118, 336, 0.88, 1);
    drawSkyIsland(g, 854, 344, 0.82, -1);
    drawCloudBank(g, 240, 462, 1.25);
    drawCloudBank(g, 730, 472, 1.18);

    // 微型浮空小雲嶼（遠距點綴）
    for (const [sx, sy] of [[310, 248], [670, 232]]) {
      g.fillStyle = '#734a26'; g.beginPath(); g.moveTo(sx - 22, sy); g.lineTo(sx, sy + 20); g.lineTo(sx + 22, sy); g.closePath(); g.fill();
      g.fillStyle = '#6ce234'; ell(g, sx, sy - 2, 24, 8);
    }
    return (skyBackdropUrl = safeDataURL(c, 'image/png'));
  };

  EB.applySkyBackdrop = function applySkyBackdrop() {
    try {
      const url = EB.renderSkyBackdrop();
      if (url) {
        const absUrl = url.startsWith('data:') ? url : new URL(url, location.href).href;
        document.documentElement.style.setProperty('--eb-sky-bg', `url("${absUrl}")`);
      }
    } catch (e) {}
  };

  EB.renderChannelArt = function renderChannelArt(chId) {
    if (BUILTIN.channels[chId] && BUILTIN.channels[chId].naturalWidth > 0) return BUILTIN.url(`channels/${chId}.webp`);
    if (chanArtCache[chId]) return chanArtCache[chId];
    const W = 240, H = 200, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    if (chId === 'beginner') {
      const sk = g.createLinearGradient(0, 0, 0, H);
      sk.addColorStop(0, '#1382f0'); sk.addColorStop(0.55, '#68d4ff'); sk.addColorStop(1, '#369e28');
      g.fillStyle = sk; g.fillRect(0, 0, W, H);
      drawCloudBank(g, 72, 42, 0.55); drawCloudBank(g, 185, 52, 0.45);
      // 日光斜射光束
      g.fillStyle = 'rgba(255,250,200,.18)';
      g.beginPath(); g.moveTo(20, 0); g.lineTo(95, 0); g.lineTo(185, H); g.lineTo(80, H); g.closePath(); g.fill();
      // 青翠草坪與蘑菇/史萊姆剪影
      g.fillStyle = '#40b828'; ell(g, 120, 170, 145, 72);
      g.fillStyle = '#7ce840'; ell(g, 110, 162, 120, 52);
      g.fillStyle = '#247218'; circ(g, 38, 108, 36); g.fillStyle = '#46b82e'; circ(g, 34, 102, 28);
      for (const [sx, sy, sc] of [[78, 152, '#4aa8ff'], [122, 146, '#ff6840'], [162, 156, '#48e090'], [196, 148, '#ffd34d']]) {
        g.fillStyle = 'rgba(0,0,0,.22)'; ell(g, sx, sy + 10, 12, 4);
        g.fillStyle = sc; g.beginPath(); g.arc(sx, sy, 11, Math.PI, 0); g.lineTo(sx + 11, sy + 9); g.quadraticCurveTo(sx, sy + 12, sx - 11, sy + 9); g.closePath(); g.fill();
        g.strokeStyle = '#180d22'; g.lineWidth = 1.6; g.stroke();
        g.fillStyle = '#fff'; circ(g, sx - 3, sy - 3, 2);
      }
    } else if (chId === 'hero') {
      const sk = g.createLinearGradient(0, 0, 0, H);
      sk.addColorStop(0, '#0a3a8a'); sk.addColorStop(0.55, '#2b8cff'); sk.addColorStop(1, '#78c8f2');
      g.fillStyle = sk; g.fillRect(0, 0, W, H);
      g.fillStyle = '#4270a8';
      for (let i = 0; i < 6; i++) {
        const px = i * 44; g.beginPath(); g.moveTo(px, H); g.lineTo(px + 22, 65 + (i % 2) * 28); g.lineTo(px + 48, H); g.closePath(); g.fill();
      }
      g.fillStyle = '#a8e4ff'; ell(g, 120, 178, 140, 58);
      g.fillStyle = '#dff6ff'; ell(g, 120, 170, 118, 42);
      for (const [cx, cy, h] of [[54, 148, 52], [186, 150, 56], [120, 134, 42]]) {
        g.fillStyle = '#48b8ff'; g.strokeStyle = '#102850'; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(cx, cy - h); g.lineTo(cx + 15, cy - 12); g.lineTo(cx, cy + 4); g.lineTo(cx - 15, cy - 12); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.55)';
        g.beginPath(); g.moveTo(cx, cy - h); g.lineTo(cx - 8, cy - 14); g.lineTo(cx, cy - 4); g.closePath(); g.fill();
      }
    } else {
      const sk = g.createLinearGradient(0, 0, 0, H);
      sk.addColorStop(0, '#3a0a10'); sk.addColorStop(0.55, '#9e2618'); sk.addColorStop(1, '#f07820');
      g.fillStyle = sk; g.fillRect(0, 0, W, H);
      // 熔岩河與黑曜石峭壁
      g.fillStyle = '#2a161a';
      g.beginPath(); g.moveTo(0, 95); g.lineTo(75, 118); g.lineTo(118, 92); g.lineTo(175, 120); g.lineTo(W, 95); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
      g.strokeStyle = '#ff9c28'; g.lineWidth = 14; g.lineCap = 'round';
      g.beginPath(); g.moveTo(30, H); g.quadraticCurveTo(95, 152, 120, 136); g.quadraticCurveTo(150, 160, 210, H); g.stroke();
      g.strokeStyle = '#ffe868'; g.lineWidth = 5; g.stroke(); g.lineCap = 'butt';
      // 炎龍皇剪影雙翼與發光雙眼
      g.fillStyle = '#18080a';
      g.beginPath(); g.moveTo(120, 88); g.lineTo(54, 42); g.lineTo(76, 98); g.lineTo(96, 118); g.lineTo(144, 118); g.lineTo(164, 98); g.lineTo(186, 42); g.closePath(); g.fill();
      g.fillStyle = '#ffd34d'; circ(g, 112, 86, 3.2); circ(g, 128, 86, 3.2);
    }
    return (chanArtCache[chId] = c.toDataURL('image/png'));
  };

  /* ---------- 美術包（完全兼容原版 art/ Sheet ＋ 本機單圖 IndexedDB eb_art v2） ---------- */
  const ART = EB.ART = { packs: {}, fx: null, imgs: {}, imgUrls: {} };
  const MON_ART_IDS = ['slime', 'bat', 'shroom', 'golem', 'boss', 'dummy', 'skel', 'skel_archer', 'skel_knight', 'gargoyle', 'treant', 'dragon'];
  const ART_SLOTS = EB.ART_SLOTS = () => [
    ...CH.map(c => ({ id: c.id, name: EB.chName(c), kind: 'char' })),
    ...MON_ART_IDS.map(k => ({ id: k, name: MON[k].name, kind: 'mon' })),
    { id: 'fx', name: '特效', kind: 'fx' },
  ];
  const CHAR_ACTIONS = { idle: 4, walk: 6, run: 6, melee: 7, shot: 4, magic: 4, skill: 4, guard: 2, hurt: 2, down: 3 };
  const MON_ACTIONS = { idle: 4, walk: 4, attack: 4, hurt: 2, down: 3 };
  const ACT_FALLBACK = {
    run: ['walk', 'idle'], walk: ['idle'], melee: ['attack', 'idle'], shot: ['attack', 'idle'],
    magic: ['shot', 'attack', 'idle'], skill: ['magic', 'shot', 'attack', 'idle'],
    guard: ['idle'], hurt: ['idle'], down: ['hurt', 'idle'], attack: ['melee', 'idle'], idle: [],
  };
  EB.clearArtCaches = () => {
    for (const k in cardArtCache) delete cardArtCache[k];
    for (const k in rankIconCache) delete rankIconCache[k];
    for (const k in thumbCache) delete thumbCache[k];
    for (const k in roomStageCache) delete roomStageCache[k];
    for (const k in catArtCache) delete catArtCache[k];
    skyBackdropUrl = ''; cardBackCache = '';
  };

  const validAtlas = EB.validAtlas = function validAtlas(a) {
    if (!a || typeof a !== 'object' || !a.actions || typeof a.actions !== 'object') return 'atlas.json 冇 actions';
    for (const [n, act] of Object.entries(a.actions)) {
      if (!Array.isArray(act.frames) || !act.frames.length) return `動作「${n}」冇 frames`;
      for (const fr of act.frames) {
        const list = Array.isArray(fr[0]) ? fr : [fr];
        if (![1, 5, 8].includes(list.length)) return `動作「${n}」每格要有 1、5 或者 8 個方向`;
        for (const r of list) if (!Array.isArray(r) || r.length < 6 || r.some(v => typeof v !== 'number')) return `動作「${n}」有格唔係 [x, y, 闊, 高, 腳底x, 腳底y]`;
      }
    }
    return '';
  };
  const setPack = EB.setPack = (id, atlas, img, src) => { const pk = { atlas, img, src }; if (id === 'fx') ART.fx = pk; else ART.packs[id] = pk; };
  const loadImg = url => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = url; });
  function artDB() {
    return new Promise((ok, no) => {
      try {
        const r = indexedDB.open('eb_art', 2);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('packs')) db.createObjectStore('packs', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' });
        };
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
      } catch (e) { no(e); }
    });
  }
  async function artDBdo(store, mode, fn) {
    const db = await artDB();
    return new Promise((ok, no) => { const tx = db.transaction(store, mode), st = tx.objectStore(store), r = fn(st); tx.oncomplete = () => ok(r && r.result); tx.onerror = () => no(tx.error); });
  }
  const artLocalAll = () => artDBdo('packs', 'readonly', st => st.getAll()).catch(() => []);
  const artImagesAll = () => artDBdo('images', 'readonly', st => st.getAll()).catch(() => []);
  EB.artLocalPut = rec => artDBdo('packs', 'readwrite', st => st.put(rec));
  EB.artLocalDel = id => artDBdo('packs', 'readwrite', st => st.delete(id));
  async function setCustomImage(id, blob) {
    if (ART.imgUrls[id] && ART.imgUrls[id].startsWith('blob:')) {
      try { URL.revokeObjectURL(ART.imgUrls[id]); } catch (e) {}
    }
    const url = URL.createObjectURL(blob);
    const img = await loadImg(url);
    ART.imgs[id] = img;
    ART.imgUrls[id] = url;
    EB.clearArtCaches();
  }
  EB.artImagePut = async (id, blob, name) => {
    await artDBdo('images', 'readwrite', st => st.put({ id, blob, name: name || id }));
    await setCustomImage(id, blob);
    EB.needDraw = true;
  };
  EB.artImageDel = async id => {
    await artDBdo('images', 'readwrite', st => st.delete(id)).catch(() => {});
    if (ART.imgUrls[id] && ART.imgUrls[id].startsWith('blob:')) {
      try { URL.revokeObjectURL(ART.imgUrls[id]); } catch (e) {}
    }
    delete ART.imgs[id]; delete ART.imgUrls[id];
    EB.clearArtCaches();
    EB.needDraw = true;
  };
  EB.artClearAll = async () => {
    await artDBdo('packs', 'readwrite', st => st.clear()).catch(() => {});
    await artDBdo('images', 'readwrite', st => st.clear()).catch(() => {});
    for (const k in ART.imgUrls) if (ART.imgUrls[k].startsWith('blob:')) try { URL.revokeObjectURL(ART.imgUrls[k]); } catch (e) {}
    ART.imgs = {}; ART.imgUrls = {};
    EB.clearArtCaches();
    await EB.loadArt();
  };
  EB.matchArtFilename = filename => {
    const base = String(filename || '').replace(/\.[^.]+$/, '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    const cDirect = base.replace(/^char_/, '');
    if (CHM[cDirect]) return 'char:' + cDirect;
    if (PETM[base]) return 'pet:' + base;
    if (PETM['pet_' + base]) return 'pet:pet_' + base;
    const mDirect = base.replace(/^mon_/, '');
    if (MON[mDirect]) return 'mon:' + mDirect;
    const cm = base.match(/^(?:card_)?(fire|water|wind|earth)_(axe|sword|wand|bow|shield|pendant|armor|boots|magic)$/);
    if (cm) return `card:${cm[1]}:${cm[2]}`;
    const rm = base.match(/^rank_?(\d{1,2})$/);
    if (rm && +rm[1] >= 0 && +rm[1] < RANKS.length) return 'rank:' + (+rm[1]);
    return null;
  };
  EB.loadArt = async function loadArt() {
    ART.packs = {}; ART.fx = null;
    for (const k in ART.imgUrls) if (ART.imgUrls[k].startsWith('blob:')) try { URL.revokeObjectURL(ART.imgUrls[k]); } catch (e) {}
    ART.imgs = {}; ART.imgUrls = {};
    EB.clearArtCaches();
    if (location.protocol !== 'file:') {
      try {
        const r = await fetch('art/manifest.json', { cache: 'no-cache' });
        if (r.ok) {
          const m = await r.json();
          for (const id of (m.packs || [])) {
            try {
              const a = await (await fetch(`art/${id}/atlas.json`, { cache: 'no-cache' })).json();
              if (validAtlas(a)) continue;
              setPack(id, a, await loadImg(`art/${id}/${a.image || 'sheet.png'}`), 'repo');
            } catch (e) {}
          }
        }
      } catch (e) {}
    }
    for (const rec of (await artLocalAll()) || []) {
      try { const url = URL.createObjectURL(rec.blob); setPack(rec.id, rec.atlas, await loadImg(url), 'local'); } catch (e) {}
    }
    for (const rec of (await artImagesAll()) || []) {
      try { if (rec && rec.id && rec.blob) await setCustomImage(rec.id, rec.blob); } catch (e) {}
    }
    EB.needDraw = true;
  };

  const dir8 = a => (Math.round(-Math.atan2(Math.sin(a), Math.cos(a)) / (TAU / 8)) + 8) % 8;
  function artPick(atlas, name) {
    let n = name;
    if (!atlas.actions[n]) n = (ACT_FALLBACK[name] || []).find(x => atlas.actions[x]) || (atlas.actions.idle ? 'idle' : Object.keys(atlas.actions)[0]);
    return [n, atlas.actions[n]];
  }
  function artRect(frame, d, flipOne) {
    const list = Array.isArray(frame[0]) ? frame : [frame];
    if (list.length === 8) return [list[d], false];
    if (list.length === 5) { const map = [[0, 0], [1, 0], [2, 0], [1, 1], [0, 1], [4, 1], [3, 0], [4, 0]][d]; return [list[map[0]], !!map[1]]; }
    return [list[0], !!flipOne && (d >= 3 && d <= 5)];
  }
  function blitRect(c, img, r, x, y, sc, flip, alpha, flash) {
    const [sx, sy, w, h, ax, ay] = r;
    c.save(); c.translate(x, y); if (flip) c.scale(-1, 1);
    c.globalAlpha *= alpha;
    c.drawImage(img, sx, sy, w, h, -ax * sc, -ay * sc, w * sc, h * sc);
    if (flash) { c.globalCompositeOperation = 'lighter'; c.globalAlpha *= 0.6; c.drawImage(img, sx, sy, w, h, -ax * sc, -ay * sc, w * sc, h * sc); }
    c.restore();
  }
  function charAction(f) {
    if ((f.rot !== undefined && f.rot !== 0) || f.z > 0 || f.downT > 0) return ['down', f.downT > 0 ? 1 : 0.5];
    if (f.hurt > 0) return ['hurt', 1 - f.hurt / 0.24];
    if (f.guardT > 0 || f.grecT > 0) return ['guard', f.guardT > 0 ? 0 : 0.99];
    if (f.swing > 0) return ['melee', 1 - f.swing / (f.swMax || 0.574)];
    if (f.magT > 0) return ['magic', 1 - f.magT / (f.magMax || 0.45)];
    if (f.shotT > 0) return ['shot', 1 - f.shotT / (f.shotMax || 0.33)];
    if (f.sk) return ['skill', -1];
    if (f.moving) return [f.running ? 'run' : 'walk', -2];
    return ['idle', -1];
  }
  function frameIndex(act, prog, f) {
    const n = act.frames.length;
    if (prog >= 0) return Math.min(n - 1, Math.floor(prog * n));
    if (prog === -2) return Math.floor((f.walk || 0) / TAU * n) % n;
    return Math.floor(EB.NOW * (act.fps || 6) + (f.id || 0) * 0.37) % n;
  }

  /* ---------- 8+3 地圖地面預渲染、浮空島等距縮圖與舞台底圖 ---------- */
  const MAP_PALETTES = {
    arena:          { base: '#49a838', a: '#5cc246', b: '#398a2b', plat: '#e4d8bd', plat2: '#b3a17f', wall: '#4d361d', wtop: '#78db42' },
    ice_cave:       { base: '#d6ecff', a: '#eef7ff', b: '#b4d8f8', plat: '#86c8ff', plat2: '#4d92d6', wall: '#285690', wtop: '#e8f7ff' },
    dragon_shrine:  { base: '#6f7854', a: '#848e66', b: '#565e40', plat: '#c2b38c', plat2: '#827354', wall: '#3c3e26', wtop: '#9ea878' },
    fairy_forest:   { base: '#3d9844', a: '#50b458', b: '#2b7834', plat: '#86cc70', plat2: '#4e9444', wall: '#225224', wtop: '#68cf54' },
    village:        { base: '#ae9874', a: '#c4ae88', b: '#8e7a5a', plat: '#ddd0b6', plat2: '#a6967a', wall: '#54412c', wtop: '#d4b88c' },
    pirate_ship:    { base: '#af7236', a: '#c68846', b: '#915b26', plat: '#d49a58', plat2: '#7a481c', wall: '#0c6dc2', wtop: '#df9d52' },
    lava_canyon:    { base: '#4a2f2a', a: '#5e3c34', b: '#34201c', plat: '#7a5248', plat2: '#4a2f2a', wall: '#261314', wtop: '#844e42' },
    wind_sanctuary: { base: '#70b6da', a: '#90d0ee', b: '#569bc2', plat: '#e6f6ff', plat2: '#9cc8e0', wall: '#2d6288', wtop: '#f0faff' },
    pitch:          { base: '#42b046', a: '#4ec052', b: '#389b3c', wall: '#256028', wtop: '#78d868' },
    rink:           { base: '#dff2ff', a: '#f2f9ff', b: '#c6e2f8', wall: '#2b5888', wtop: '#9ed2ff' },
    track:          { base: '#465066', a: '#54607a', b: '#3a4254', wall: '#2c6838', wtop: '#72cf68' },
  };

  function tileKeyOf(theme) {
    if (theme === 'fairy_forest') return 'arena';
    if (theme === 'wind_sanctuary') return 'village';
    return BUILTIN.tiles[theme] ? theme : '';
  }

  EB.renderGround = function renderGround(M) {
    const c = document.createElement('canvas'); c.width = M.w; c.height = M.h;
    const g = c.getContext('2d'), T = MAP_PALETTES[M.theme] || MAP_PALETTES.arena;
    const rng = mkRng(M.w * 31 + M.h * 17 + (M.theme || '').length * 97);
    g.fillStyle = T.base; g.fillRect(0, 0, M.w, M.h);
    const tileImg = BUILTIN.tiles[tileKeyOf(M.theme)];
    const hasTile = !!(tileImg && tileImg.naturalWidth > 0 && M.theme !== 'pitch' && M.theme !== 'rink' && M.theme !== 'track');

    if (M.theme === 'pitch' || M.theme === 'rink') {
      const stripes = 12;
      for (let i = 0; i < stripes; i++) { g.fillStyle = i % 2 ? T.a : T.b; g.fillRect(i * M.w / stripes, 0, M.w / stripes + 1, M.h); }
      g.strokeStyle = M.theme === 'rink' ? 'rgba(42,115,216,.75)' : 'rgba(255,255,255,.92)'; g.lineWidth = 5;
      g.strokeRect(6, 6, M.w - 12, M.h - 12);
      g.beginPath(); g.moveTo(M.w / 2, 6); g.lineTo(M.w / 2, M.h - 6); g.stroke();
      g.beginPath(); g.arc(M.w / 2, M.h / 2, 110, 0, TAU); g.stroke();
      if (M.theme === 'rink') {
        g.strokeStyle = 'rgba(235,58,86,.72)'; g.lineWidth = 4;
        for (const x of [M.w * 0.25, M.w * 0.75]) {
          g.beginPath(); g.moveTo(x, 6); g.lineTo(x, M.h - 6); g.stroke();
          for (const y of [M.h * 0.28, M.h * 0.72]) { g.beginPath(); g.arc(x, y, 65, 0, TAU); g.stroke(); }
        }
      }
      g.fillStyle = M.theme === 'rink' ? '#2c74e6' : '#fff'; circ(g, M.w / 2, M.h / 2, 7.5);
      for (const s of [0, 1]) {
        const x = s ? M.w - 6 : 6, dir = s ? -1 : 1;
        g.strokeStyle = M.theme === 'rink' ? 'rgba(235,58,86,.8)' : 'rgba(255,255,255,.9)';
        g.strokeRect(s ? M.w - 6 - 220 : 6, M.h / 2 - 250, 220, 500);
        g.strokeRect(s ? M.w - 6 - 90 : 6, M.h / 2 - 150, 90, 300);
        g.beginPath(); g.arc(x + dir * 220, M.h / 2, 70, s ? Math.PI / 2 : -Math.PI / 2, s ? Math.PI * 1.5 : Math.PI / 2, false); g.stroke();
      }
      return c;
    }

    if (M.theme === 'track') {
      // 賽道方向箭咀與起終點線（GAME-33）
      g.fillStyle = '#409e38'; g.fillRect(0, 0, M.w, M.h);
      g.fillStyle = '#52bc46'; for (let i = 0; i < 40; i++) ell(g, rng() * M.w, rng() * M.h, 30 + rng() * 50, 16 + rng() * 24);
      g.fillStyle = T.base; rrect(g, 90, 90, M.w - 180, M.h - 180, 180); g.fill();
      g.strokeStyle = '#ffffffcc'; g.lineWidth = 7; rrect(g, 90, 90, M.w - 180, M.h - 180, 180); g.stroke();
      g.setLineDash([30, 22]); g.strokeStyle = '#ffe04aaa'; g.lineWidth = 5;
      rrect(g, 260, 220, M.w - 520, M.h - 440, 130); g.stroke();
      g.setLineDash([]);
      if (M.waypoints) {
        for (let i = 0; i < M.waypoints.length; i++) {
          const p0 = M.waypoints[i], p1 = M.waypoints[(i + 1) % M.waypoints.length];
          const a = Math.atan2(p1.y - p0.y, p1.x - p0.x);
          g.save(); g.translate(p0.x, p0.y); g.rotate(a);
          g.fillStyle = '#ffd845'; g.strokeStyle = '#201600'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(26, 0); g.lineTo(-14, -19); g.lineTo(-4, 0); g.lineTo(-14, 19); g.closePath(); g.fill(); g.stroke();
          g.restore();
        }
        const w0 = M.waypoints[0];
        for (let row = 0; row < 12; row++) for (let col = 0; col < 3; col++) {
          g.fillStyle = (row + col) % 2 ? '#ffffff' : '#1a1c28';
          g.fillRect(w0.x - 18 + col * 12, w0.y - 125 + row * 21, 12, 21);
        }
      }
      return c;
    }

    if (hasTile) {
      const pat = g.createPattern(tileImg, 'repeat');
      if (pat) {
        g.save(); g.scale(0.5, 0.5);
        g.fillStyle = pat; g.fillRect(0, 0, M.w * 2, M.h * 2);
        g.restore();
      }
      if (M.theme === 'fairy_forest') { g.fillStyle = 'rgba(28,125,62,.22)'; g.fillRect(0, 0, M.w, M.h); }
      else if (M.theme === 'wind_sanctuary') { g.fillStyle = 'rgba(72,175,235,.26)'; g.fillRect(0, 0, M.w, M.h); }
      const vig = g.createRadialGradient(M.w / 2, M.h / 2, M.h * 0.28, M.w / 2, M.h / 2, M.w * 0.65);
      vig.addColorStop(0, 'rgba(255,250,225,.05)'); vig.addColorStop(1, 'rgba(10,16,32,.22)');
      g.fillStyle = vig; g.fillRect(0, 0, M.w, M.h);
    } else if (M.theme === 'pirate_ship') {
      // 日光暖橡木甲板＋木釘線條
      g.fillStyle = T.base; g.fillRect(0, 0, M.w, M.h);
      for (let y = 0; y < M.h; y += 36) {
        g.fillStyle = (y / 36) % 2 ? T.a : T.b; g.fillRect(0, y, M.w, 33);
        g.fillStyle = 'rgba(255,230,175,.14)'; g.fillRect(0, y + 2, M.w, 5);
        g.fillStyle = '#3b210e'; g.fillRect(0, y + 33, M.w, 3);
        for (let x = ((y * 7) % 180) + 60; x < M.w; x += 210) {
          g.fillStyle = '#3b210e'; g.fillRect(x, y, 2.5, 33);
          g.fillStyle = '#281508'; circ(g, x - 8, y + 9, 2.2); circ(g, x - 8, y + 25, 2.2);
          circ(g, x + 9, y + 9, 2.2); circ(g, x + 9, y + 25, 2.2);
        }
      }
    } else if (M.theme === 'dragon_shrine' || M.theme === 'village' || M.theme === 'lava_canyon') {
      // 手繪暖色厚石磚／苔蘚石板（仿經典神殿＆石鎮磚地）
      g.fillStyle = T.wall; g.fillRect(0, 0, M.w, M.h);
      const sw = 56, sh = 40, cols = Math.ceil(M.w / sw) + 2, rows = Math.ceil(M.h / sh) + 2;
      for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
          const sx = q * sw + (r % 2 ? sw * 0.5 : 0) - 24 + (rng() - 0.5) * 6;
          const sy = r * sh - 12 + (rng() - 0.5) * 4;
          const w = sw - 5 + (rng() - 0.5) * 4, h = sh - 5 + (rng() - 0.5) * 4;
          const tint = rng();
          g.fillStyle = tint < 0.34 ? T.a : tint < 0.68 ? T.base : T.b;
          rrect(g, sx, sy, w, h, 9); g.fill();
          g.strokeStyle = 'rgba(18,14,10,.45)'; g.lineWidth = 2; g.stroke();
          g.fillStyle = M.theme === 'lava_canyon' ? 'rgba(255,190,140,.14)' : 'rgba(255,250,215,.22)';
          rrect(g, sx + 3, sy + 2, w - 8, 6, 3); g.fill();
          if (M.theme === 'dragon_shrine' && rng() < 0.24) {
            g.fillStyle = 'rgba(72,148,46,.38)'; ell(g, sx + w * 0.7, sy + h * 0.65, 9, 5);
          }
        }
      }
      if (M.theme === 'lava_canyon') {
        for (let i = 0; i < 26; i++) {
          const lx = rng() * M.w, ly = rng() * M.h;
          g.strokeStyle = '#ff6a18'; g.lineWidth = 5; g.lineCap = 'round';
          g.beginPath(); g.moveTo(lx, ly);
          let px = lx, py = ly;
          for (let k = 0; k < 4; k++) { px += (rng() - 0.5) * 56; py += (rng() - 0.5) * 38; g.lineTo(px, py); }
          g.stroke();
          g.strokeStyle = '#ffd942'; g.lineWidth = 2; g.stroke(); g.lineCap = 'butt';
        }
      }
    } else {
      // 日光青草地／冰洞／蒼風雲壇
      for (let i = 0; i < M.w * M.h / 8000; i++) {
        g.fillStyle = rng() < 0.55 ? T.a : T.b; g.globalAlpha = 0.32 + rng() * 0.45;
        ell(g, rng() * M.w, rng() * M.h, 24 + rng() * 78, 12 + rng() * 38);
      }
      g.globalAlpha = 1;
      if (M.theme === 'arena' || M.theme === 'ice_cave' || M.theme === 'wind_sanctuary') {
        g.strokeStyle = M.theme === 'ice_cave' ? 'rgba(255,255,255,.32)' : 'rgba(255,255,220,.14)';
        g.lineWidth = 2;
        for (let d = -M.h; d < M.w + M.h; d += 128) {
          g.beginPath(); g.moveTo(d, 0); g.lineTo(d + M.h * 0.72, M.h); g.stroke();
          g.beginPath(); g.moveTo(d + M.h * 0.72, 0); g.lineTo(d, M.h); g.stroke();
        }
      }
    }

    // 中央元素祭壇石台（暖色邊框＋發光四元素石印）
    const cx = M.w / 2, cy = M.h / 2, R = Math.min(M.w, M.h) * 0.27;
    g.fillStyle = 'rgba(0,0,0,.22)'; ell(g, cx + 4, cy + 10, R + 10, R * 0.8 + 10);
    g.fillStyle = T.plat2; ell(g, cx, cy + 6, R + 6, R * 0.8 + 6);
    g.fillStyle = T.plat; ell(g, cx, cy, R, R * 0.8);
    g.strokeStyle = '#241c14'; g.lineWidth = 3; g.beginPath(); g.ellipse(cx, cy, R, R * 0.8, 0, 0, TAU); g.stroke();
    g.strokeStyle = T.plat2; g.lineWidth = 2.5;
    for (let k = 1; k <= 3; k++) { g.beginPath(); g.ellipse(cx, cy, R * k / 3.4, R * 0.8 * k / 3.4, 0, 0, TAU); g.stroke(); }
    for (let a = 0; a < 16; a++) { const an = a * TAU / 16; g.beginPath(); g.moveTo(cx + Math.cos(an) * R * 0.3, cy + Math.sin(an) * R * 0.24); g.lineTo(cx + Math.cos(an) * R, cy + Math.sin(an) * R * 0.8); g.stroke(); }
    EL_IDS.forEach((e, i) => {
      const an = i * TAU / 4 + TAU / 8, px = cx + Math.cos(an) * R * 0.62, py = cy + Math.sin(an) * R * 0.5;
      g.fillStyle = rgba(EL[e].c, 0.72); circ(g, px, py, 20);
      g.strokeStyle = '#ffffffcc'; g.lineWidth = 2.2; g.beginPath(); g.arc(px, py, 20, 0, TAU); g.stroke();
      g.fillStyle = '#ffffff'; circ(g, px - 5, py - 5, 5);
    });

    // 地表區域（滑冰場、加速陣、回復徽記、強風帶、落雷區）
    for (const z of (M.zones || [])) {
      if (z.type === 'ice') {
        g.fillStyle = 'rgba(170,235,255,.68)'; rrect(g, z.x, z.y, z.w, z.h, 24); g.fill();
        g.strokeStyle = '#ffffffd8'; g.lineWidth = 4; rrect(g, z.x, z.y, z.w, z.h, 24); g.stroke();
      } else if (z.type === 'boost') {
        g.fillStyle = 'rgba(70,245,170,.3)'; circ(g, z.x, z.y, z.r);
        g.strokeStyle = '#b4ffe0'; g.lineWidth = 3.5; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke();
        g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(z.x + 18, z.y); g.lineTo(z.x - 10, z.y - 16); g.lineTo(z.x - 10, z.y + 16); g.closePath(); g.fill();
      } else if (z.type === 'healpad') {
        g.fillStyle = 'rgba(88,240,145,.32)'; circ(g, z.x, z.y, z.r);
        g.strokeStyle = '#c0ffcf'; g.lineWidth = 3.5; g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke();
        g.fillStyle = '#ffffff'; g.fillRect(z.x - 5, z.y - 16, 10, 32); g.fillRect(z.x - 16, z.y - 5, 32, 10);
      } else if (z.type === 'gust') {
        g.fillStyle = 'rgba(180,255,232,.18)'; rrect(g, z.x, z.y, z.w, z.h, 18); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.52)'; g.lineWidth = 2.5; g.setLineDash([12, 10]); rrect(g, z.x, z.y, z.w, z.h, 18); g.stroke(); g.setLineDash([]);
        const dir = (z.fx || 0) >= 0 ? 1 : -1;
        g.fillStyle = 'rgba(255,255,255,.58)';
        for (let gx = z.x + 90; gx < z.x + z.w - 60; gx += 160) {
          const gy = z.y + z.h / 2;
          g.beginPath(); g.moveTo(gx + 16 * dir, gy); g.lineTo(gx - 10 * dir, gy - 12); g.lineTo(gx - 10 * dir, gy + 12); g.closePath(); g.fill();
        }
      } else if (z.type === 'lightning') {
        g.fillStyle = 'rgba(255,220,70,.16)'; circ(g, z.x, z.y, z.r);
        g.strokeStyle = 'rgba(255,235,90,.65)'; g.lineWidth = 3; g.setLineDash([10, 8]); g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke(); g.setLineDash([]);
      }
    }

    // 日光草叢碎花與冰晶閃點裝飾
    for (let i = 0; i < M.w * M.h / 5200; i++) {
      const x = 32 + rng() * (M.w - 64), y = 32 + rng() * (M.h - 64);
      if (hyp((x - cx) / R, (y - cy) / (R * 0.8)) < 1.05) continue;
      if (M.theme === 'arena' || M.theme === 'fairy_forest') {
        g.strokeStyle = '#205e1a'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y - 8); g.moveTo(x, y); g.lineTo(x + 4, y - 9); g.stroke();
        if (rng() < 0.34) {
          const flc = ['#fff26a', '#ffffff', '#ff82ba', '#7ad8ff'][Math.floor(rng() * 4)];
          g.fillStyle = flc; circ(g, x + 5, y - 2, 3.2);
          g.fillStyle = '#ff9c20'; circ(g, x + 5, y - 2, 1.2);
        }
      } else if (M.theme === 'ice_cave') {
        g.fillStyle = '#ffffff'; g.globalAlpha = 0.82; circ(g, x, y, 1.5 + rng() * 2.2); g.globalAlpha = 1;
      }
    }
    return c;
  };

  EB.renderMapThumb = function renderMapThumb(mapDef) {
    if (thumbCache[mapDef.id]) return thumbCache[mapDef.id];
    const renderIso = useTile => {
      const W = 200, H = 136, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'), T = MAP_PALETTES[mapDef.theme] || MAP_PALETTES.arena;
      const cx = 100, cy = 54, rx = 86, ry = 42, depth = 25;
      const topP = [cx, cy - ry], rightP = [cx + rx, cy], botP = [cx, cy + ry], leftP = [cx - rx, cy];
      g.fillStyle = 'rgba(4,20,56,.26)'; ell(g, cx, cy + ry + depth + 4, 72, 12);
      const cliffL = mapDef.theme === 'ice_cave' || mapDef.theme === 'rink' ? '#5894cf' : mapDef.theme === 'pirate_ship' ? '#7a4b22' : '#734a24';
      const cliffR = mapDef.theme === 'ice_cave' || mapDef.theme === 'rink' ? '#36689e' : mapDef.theme === 'pirate_ship' ? '#4f2c12' : '#4a2c12';
      g.fillStyle = cliffL;
      g.beginPath(); g.moveTo(...leftP); g.lineTo(...botP); g.lineTo(botP[0], botP[1] + depth); g.lineTo(cx - rx * 0.52, cy + ry * 0.48 + depth * 0.72); g.lineTo(leftP[0] + 6, leftP[1] + depth * 0.56); g.closePath(); g.fill();
      g.fillStyle = cliffR;
      g.beginPath(); g.moveTo(...botP); g.lineTo(...rightP); g.lineTo(rightP[0] - 6, rightP[1] + depth * 0.56); g.lineTo(cx + rx * 0.52, cy + ry * 0.48 + depth * 0.72); g.lineTo(botP[0], botP[1] + depth); g.closePath(); g.fill();
      g.strokeStyle = '#18100c'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(...leftP); g.lineTo(leftP[0] + 6, leftP[1] + depth * 0.56); g.lineTo(cx - rx * 0.52, cy + ry * 0.48 + depth * 0.72); g.lineTo(botP[0], botP[1] + depth); g.lineTo(cx + rx * 0.52, cy + ry * 0.48 + depth * 0.72); g.lineTo(rightP[0] - 6, rightP[1] + depth * 0.56); g.lineTo(...rightP); g.stroke();

      g.save();
      g.beginPath(); g.moveTo(...topP); g.lineTo(...rightP); g.lineTo(...botP); g.lineTo(...leftP); g.closePath();
      g.fillStyle = T.base; g.fill(); g.clip();

      const tImg = useTile ? BUILTIN.tiles[tileKeyOf(mapDef.theme)] : null;
      if (tImg && tImg.naturalWidth > 0 && mapDef.theme !== 'pitch' && mapDef.theme !== 'rink' && mapDef.theme !== 'track') {
        g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.rotate(Math.PI / 4); g.scale(0.18, 0.18);
        const pat = g.createPattern(tImg, 'repeat');
        if (pat) { g.fillStyle = pat; g.fillRect(-1000, -1000, 2000, 2000); }
        g.restore();
      } else if (mapDef.theme === 'rink' && useTile && BUILTIN.tiles.ice_cave && BUILTIN.tiles.ice_cave.naturalWidth > 0) {
        g.save(); g.globalAlpha = 0.38; g.translate(cx, cy); g.scale(1, ry / rx); g.rotate(Math.PI / 4); g.scale(0.18, 0.18);
        const pat = g.createPattern(BUILTIN.tiles.ice_cave, 'repeat');
        if (pat) { g.fillStyle = pat; g.fillRect(-1000, -1000, 2000, 2000); }
        g.restore(); g.globalAlpha = 1;
      } else {
        g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1;
        for (let u = -0.6; u <= 0.6; u += 0.3) {
          g.beginPath(); g.moveTo(cx + u * rx - rx * 0.5, cy + u * ry + ry * 0.5); g.lineTo(cx + u * rx + rx * 0.5, cy + u * ry - ry * 0.5); g.stroke();
          g.beginPath(); g.moveTo(cx + u * rx - rx * 0.5, cy - u * ry - ry * 0.5); g.lineTo(cx + u * rx + rx * 0.5, cy - u * ry + ry * 0.5); g.stroke();
        }
      }
      const iso = (wx, wy) => {
        const nx = (wx / mapDef.w) - 0.5, ny = (wy / mapDef.h) - 0.5;
        return [cx + (nx - ny) * rx * 0.92, cy + (nx + ny) * ry * 0.92];
      };
      if (mapDef.theme === 'track') {
        g.strokeStyle = '#cfd8ea'; g.lineWidth = 12; g.beginPath(); g.ellipse(cx, cy, 48, 22, 0, 0, TAU); g.stroke();
      } else if (mapDef.theme === 'rink') {
        g.strokeStyle = 'rgba(42,115,216,.85)'; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(...iso(mapDef.w / 2, 0)); g.lineTo(...iso(mapDef.w / 2, mapDef.h)); g.stroke();
        g.beginPath(); g.ellipse(cx, cy, 14, 7, 0, 0, TAU); g.stroke();
        g.strokeStyle = 'rgba(235,58,86,.78)'; g.lineWidth = 1.4;
        for (const zx of [mapDef.w * 0.25, mapDef.w * 0.75]) {
          g.beginPath(); g.moveTo(...iso(zx, 0)); g.lineTo(...iso(zx, mapDef.h)); g.stroke();
        }
        g.fillStyle = '#2c74e6'; circ(g, cx, cy, 2.2);
      } else if (mapDef.theme === 'pitch') {
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(...iso(mapDef.w / 2, 0)); g.lineTo(...iso(mapDef.w / 2, mapDef.h)); g.stroke();
        g.beginPath(); g.ellipse(cx, cy, 14, 7, 0, 0, TAU); g.stroke();
      } else {
        g.fillStyle = T.plat || '#d8ceb2'; ell(g, cx, cy, 24, 12);
        for (let i = 0; i < 4; i++) {
          const a = i * TAU / 4, gx = cx + Math.cos(a) * 44, gy = cy + Math.sin(a) * 21;
          g.fillStyle = EL[EL_IDS[i]].c; ell(g, gx, gy, 7.5, 4);
          g.fillStyle = 'rgba(255,255,255,.65)'; ell(g, gx, gy - 1, 3.5, 1.8);
        }
      }
      for (const z of (mapDef.zones || [])) {
        const [zx, zy] = iso(z.x + (z.w || 0) / 2, z.y + (z.h || 0) / 2);
        g.fillStyle = z.type === 'ice' ? '#a6e4ff99' : z.type === 'boost' ? '#6dffb8aa' : z.type === 'healpad' ? '#62f298aa' : '#ffd84d66';
        ell(g, zx, zy, 18, 9);
      }
      for (const o of (mapDef.obs || []).slice(0, 10)) {
        const [ox, oy] = iso(o.x, o.y);
        if (o.k === 'house') {
          g.fillStyle = '#755c44'; g.fillRect(ox - 7, oy - 7, 14, 7);
          g.fillStyle = '#c84b36'; g.beginPath(); g.moveTo(ox - 9, oy - 7); g.lineTo(ox, oy - 13); g.lineTo(ox + 9, oy - 7); g.closePath(); g.fill();
        } else if (o.k === 'tree') {
          g.fillStyle = '#2d8a34'; circ(g, ox, oy - 5, 6); g.fillStyle = '#6fe052'; circ(g, ox - 1.5, oy - 6, 3.2);
        } else if (o.k === 'crystal') {
          g.fillStyle = '#5ac8ff'; g.beginPath(); g.moveTo(ox, oy - 10); g.lineTo(ox + 5, oy - 2); g.lineTo(ox, oy + 2); g.lineTo(ox - 5, oy - 2); g.closePath(); g.fill();
        } else if (o.k === 'mast' || o.k === 'pillar' || o.k === 'totem') {
          g.fillStyle = T.wtop; g.fillRect(ox - 3, oy - 11, 6, 11);
        } else {
          g.fillStyle = T.plat2 || '#8a867c'; circ(g, ox, oy - 2, 4);
        }
      }
      g.restore();

      g.strokeStyle = T.wtop || '#8ae658'; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(...topP); g.lineTo(...rightP); g.lineTo(...botP); g.lineTo(...leftP); g.closePath(); g.stroke();
      g.strokeStyle = '#18100c'; g.lineWidth = 1.6; g.stroke();
      return safeDataURL(c, 'image/png');
    };
    const u = renderIso(true) || renderIso(false);
    return (thumbCache[mapDef.id] = u);
  };

  EB.renderRoomStageBg = function renderRoomStageBg(mapDef) {
    if (!mapDef) return '';
    if (roomStageCache[mapDef.id]) return roomStageCache[mapDef.id];
    const W = 480, H = 270, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), T = MAP_PALETTES[mapDef.theme] || MAP_PALETTES.arena;
    g.fillStyle = T.wall; g.fillRect(0, 0, W, H);
    // 等距景觀地面與中央競技平台
    g.save();
    g.translate(W / 2, H * 0.52);
    g.scale(1, 0.52);
    g.rotate(Math.PI / 4);
    for (let gx = -5; gx <= 5; gx++) for (let gy = -5; gy <= 5; gy++) {
      g.fillStyle = (gx + gy) % 2 ? T.a : T.b;
      g.fillRect(gx * 52, gy * 52, 48, 48);
    }
    g.fillStyle = T.plat || '#ddd2b6'; g.fillRect(-104, -104, 208, 208);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4; g.strokeRect(-104, -104, 208, 208);
    g.restore();
    // 四元素閃光墊
    EL_IDS.forEach((e, i) => {
      const pos = [[175, 132], [305, 132], [240, 102], [240, 166]][i];
      g.fillStyle = rgba(EL[e].c, 0.5); ell(g, pos[0], pos[1], 32, 16);
      g.fillStyle = rgba(EL[e].c2, 0.65); ell(g, pos[0], pos[1], 14, 7);
    });
    // 柔光暗角令白色前景文字更易讀
    const vig = g.createRadialGradient(W / 2, H * 0.48, 40, W / 2, H / 2, W * 0.65);
    vig.addColorStop(0, 'rgba(10,24,64,.08)');
    vig.addColorStop(1, 'rgba(6,14,42,.58)');
    g.fillStyle = vig; g.fillRect(0, 0, W, H);
    return (roomStageCache[mapDef.id] = safeDataURL(c, 'image/png'));
  };

  function drawGround() {
    const G = EB.G, M = G.map, T = MAP_PALETTES[M.theme] || MAP_PALETTES.arena;
    const vx0 = cam.x - EB.W / 2 / cam.z, vy0 = cam.y - EB.H / 2 / cam.z, vw = EB.W / cam.z, vh = EB.H / cam.z;
    if (M.theme === 'pirate_ship') {
      const sea = ctx.createLinearGradient(0, vy0, 0, vy0 + vh);
      sea.addColorStop(0, '#0a70d0'); sea.addColorStop(1, '#064a96');
      ctx.fillStyle = sea; ctx.fillRect(vx0 - 10, vy0 - 10, vw + 20, vh + 20);
      ctx.strokeStyle = 'rgba(220,248,255,.36)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const wy = -60 + (i * 120), wx = ((EB.NOW * 36 + i * 240) % (M.w + 300)) - 150;
        if (wy > -10 && wy < M.h + 10 && wx > 0 && wx < M.w) continue;
        ctx.beginPath(); ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + 28, wy - 8, wx + 56, wy); ctx.stroke();
      }
      ctx.lineCap = 'butt';
    } else {
      ctx.fillStyle = T.wall; ctx.fillRect(vx0 - 10, vy0 - 10, vw + 20, vh + 20);
    }
    const sx = Math.max(0, vx0), sy = Math.max(0, vy0), ex = Math.min(M.w, vx0 + vw), ey = Math.min(M.h, vy0 + vh);
    if (ex > sx && ey > sy && G.ground) ctx.drawImage(G.ground, sx, sy, ex - sx, ey - sy, sx, sy, ex - sx, ey - sy);
    // 立體厚實浮空舞台邊牆
    ctx.fillStyle = T.wtop; ctx.fillRect(-26, -34, M.w + 52, 26);
    ctx.fillStyle = mix(T.wall, '#000000', 0.2); ctx.fillRect(-26, -10, M.w + 52, 10);
    ctx.fillStyle = T.wtop; ctx.fillRect(-26, M.h, M.w + 52, 18);
    ctx.fillStyle = mix(T.wall, '#000000', 0.42); ctx.fillRect(-26, M.h + 18, M.w + 52, 26);
    ctx.fillStyle = T.wtop; ctx.fillRect(-26, -34, 20, M.h + 52); ctx.fillRect(M.w + 6, -34, 20, M.h + 52);
    ctx.strokeStyle = '#18100c'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, M.w, M.h);
    if (M.theme === 'track' && M.waypoints) {
      const w0 = M.waypoints[0];
      outlineText(ctx, '起點 / 終點', w0.x, w0.y - 140, 18, '#ffd845');
    }
    if (M.theme === 'pitch' || M.theme === 'rink') drawGoals(false);
  }

  function drawGoals(front) {
    const G = EB.G, M = G.map, gy0 = M.h / 2 - M.gh, gy1 = M.h / 2 + M.gh;
    for (const s of [0, 1]) {
      const x0 = s ? M.w : 0, x1 = s ? M.w + M.gd : -M.gd;
      if (!front) {
        ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(Math.min(x0, x1), gy0, M.gd, gy1 - gy0);
        ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 1.5;
        for (let y = gy0; y <= gy1; y += 14) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
        for (let k = 0; k <= 4; k++) { const x = lerp(x0, x1, k / 4); ctx.beginPath(); ctx.moveTo(x, gy0); ctx.lineTo(x, gy1); ctx.stroke(); }
        ctx.fillStyle = s ? 'rgba(232,51,79,.45)' : 'rgba(47,109,255,.45)'; ctx.fillRect(Math.min(x0, x1), gy0 - 4, M.gd, 4);
      } else {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x0, gy0); ctx.lineTo(x0, gy0 - 46); ctx.lineTo(x0, gy1 - 46); ctx.lineTo(x0, gy1); ctx.stroke();
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.65)';
        ctx.beginPath(); ctx.moveTo(x0, gy0 - 46); ctx.lineTo(x1, gy0 - 30); ctx.lineTo(x1, gy1 - 30); ctx.lineTo(x0, gy1 - 46); ctx.stroke();
        ctx.lineCap = 'butt';
      }
    }
  }

  /* ---------- 障礙物（漫畫粗邊賽璐璐風格：石頭、支柱、房屋、水井、結晶、樹幹、貨箱、低矮樹籬） ---------- */
  function drawObs(o) {
    const G = EB.G, T = MAP_PALETTES[G.map.theme] || MAP_PALETTES.arena, OUT = '#1a101c';
    if (o.w != null) {
      const x0 = o.x - o.w / 2, y0 = o.y - o.h / 2;
      ctx.fillStyle = 'rgba(0,0,0,.3)'; rrect(ctx, x0 + 6, y0 + 8, o.w, o.h, 8); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
      if (o.k === 'house') {
        ctx.fillStyle = '#e6d8bd'; rrect(ctx, x0, y0 - 22, o.w, o.h + 22, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#755032'; ctx.fillRect(x0 + 8, y0 - 10, 8, o.h + 10); ctx.fillRect(x0 + o.w - 16, y0 - 10, 8, o.h + 10);
        ctx.fillStyle = '#ffd666'; rrect(ctx, o.x - 16, y0 + o.h * 0.45, 32, 22, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c94330'; rrect(ctx, x0 - 6, y0 - 36, o.w + 12, o.h * 0.68, 9); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,220,.26)'; ctx.fillRect(x0 + 6, y0 - 30, o.w - 12, 9);
      } else if (o.k === 'crate') {
        ctx.fillStyle = '#925d2c'; rrect(ctx, x0, y0 - 18, o.w, o.h + 18, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c48646'; rrect(ctx, x0 + 3, y0 - 16, o.w - 6, o.h - 4, 4); ctx.fill();
        ctx.strokeStyle = '#4e2c12'; ctx.lineWidth = 3; ctx.strokeRect(x0 + 6, y0 - 13, o.w - 12, o.h - 10);
      } else if (o.k === 'infield') {
        ctx.fillStyle = '#388e36'; rrect(ctx, x0, y0, o.w, o.h, 70); ctx.fill();
        ctx.strokeStyle = '#98ef78'; gBorder(x0, y0, o.w, o.h, 70);
      } else if (o.k === 'hedge') {
        ctx.fillStyle = '#24752c'; rrect(ctx, x0, y0 - 8, o.w, o.h + 8, 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#46b83e'; rrect(ctx, x0 + 3, y0 - 11, o.w - 6, o.h, 10); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,210,.25)';
        for (let lx = x0 + 18; lx < x0 + o.w - 14; lx += 34) ell(ctx, lx, y0 + o.h * 0.24 - 6, 12, 6);
      } else {
        ctx.fillStyle = T.plat2; rrect(ctx, x0, y0 - 22, o.w, o.h + 22, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = T.plat; rrect(ctx, x0 + 2, y0 - 22, o.w - 4, o.h - 4, 6); ctx.fill();
      }
      return;
    }

    ctx.fillStyle = 'rgba(0,0,0,.28)'; ell(ctx, o.x + 6, o.y + 4, o.r * 1.05, o.r * 0.55);
    ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
    if (o.k === 'well') {
      ctx.fillStyle = '#8d8b84'; circ(ctx, o.x, o.y - 6, o.r * 0.9);
      ctx.fillStyle = '#a8a298'; ctx.beginPath(); ctx.ellipse(o.x, o.y - 6, o.r * 0.92, o.r * 0.65, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2fa8ff'; ctx.beginPath(); ctx.ellipse(o.x, o.y - 8, o.r * 0.65, o.r * 0.42, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ell(ctx, o.x - 8, o.y - 10, o.r * 0.22, o.r * 0.1);
      return;
    }
    if (o.k === 'pillar' || o.k === 'totem' || o.k === 'mast') {
      const h = o.r * (o.k === 'mast' ? 3.2 : 2.5);
      ctx.fillStyle = o.k === 'mast' ? '#6b421f' : T.plat2; ctx.fillRect(o.x - o.r, o.y - h, o.r * 2, h); ctx.strokeRect(o.x - o.r, o.y - h, o.r * 2, h);
      ctx.fillStyle = o.k === 'mast' ? '#9e6834' : T.plat; ctx.beginPath(); ctx.ellipse(o.x, o.y - h, o.r, o.r * 0.45, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(o.x - o.r * 0.62, o.y - h + 4, o.r * 0.35, h - 8);
      if (o.k !== 'mast') {
        const e = EL[EL_IDS[(Math.round(o.x) >> 4) % 4]];
        ctx.globalCompositeOperation = 'lighter'; glow(ctx, o.x, o.y - h * 0.55, 52, e.c, 0.55 + 0.3 * Math.sin(EB.NOW * 2 + o.x)); ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = e.c2; circ(ctx, o.x, o.y - h * 0.55, 6);
      }
      return;
    }
    if (o.k === 'tree') {
      ctx.fillStyle = '#6c4424'; ctx.fillRect(o.x - 13, o.y - o.r * 1.4, 26, o.r * 1.4); ctx.strokeRect(o.x - 13, o.y - o.r * 1.4, 26, o.r * 1.4);
      ctx.fillStyle = '#28862a'; ctx.beginPath(); ctx.arc(o.x, o.y - o.r * 1.6, o.r * 1.15, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#4ec43c'; circ(ctx, o.x - 9, o.y - o.r * 1.75, o.r * 0.82);
      ctx.fillStyle = '#8ef058'; circ(ctx, o.x - 14, o.y - o.r * 1.92, o.r * 0.42);
      return;
    }
    if (o.k === 'crystal') {
      ctx.fillStyle = '#48b8ff';
      ctx.beginPath(); ctx.moveTo(o.x, o.y - o.r * 1.9); ctx.lineTo(o.x + o.r, o.y - 6); ctx.lineTo(o.x, o.y + 8); ctx.lineTo(o.x - o.r, o.y - 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(245,252,255,.68)';
      ctx.beginPath(); ctx.moveTo(o.x, o.y - o.r * 1.85); ctx.lineTo(o.x - o.r * 0.48, o.y - 6); ctx.lineTo(o.x, o.y + 2); ctx.closePath(); ctx.fill();
      return;
    }
    const pts = o.pts || [1, 1, 1, 1, 1, 1, 1, 1, 1], n = pts.length, h = o.r * 0.9;
    const dark = G.map.theme === 'ice_cave' ? '#7ea6cc' : G.map.theme === 'lava_canyon' ? '#3a2224' : '#747882';
    const lite = G.map.theme === 'ice_cave' ? '#eef8ff' : G.map.theme === 'lava_canyon' ? '#6d4a4c' : '#b8beca';
    ctx.fillStyle = dark; ctx.beginPath();
    for (let i = 0; i < n; i++) { const a = i / n * TAU, x = o.x + Math.cos(a) * o.r * pts[i], y = o.y + Math.sin(a) * o.r * 0.6 * pts[i]; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill();
    const gr = ctx.createLinearGradient(o.x, o.y - h - o.r * 0.5, o.x, o.y);
    gr.addColorStop(0, lite); gr.addColorStop(1, dark);
    ctx.fillStyle = gr; ctx.beginPath();
    for (let i = 0; i < n; i++) { const a = i / n * TAU, x = o.x + Math.cos(a) * o.r * pts[i] * 0.95, y = o.y - h + Math.sin(a) * o.r * 0.55 * pts[i] + (Math.sin(a) > 0 ? h * 0.9 : 0); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ell(ctx, o.x - o.r * 0.25, o.y - h - o.r * 0.1, o.r * 0.35, o.r * 0.15);
  }
  function gBorder(x, y, w, h, r) {
    ctx.lineWidth = 4; rrect(ctx, x, y, w, h, r); ctx.stroke();
  }

  /* ---------- 12 原創角色、配色、寵物、立繪 ---------- */
  function lookOf(f) {
    const base = f.def.look || {};
    const pal = (f.def.palettes && f.def.palettes[f.pal || 0]) || null;
    return pal ? Object.assign({}, base, pal) : base;
  }

  function traceHeadPath(c, hy) {
    c.beginPath();
    c.arc(0, hy - 0.5, 14.2, Math.PI * 0.92, Math.PI * 2.08);
    c.bezierCurveTo(15.2, hy + 5, 10.5, hy + 14.2, 0, hy + 14.2);
    c.bezierCurveTo(-10.5, hy + 14.2, -15.2, hy + 5, -13.8, hy + 3.2);
    c.closePath();
  }

  function drawCharProc(c, f, alpha = 1) {
    const L = lookOf(f), el = EL[f.def.el || 'fire'], s = (f.r || 18) / 18;
    const fl = f.flash > 0 ? 0.7 : 0;
    const col = h => fl ? mix(h, '#ffffff', fl) : h;
    const fa = f.face, fx = Math.cos(fa), fy = Math.sin(fa);
    const back = fy < -0.4;
    const mv = f.moving && !((f.stun > 0) || (f.frz > 0) || (f.z > 0) || (f.downT > 0));
    const wk = mv ? Math.sin(f.walk) : 0;
    const fxSign = fx >= 0 ? 1 : -1;
    const strideX = mv ? Math.cos(f.walk) * 5.2 * fxSign : 0;
    const liftL = mv ? Math.max(0, Math.sin(f.walk)) * 3.8 : 0;
    const liftR = mv ? Math.max(0, -Math.sin(f.walk)) * 3.8 : 0;
    const bob = mv ? Math.abs(Math.sin(f.walk)) * 2.5 : Math.sin(EB.NOW * 3 + (f.id || 0)) * 0.9;
    const hoverLift = f.def.hover ? 8 + Math.sin(EB.NOW * 4 + (f.id || 0)) * 3 : 0;
    const jump = (f.sk && f.sk.id === 'quake' ? Math.sin((1 - f.sk.t / 0.34) * Math.PI) * 26 : f.spawnT > 0 ? f.spawnT * 30 : 0) + (f.z || 0) + hoverLift;

    c.save(); c.translate(f.x, f.y); c.scale(s, s);
    if (alpha < 1) c.globalAlpha = alpha;
    if (f.suctionR > 0) {
      c.strokeStyle = 'rgba(130,220,255,.22)'; c.lineWidth = 2; c.setLineDash([8, 8]);
      c.beginPath(); c.ellipse(0, 0, f.suctionR / s, f.suctionR / s * 0.72, 0, 0, TAU); c.stroke(); c.setLineDash([]);
    }
    if (f.isKing) {
      c.strokeStyle = 'rgba(255,220,70,.72)'; c.lineWidth = 2.6;
      c.beginPath(); c.ellipse(0, 1, 24, 10, 0, 0, TAU); c.stroke();
    }
    if (f.cos && f.cos.aura) drawCosFloor(c, f.cos, el);
    c.fillStyle = 'rgba(0,0,0,.32)'; ell(c, 0, 2, Math.max(7, 16 - jump * 0.12), Math.max(3, 6.5 - jump * 0.05));
    if (f.def.hover) {
      c.strokeStyle = rgba(el.c2, 0.65); c.lineWidth = 1.8;
      c.beginPath(); c.ellipse(0, 1, 16, 6, 0, 0, TAU); c.stroke();
    }

    c.translate(0, -jump);
    if (f.sk && f.sk.id === 'spin') c.rotate(Math.sin(EB.NOW * 30) * 0.15);
    const side = Math.cos(f.hurtA || 0) >= 0 ? 1 : -1;
    const lay = f.rot !== undefined ? f.rot : f.downT > 0 ? 1.35 * side : f.z > 0 ? clamp(f.z / 45, 0.25, 1.2) * side : 0;
    if (lay) { c.translate(0, -2); c.rotate(lay); c.translate(0, 2); }
    else if (f.hurt > 0) { const k = f.hurt / 0.24; c.rotate(side * 0.28 * k); c.scale(1 + 0.08 * k, 1 - 0.08 * k); }
    else if (f.swing > 0) { const p = 1 - f.swing / (f.swMax || 0.24), k = p < 0.3 ? -p / 0.3 * 0.4 : Math.sin(Math.min(1, (p - 0.3) / 0.4) * Math.PI); c.rotate(Math.cos(f.aim) * 0.16 * k); }
    if (f.recoil > 0) c.translate(-Math.cos(f.aim) * 3 * f.recoil / 0.1, -Math.sin(f.aim) * 2 * f.recoil / 0.1);

    const OUT = '#180b24'; c.lineWidth = 1.9; c.strokeStyle = OUT; c.lineJoin = 'round';
    if (!back) drawCape(c, L, bob, wk, fx, col, f.cos, el);

    // 2D 動態步態雙靴（前後交替擺幅＋抬腳高度）
    const shCol = L.shoe || '#482e24';
    for (const [x0, y0] of [[-6.5 + strideX, -3.5 - liftL], [6.5 - strideX, -3.5 - liftR]]) {
      c.fillStyle = col(shCol); c.strokeStyle = OUT; c.lineWidth = 1.85;
      c.beginPath(); c.ellipse(x0, y0, 5.8, 4.6, 0, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = col(mix(shCol, '#ffffff', 0.32)); ell(c, x0 - 1.5, y0 - 1.4, 2.3, 1.3);
    }

    const wa = weaponAngle(f);
    const wBehind = Math.sin(wa) < -0.25;
    if (wBehind) drawWeapon(c, f, L, wa, bob, col);

    // 後擺手（與步伐反向擺動）
    const rearArmX = -fxSign * 13, armSw = wk * 5;
    c.save(); c.strokeStyle = OUT; c.lineWidth = 1.65;
    c.fillStyle = col(mix(L.body, '#080418', 0.22));
    c.beginPath(); c.ellipse(rearArmX - strideX * 0.4, -15 - bob + armSw * 0.4, 4.2, 5.2, fxSign * 0.2, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = col(L.skin); circ(c, rearArmX - strideX * 0.6, -11 - bob + armSw * 0.5, 3.3); c.stroke();
    c.restore();

    // 賽璐璐英雄服飾身體、肩甲、亮帶＆元素核
    c.fillStyle = col(L.body); rrect(c, -12.5, -27 - bob, 25, 23, 8); c.fill();
    c.save(); c.clip();
    c.fillStyle = col(mix(L.body, '#080418', 0.28)); c.fillRect(3.5, -30 - bob, 11, 28);
    c.fillStyle = col(mix(L.body, '#ffffff', 0.28)); rrect(c, -12, -26 - bob, 8, 16, 4); c.fill();
    c.fillStyle = col(mix(L.body, '#ffffff', 0.34)); ell(c, 0, -24 - bob, 9.5, 4);
    c.restore();
    c.strokeStyle = OUT; c.lineWidth = 1.9; rrect(c, -12.5, -27 - bob, 25, 23, 8); c.stroke();
    // 立體肩甲
    for (const sd of [-1, 1]) {
      c.fillStyle = col(mix(L.body, L.trim || el.c2, 0.42));
      c.strokeStyle = OUT; c.lineWidth = 1.85;
      c.beginPath(); c.ellipse(sd * 12, -24 - bob, 4.8, 3.8, sd * 0.35, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.42)'; circ(c, sd * 12 - 1, -25 - bob, 1.3);
    }
    // 金扣戰腰帶＆元素胸徽（背面朝上時改為背面護甲紋）
    c.fillStyle = col(mix(L.body, '#080418', 0.32)); rrect(c, -12.5, -12 - bob, 25, 8, 4); c.fill();
    c.fillStyle = L.trim || el.c2; c.fillRect(-12, -13 - bob, 24, 3.2);
    if (!back) {
      c.strokeStyle = OUT; c.lineWidth = 1.65;
      c.fillStyle = '#ffe052'; rrect(c, -4, -14.5 - bob, 8, 5.5, 1.8); c.fill(); c.stroke();
      c.fillStyle = col(el.c); c.beginPath(); c.arc(0, -20.5 - bob, 3.6, 0, TAU); c.fill(); c.strokeStyle = '#ffffffcc'; c.lineWidth = 1.1; c.stroke();
      c.fillStyle = '#ffffff'; circ(c, -1.1, -21.6 - bob, 1.2);
    } else {
      c.strokeStyle = col(mix(L.trim || el.c2, '#ffffff', 0.35)); c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(-6, -24 - bob); c.lineTo(0, -17 - bob); c.lineTo(6, -24 - bob); c.stroke();
    }

    // 頭部（Q 版日系臉頰曲線＋修復先前的墨圈 BUG：重描 traceHeadPath）
    const hy = -39.5 - bob;
    if (L.acc === 'hood') { c.fillStyle = col(L.body); c.beginPath(); c.arc(0, hy, 17, 0, TAU); c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.8; c.stroke(); }
    c.fillStyle = col(L.skin);
    traceHeadPath(c, hy);
    c.fill();
    c.save(); c.clip();
    c.fillStyle = 'rgba(188,82,68,.18)'; ell(c, 5.5, hy + 9, 13, 8.5);
    c.restore();
    traceHeadPath(c, hy);
    c.strokeStyle = OUT; c.lineWidth = 1.85; c.stroke();
    drawHair(c, L, hy, fx, back, col);

    const ouch = f.hurt > 0 || f.z > 0 || f.downT > 0;
    if (!back && ouch) {
      const ex = fx * 5.2, ey = hy + 2.5;
      c.strokeStyle = OUT; c.lineWidth = 2; c.beginPath();
      c.moveTo(ex - 7.5, ey - 2.6); c.lineTo(ex - 3.6, ey); c.lineTo(ex - 7.5, ey + 2.6);
      c.moveTo(ex + 7.5, ey - 2.6); c.lineTo(ex + 3.6, ey); c.lineTo(ex + 7.5, ey + 2.6); c.stroke();
      c.fillStyle = '#a02a46'; ell(c, ex, ey + 6.8, 2.8, 2.3);
    } else if (!back) {
      const ex = fx * 5.2, ey = hy + 2 + Math.max(0, fy) * 1.4;
      const blink = (EB.NOW * 0.7 + (f.id || 0) * 0.37) % 4 < 0.08;
      if (blink || f.stun > 0) {
        c.strokeStyle = OUT; c.lineWidth = 2; c.beginPath();
        c.moveTo(ex - 7.4, ey); c.quadraticCurveTo(ex - 5, ey + 2, ex - 2.6, ey);
        c.moveTo(ex + 2.6, ey); c.quadraticCurveTo(ex + 5, ey + 2, ex + 7.4, ey); c.stroke();
      } else {
        // 大眼有神高光 anime 眼眸
        const irisCol = mix(el.c, '#1e2858', 0.35);
        for (const sd of [-1, 1]) {
          const cxE = ex + sd * 4.9;
          c.fillStyle = '#ffffff'; ell(c, cxE, ey, 2.8, 3.6);
          c.fillStyle = irisCol; ell(c, cxE + fx * 0.4, ey + 0.3, 2.1, 2.8);
          c.fillStyle = '#120820'; ell(c, cxE + fx * 0.4, ey + 0.5, 1.35, 1.8);
          c.strokeStyle = OUT; c.lineWidth = 1.75; c.beginPath(); c.ellipse(cxE, ey, 2.9, 3.6, 0, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
          // 雙白色眼神高光
          c.fillStyle = '#ffffff'; circ(c, cxE - 0.8, ey - 1.5, 1.1); circ(c, cxE + 0.9, ey + 1.3, 0.55);
          // 動感挑眉
          c.strokeStyle = col(mix(L.hair, '#140820', 0.5)); c.lineWidth = 1.25; c.beginPath();
          c.moveTo(cxE - 2.6, ey - 4.7 + sd * 0.2); c.lineTo(cxE + 2.6, ey - 5.1 - sd * 0.2); c.stroke();
        }
      }
      c.fillStyle = 'rgba(255,105,148,.42)'; ell(c, ex - 8.4, ey + 4.4, 2.7, 1.6); ell(c, ex + 8.4, ey + 4.4, 2.7, 1.6);
      if (f.atkT > 0 || f.flash > 0) { c.fillStyle = '#a02a46'; ell(c, ex, ey + 6.4, 2.2, 1.7); }
      else { c.strokeStyle = '#753430'; c.lineWidth = 1.3; c.beginPath(); c.arc(ex, ey + 5.2, 2.1, 0.2, Math.PI - 0.2); c.stroke(); }
    }
    drawAcc(c, L, hy, fx, back, col, el, bob);
    if (f.cos && f.cos.hat) drawCosHat(c, f.cos, hy, fx, col, el);
    if (back) drawCape(c, L, bob, wk, fx, col, f.cos, el);
    if (!wBehind) drawWeapon(c, f, L, wa, bob, col);

    if (f.isKing) {
      c.fillStyle = '#ffd845'; c.strokeStyle = '#5c3400'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(-10, hy - 15); c.lineTo(-12, hy - 27); c.lineTo(-4, hy - 20); c.lineTo(0, hy - 29); c.lineTo(4, hy - 20); c.lineTo(12, hy - 27); c.lineTo(10, hy - 15); c.closePath();
      c.fill(); c.stroke();
    }
    if (f.armor > 0) { c.strokeStyle = rgba('#ffd845', 0.68 + 0.2 * Math.sin(EB.NOW * 8)); c.lineWidth = 2.6; c.beginPath(); c.ellipse(0, -22 - bob, 22, 30, 0, 0, TAU); c.stroke(); }
    if (f.guardT > 0 || f.grecT > 0) {
      const gx = Math.cos(fa) * 16, gy = -20 - bob + Math.sin(fa) * 10, k = f.guardT > 0 ? 1 : 0.4;
      c.save(); c.translate(gx, gy); c.rotate(Math.atan2(Math.sin(fa) * 0.75, Math.cos(fa)));
      c.fillStyle = rgba('#9be0ff', 0.38 * k); c.strokeStyle = rgba('#e8f8ff', 0.94 * k); c.lineWidth = 2.5;
      c.beginPath(); c.ellipse(0, 0, 6, 20, 0, 0, TAU); c.fill(); c.stroke(); c.restore();
    }
    if (f.magT > 0) { c.globalCompositeOperation = 'lighter'; glow(c, 0, -26 - bob, 70, f.mods && f.mods.magic ? EL[f.mods.magic.el].c : '#c39bff', 0.65 * (f.magT / (f.magMax || 0.45))); c.globalCompositeOperation = 'source-over'; }
    if (f.frz > 0) { c.fillStyle = 'rgba(170,225,255,.55)'; rrect(c, -16, -58 - bob, 32, 58, 6); c.fill(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.6; c.stroke(); }
    if (f.stun > 0) for (let i = 0; i < 3; i++) { const a = EB.NOW * 5 + i * TAU / 3; drawStar(c, Math.cos(a) * 13, hy - 18 + Math.sin(a) * 4, 4, '#ffe36b'); }
    c.restore();
  }

  function drawCosFloor(c, cos, el) {
    if (!cos || !cos.aura) return;
    if (cos.aura === 'aura_ring') {
      const t = EB.NOW * 1.4;
      c.strokeStyle = rgba(el.c2, 0.75); c.lineWidth = 2; c.setLineDash([6, 4]);
      c.beginPath(); c.ellipse(0, 1, 24, 10, 0, 0, TAU); c.stroke(); c.setLineDash([]);
      c.strokeStyle = rgba(el.c, 0.65); c.lineWidth = 1.6;
      c.beginPath();
      for (let i = 0; i < 4; i++) { const a = t + i * TAU / 4, x = Math.cos(a) * 20, y = 1 + Math.sin(a) * 8.5; i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.closePath(); c.stroke();
      for (let i = 0; i < 4; i++) { const a = t + i * TAU / 4; c.fillStyle = '#fff'; circ(c, Math.cos(a) * 23, 1 + Math.sin(a) * 9.5, 2.2); }
    } else if (cos.aura === 'aura_stars') {
      const t = EB.NOW * 2.2;
      for (let i = 0; i < 4; i++) { const a = t + i * TAU / 4; drawStar(c, Math.cos(a) * 24, -6 + Math.sin(a) * 9, 4.2, i % 2 ? '#ffe36b' : '#ffffff'); }
    } else if (cos.aura === 'aura_flame') {
      const t = EB.NOW * 6;
      c.save(); c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) { const a = t * 0.35 + i * TAU / 6; glow(c, Math.cos(a) * 18, Math.sin(a) * 7 - 2, 16 + Math.sin(t + i) * 4, i % 2 ? '#ff6a3a' : '#ffd34d', 0.55); }
      c.restore();
    }
  }

  function drawCosHat(c, cos, hy, fx, col, el) {
    if (!cos || !cos.hat) return;
    c.save();
    if (cos.hat === 'hat_crown') {
      c.fillStyle = col('#ffd34d'); c.strokeStyle = '#6a4200'; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(-9, hy - 12); c.lineTo(-11, hy - 23); c.lineTo(-4, hy - 17); c.lineTo(0, hy - 25); c.lineTo(4, hy - 17); c.lineTo(11, hy - 23); c.lineTo(9, hy - 12); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = '#ff4d6a'; circ(c, 0, hy - 16, 2.2);
    } else if (cos.hat === 'hat_halo') {
      const ly = hy - 21 + Math.sin(EB.NOW * 4) * 1.6;
      c.strokeStyle = '#ffe878'; c.lineWidth = 3;
      c.beginPath(); c.ellipse(0, ly, 12, 3.6, 0, 0, TAU); c.stroke();
      c.strokeStyle = '#ffffffaa'; c.lineWidth = 1.2; c.stroke();
    } else if (cos.hat === 'hat_horns') {
      for (const sd of [-1, 1]) {
        c.fillStyle = col('#ff5a36'); c.strokeStyle = '#401010'; c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(sd * 9, hy - 10); c.quadraticCurveTo(sd * 20, hy - 18, sd * 16 + fx * 2, hy - 28); c.lineTo(sd * 5, hy - 13); c.closePath();
        c.fill(); c.stroke();
      }
    } else if (cos.hat === 'hat_ears') {
      for (const sd of [-1, 1]) {
        c.fillStyle = col('#ff944d'); c.strokeStyle = '#4a2010'; c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(sd * 13, hy - 8); c.lineTo(sd * 15, hy - 25); c.lineTo(sd * 4, hy - 13); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#ffd2dc';
        c.beginPath(); c.moveTo(sd * 11, hy - 10); c.lineTo(sd * 13, hy - 20); c.lineTo(sd * 6.5, hy - 13); c.closePath(); c.fill();
      }
    }
    c.restore();
  }

  function drawCape(c, L, bob, wk, fx, col, cos, el) {
    c.save();
    const cc = cos && cos.cape;
    if (cc === 'cape_wings') {
      const flp = Math.sin(EB.NOW * 7) * 3.5;
      c.fillStyle = rgba(el ? el.c2 : '#a8e8ff', 0.72); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.4;
      for (const sd of [-1, 1]) {
        c.beginPath(); c.moveTo(sd * 8, -22 - bob); c.quadraticCurveTo(sd * 28, -34 - bob + flp, sd * 24, -14 - bob + flp * 0.5); c.lineTo(sd * 10, -14 - bob); c.closePath();
        c.fill(); c.stroke();
      }
      c.restore();
      return;
    }
    if (cc === 'cape_scarf') {
      const sw = Math.sin(EB.NOW * 8) * 3.5;
      c.fillStyle = col(el ? el.c : '#ff5a36');
      c.beginPath(); c.moveTo(-6, -24 - bob); c.lineTo(-14 - fx * 6 + wk * 2, -5 - bob + sw); c.lineTo(-6 - fx * 4, -5 - bob + sw); c.lineTo(0, -23 - bob); c.closePath(); c.fill();
      c.fillStyle = col(el ? el.c2 : '#ffd34d');
      c.beginPath(); c.moveTo(0, -24 - bob); c.lineTo(10 - fx * 6 - wk * 2, -7 - bob - sw); c.lineTo(3 - fx * 4, -7 - bob - sw); c.closePath(); c.fill();
      c.restore();
      return;
    }
    if (cc === 'cape_royal') {
      c.fillStyle = col('#a82038');
      c.beginPath(); c.moveTo(-10, -25 - bob); c.lineTo(-16 - fx * 3 + wk * 2, -2 - bob); c.lineTo(16 - fx * 3 - wk * 2, -2 - bob); c.lineTo(10, -25 - bob); c.closePath();
      c.fill(); c.strokeStyle = '#ffd34d'; c.lineWidth = 2; c.stroke();
      c.restore();
      return;
    }
    if (L.cape) {
      c.fillStyle = col(L.cape);
      c.beginPath();
      c.moveTo(-9, -25 - bob);
      c.lineTo(-14 - fx * 3 + wk * 2, -3 - bob);
      c.lineTo(14 - fx * 3 - wk * 2, -3 - bob);
      c.lineTo(9, -25 - bob);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  function swingPath(f) {
    const m = melOf(f.def), h = m.arc / 2;
    if (f.mstep === 2) return [h * 1.15, -h, 3 / 7, 6 / 7];
    return [-h * 1.15, h, 3 / 7, 6 / 7];
  }
  function weaponAngle(f) {
    if (f.swing > 0) {
      const [a0, a1, s0, s1] = swingPath(f), p = 1 - f.swing / (f.swMax || 0.24);
      if (p < s0) return f.aim + lerp(0, a0 - (a1 - a0) * 0.12, easeOut(p / s0));
      if (p < s1) return f.aim + lerp(a0 - (a1 - a0) * 0.12, a1, easeIn((p - s0) / (s1 - s0)));
      return f.aim + a1;
    }
    if (f.magT > 0) return f.aim - Math.cos(f.aim) * 0.65;
    if (f.shotT > 0) return f.aim - Math.cos(f.aim) * 0.25 * clamp(f.shotT / (f.shotMax || 0.25), 0, 1);
    if (f.guardT > 0) return f.face - Math.cos(f.face) * 0.48;
    if (f.atkT > 0 || f.recoil > 0) return f.aim;
    return f.face + Math.cos(f.face) * 0.55;
  }

  function drawHair(c, L, hy, fx, back, col) {
    c.save();
    c.strokeStyle = '#180b24'; c.lineWidth = 1.65; c.fillStyle = col(L.hair);
    if (back) { c.beginPath(); c.arc(0, hy - 0.5, 15, 0, TAU); c.fill(); c.stroke(); c.fillRect(-12, hy, 24, 9); c.strokeRect(-12, hy, 24, 9); c.restore(); return; }
    c.beginPath(); c.arc(0, hy - 0.5, 15.2, Math.PI * 0.98, Math.PI * 2.02); c.lineTo(15, hy);
    c.quadraticCurveTo(fx * 6 + 6, hy - 8, fx * 5, hy - 2.5); c.quadraticCurveTo(fx * 4 - 6, hy - 8.5, -15, hy); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.32)'; ell(c, -4.5, hy - 10, 6.2, 2.3);
    c.fillStyle = col(L.hair); c.fillRect(-15.5, hy - 2, 3.8, 9.5); c.strokeRect(-15.5, hy - 2, 3.8, 9.5);
    c.fillRect(11.7, hy - 2, 3.8, 9.5); c.strokeRect(11.7, hy - 2, 3.8, 9.5);
    c.restore();
  }

  function drawAcc(c, L, hy, fx, back, col, el, bob = 0) {
    c.save();
    c.strokeStyle = '#180b24'; c.lineWidth = 1.45;
    switch (L.acc) {
      case 'spiky': c.fillStyle = col(L.hair); for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(i * 7 - 5, hy - 10); c.lineTo(i * 8 + fx * 2, hy - 25 + Math.abs(i) * 4); c.lineTo(i * 7 + 5, hy - 10); c.closePath(); c.fill(); c.stroke(); } break;
      case 'witch': c.fillStyle = col('#522142'); c.beginPath(); c.ellipse(0, hy - 11, 20, 5, 0, 0, TAU); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-11, hy - 12); c.lineTo(4 + fx * 4, hy - 40); c.lineTo(11, hy - 12); c.closePath(); c.fill(); c.stroke(); c.fillStyle = el.c2; c.fillRect(-10, hy - 15, 20, 3); break;
      case 'buns': c.fillStyle = col(L.hair); for (const sx of [-13, 13]) { c.beginPath(); c.arc(sx, hy - 10, 6.5, 0, TAU); c.fill(); c.stroke(); } c.fillStyle = 'rgba(255,255,255,.78)'; circ(c, -14, hy - 12, 2); circ(c, 12, hy - 12, 2); break;
      case 'hood': if (!back) { c.strokeStyle = col(mix(L.body, '#ffffff', 0.45)); c.lineWidth = 2; c.beginPath(); c.arc(0, hy + 1, 15.5, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); } c.fillStyle = col(L.body); c.beginPath(); c.moveTo(-6, hy - 15); c.lineTo(0, hy - 22); c.lineTo(6, hy - 15); c.closePath(); c.fill(); break;
      case 'feather': c.fillStyle = col('#ffffff'); c.save(); c.translate(9, hy - 12); c.rotate(0.5); ell(c, 0, -8, 3.5, 10); c.stroke(); c.restore(); c.fillStyle = col(el.c); c.save(); c.translate(12, hy - 10); c.rotate(0.9); ell(c, 0, -7, 2.8, 8); c.stroke(); c.restore(); break;
      case 'band': c.fillStyle = col(el.c2); c.fillRect(-14.5, hy - 8, 29, 4.5); c.strokeRect(-14.5, hy - 8, 29, 4.5); if (back || fx < 0.3) { c.beginPath(); c.moveTo(12, hy - 6); c.lineTo(22, hy - 2 + Math.sin(EB.NOW * 9) * 3); c.lineTo(20, hy + 2 + Math.sin(EB.NOW * 9 + 1) * 3); c.closePath(); c.fill(); c.stroke(); } break;
      case 'helmet': c.fillStyle = col('#8f949e'); c.beginPath(); c.arc(0, hy - 1, 15.5, Math.PI, 0); c.fill(); c.stroke(); c.fillStyle = col('#d8e0ec'); c.fillRect(-16, hy - 3, 32, 4); c.strokeRect(-16, hy - 3, 32, 4); c.fillStyle = col('#fff4d0'); c.beginPath(); c.moveTo(-12, hy - 8); c.lineTo(-20, hy - 22); c.lineTo(-7, hy - 12); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(12, hy - 8); c.lineTo(20, hy - 22); c.lineTo(7, hy - 12); c.closePath(); c.fill(); c.stroke();
        if (!back) { c.fillStyle = col('#7a5a3a'); c.beginPath(); c.moveTo(-9, hy + 7); c.quadraticCurveTo(fx * 4, hy + 22, 9, hy + 7); c.fill(); } break;
      case 'flower': c.fillStyle = col('#ff8fb8'); for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + EB.NOW * 0.5; c.beginPath(); c.arc(-10 + Math.cos(a) * 4, hy - 10 + Math.sin(a) * 4, 3.2, 0, TAU); c.fill(); c.stroke(); } c.fillStyle = '#ffe36b'; circ(c, -10, hy - 10, 2.4); break;
      case 'horns': c.fillStyle = col('#ffd34d'); c.beginPath(); c.moveTo(-12, hy - 8); c.lineTo(-20, hy - 24); c.lineTo(-7, hy - 14); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(12, hy - 8); c.lineTo(20, hy - 24); c.lineTo(7, hy - 14); c.closePath(); c.fill(); c.stroke(); break;
      case 'crown_ice': c.fillStyle = col('#c8f6ff'); for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(i * 6 - 3, hy - 12); c.lineTo(i * 6, hy - 24 + Math.abs(i) * 4); c.lineTo(i * 6 + 3, hy - 12); c.closePath(); c.fill(); c.stroke(); } break;
      case 'wings': c.fillStyle = col('#d8fff0'); for (const sd of [-1, 1]) { c.beginPath(); c.moveTo(sd * 11, -18 - bob); c.lineTo(sd * 26, -32 - bob + Math.sin(EB.NOW * 8) * 3); c.lineTo(sd * 20, -14 - bob); c.closePath(); c.fill(); c.stroke(); } break;
      case 'crest': c.fillStyle = col('#ffd34d'); c.beginPath(); c.moveTo(-4, hy - 13); c.lineTo(0, hy - 28); c.lineTo(4, hy - 13); c.closePath(); c.fill(); c.stroke(); break;
    }
    c.restore();
  }

  function drawWeapon(c, f, L, wa, bob, col) {
    const el = EL[f.def.el || 'fire'];
    const dx = Math.cos(wa), dy = Math.sin(wa) * 0.75, ang = Math.atan2(dy, dx);
    const hx = dx * 13, hy = -18 - bob + dy * 12;
    c.save(); c.translate(hx, hy); c.rotate(ang);
    if (dx < 0) c.scale(1, -1); // 面朝左方時自動鏡像翻轉不對稱武器，防止斧／弓／扇／盾槍上下倒轉
    c.strokeStyle = '#180b24'; c.lineWidth = 1.65; c.lineJoin = 'round';
    c.fillStyle = col(L.skin); c.beginPath(); c.arc(0, 0, 4.2, 0, TAU); c.fill(); c.stroke();
    switch (L.wpn) {
      case 'sword': c.fillStyle = '#5a3a2a'; c.fillRect(-4, -2, 9, 4); c.fillStyle = '#ffd845'; c.fillRect(4, -6.5, 3.5, 13); c.strokeRect(4, -6.5, 3.5, 13); c.fillStyle = col('#f2f6ff'); c.beginPath(); c.moveTo(7, -3.5); c.lineTo(31, -2.8); c.lineTo(37, 0); c.lineTo(31, 2.8); c.lineTo(7, 3.5); c.closePath(); c.fill(); c.stroke(); c.fillStyle = rgba(el.c, 0.72); c.fillRect(9, -1.2, 21, 2.4); c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(9, -2.5, 19, 1.1); break;
      case 'greataxe': c.fillStyle = '#543018'; c.fillRect(-6, -2, 34, 4); c.strokeRect(-6, -2, 34, 4); c.fillStyle = col('#ffba42'); c.beginPath(); c.moveTo(19, -15); c.quadraticCurveTo(37, -6, 35, 15); c.lineTo(19, 10); c.closePath(); c.fill(); c.stroke(); c.fillStyle = 'rgba(255,255,230,.55)'; c.beginPath(); c.arc(28, 0, 7, -1, 1); c.fill(); break;
      case 'staff': c.fillStyle = '#82502c'; c.fillRect(-8, -2, 38, 4); c.strokeRect(-8, -2, 38, 4); c.fillStyle = el.c; c.beginPath(); c.arc(32, 0, 6, 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#fff'; circ(c, 30.5, -2, 1.8); c.globalCompositeOperation = 'lighter'; glow(c, 32, 0, 28, el.c, 0.72); c.globalCompositeOperation = 'source-over'; break;
      case 'staff2': c.fillStyle = '#6a7a2a'; c.fillRect(-8, -2, 36, 4); c.strokeRect(-8, -2, 36, 4); c.fillStyle = '#4fbf5a'; ell(c, 30, -5, 6.2, 3.2); ell(c, 30, 5, 6.2, 3.2); c.fillStyle = '#ff8fb8'; c.beginPath(); c.arc(33, 0, 4.4, 0, TAU); c.fill(); c.stroke(); break;
      case 'wand': c.fillStyle = '#eef0ff'; c.fillRect(0, -1.8, 18, 3.6); c.strokeRect(0, -1.8, 18, 3.6); drawStar(c, 21, 0, 6.5, el.c2); break;
      case 'orb': c.fillStyle = el.c2; c.beginPath(); c.arc(16, 0, 7.2, 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#fff'; circ(c, 14, -2.5, 2.2); c.globalCompositeOperation = 'lighter'; glow(c, 16, 0, 26, el.c, 0.85); c.globalCompositeOperation = 'source-over'; break;
      case 'bow': c.strokeStyle = '#9a642c'; c.lineWidth = 3.5; c.beginPath(); c.arc(-2, 0, 15, -1.15, 1.15); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-2 + 15 * Math.cos(-1.15), 15 * Math.sin(-1.15)); c.lineTo(-2 + 15 * Math.cos(1.15), 15 * Math.sin(1.15)); c.stroke(); break;
      case 'crossbow': c.fillStyle = '#66482e'; c.fillRect(0, -2.2, 18, 4.4); c.strokeRect(0, -2.2, 18, 4.4); c.strokeStyle = '#b8ffd8'; c.lineWidth = 2.8; c.beginPath(); c.arc(11, 0, 11, -1.2, 1.2); c.stroke(); break;
      case 'dagger': c.fillStyle = '#3a3a4a'; c.fillRect(-3, -2, 7, 4); c.fillStyle = col('#eefaff'); c.beginPath(); c.moveTo(4, -2.8); c.lineTo(21, 0); c.lineTo(4, 2.8); c.closePath(); c.fill(); c.stroke(); break;
      case 'fan': c.fillStyle = col(el.c2); c.beginPath(); c.moveTo(2, 0); c.arc(2, 0, 17, -0.9, 0.9); c.closePath(); c.fill(); c.stroke(); c.strokeStyle = el.c; c.lineWidth = 1.3; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(2, 0); c.lineTo(2 + Math.cos(k * 0.42) * 17, Math.sin(k * 0.42) * 17); c.stroke(); } break;
      case 'hammer': c.fillStyle = '#75502c'; c.fillRect(-6, -2, 32, 4); c.strokeRect(-6, -2, 32, 4); c.fillStyle = col('#9ca4b4'); rrect(c, 22, -10.5, 14.5, 21, 3.5); c.fill(); c.stroke(); c.fillStyle = rgba(el.c, 0.85); c.fillRect(26, -10, 3.2, 20); break;
      case 'shieldspear': c.fillStyle = '#927042'; c.fillRect(-6, -2, 36, 4); c.strokeRect(-6, -2, 36, 4); c.fillStyle = '#ffe09a'; c.beginPath(); c.moveTo(30, -4.5); c.lineTo(41, 0); c.lineTo(30, 4.5); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#ffd845'; c.beginPath(); c.ellipse(4, 7, 7.5, 10.5, 0, 0, TAU); c.fill(); c.stroke(); break;
    }
    c.restore();
  }

  /* ---------- 16 款原創跟隨寵物渲染（與卡片立繪共用） ---------- */
  function drawPetShape(c, pDef, tNow) {
    const L = pDef.look, fl = Math.sin(tNow * 16) * 4;
    c.strokeStyle = '#180c24'; c.lineWidth = 1.5;
    if (L.shape === 'drop') {
      c.fillStyle = L.c1; c.beginPath(); c.moveTo(0, -11); c.bezierCurveTo(9, -3, 9, 8, 0, 8.5); c.bezierCurveTo(-9, 8, -9, -3, 0, -11); c.fill(); c.stroke();
      c.fillStyle = L.c2; ell(c, -2.5, -1, 2.5, 4);
    } else if (L.shape === 'jelly') {
      c.fillStyle = L.c1; c.beginPath(); c.arc(0, -1, 9, Math.PI, 0); c.lineTo(9, 4); c.quadraticCurveTo(4, 1, 0, 5); c.quadraticCurveTo(-4, 1, -9, 4); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = L.c2; c.lineWidth = 1.5;
      for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(i * 4, 4); c.quadraticCurveTo(i * 4 + fl * 0.4, 8, i * 3.5, 11); c.stroke(); }
    } else if (L.shape === 'cloud') {
      c.fillStyle = L.c1;
      for (const [cx0, cy0, rr] of [[-5, 1, 5.5], [5, 1, 5.5], [0, -2.5, 7]]) { c.beginPath(); c.arc(cx0, cy0, rr, 0, TAU); c.fill(); c.stroke(); }
      c.fillStyle = L.c1; ell(c, 0, 0.5, 8.5, 4.5);
      c.fillStyle = L.c2; c.beginPath(); c.moveTo(1, 3); c.lineTo(-3, 8); c.lineTo(0.5, 8); c.lineTo(-1.5, 12.5); c.lineTo(4, 7); c.lineTo(0.5, 7); c.closePath(); c.fill();
    } else if (L.shape === 'skull') {
      c.fillStyle = L.c2; circ(c, 0, -1, 8.5); c.stroke();
      c.fillStyle = L.c1; rrect(c, -5, 4, 10, 5, 2); c.fill(); c.stroke();
      c.fillStyle = '#ff6ae0'; circ(c, -3.2, -1.5, 2.1); circ(c, 3.2, -1.5, 2.1);
      return;
    } else if (L.shape === 'snowman') {
      c.fillStyle = L.c1; circ(c, 0, 3.5, 7.2); c.stroke(); circ(c, 0, -4, 6); c.stroke();
      c.fillStyle = L.c2; c.fillRect(-6, -1, 12, 3);
      c.fillStyle = '#ff7b3a'; c.beginPath(); c.moveTo(0, -3); c.lineTo(5, -2); c.lineTo(0, -1); c.closePath(); c.fill();
    } else if (L.shape === 'owl') {
      c.fillStyle = L.c1; ell(c, 0, 0, 8.5, 9.5); c.stroke();
      c.beginPath(); c.moveTo(-7, -6); c.lineTo(-9, -12); c.lineTo(-3, -8); c.fill(); c.beginPath(); c.moveTo(7, -6); c.lineTo(9, -12); c.lineTo(3, -8); c.fill();
      c.fillStyle = L.c2; circ(c, -3.5, -2, 3); circ(c, 3.5, -2, 3);
    } else {
      c.fillStyle = L.c1; circ(c, 0, 0, 8.5); c.stroke();
      c.fillStyle = L.c2; ell(c, 0, 3, 5, 3.5);
      if (L.shape === 'fox' || L.shape === 'bear' || L.shape === 'lion' || L.shape === 'boar') {
        c.fillStyle = L.c1; c.beginPath(); c.moveTo(-7, -5); c.lineTo(-9, -13); c.lineTo(-2, -7); c.fill();
        c.beginPath(); c.moveTo(7, -5); c.lineTo(9, -13); c.lineTo(2, -7); c.fill();
        if (L.shape === 'boar') { c.fillStyle = '#ff6b98'; ell(c, 0, 2, 3.8, 2.6); }
      } else if (L.shape === 'bird' || L.shape === 'hawk' || L.shape === 'drake') {
        c.fillStyle = L.c2;
        c.beginPath(); c.moveTo(-7, 0); c.lineTo(-15, -5 - fl); c.lineTo(-9, 4); c.fill();
        c.beginPath(); c.moveTo(7, 0); c.lineTo(15, -5 - fl); c.lineTo(9, 4); c.fill();
      } else if (L.shape === 'turtle') {
        c.fillStyle = L.c2; ell(c, 0, -2, 10, 6); c.stroke();
      }
    }
    c.fillStyle = '#140f24'; circ(c, -3, -2, 1.5); circ(c, 3, -2, 1.5);
  }

  function drawPet(c, f) {
    const P = f.pet; if (!P) return;
    const el = EL[P.def.el];
    const bob = Math.sin(EB.NOW * 5 + (f.id || 0)) * 3;
    c.save(); c.translate(P.x, P.y);
    c.fillStyle = 'rgba(0,0,0,.22)'; ell(c, 0, 4, 10, 4);
    c.translate(0, -14 + bob);
    c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, 26, el.c, 0.45); c.globalCompositeOperation = 'source-over';
    const petImg = ART.imgs['pet:' + P.def.id] || BUILTIN.pets[P.def.id];
    if (petImg && petImg.naturalWidth > 0) {
      const sc = 30 / Math.max(petImg.naturalWidth || 32, petImg.naturalHeight || 32);
      const dw = petImg.naturalWidth * sc, dh = petImg.naturalHeight * sc;
      const pFace = Math.hypot(P.vx || 0, P.vy || 0) > 15 ? Math.atan2(P.vy, P.vx) : (f.face || 0);
      c.save(); if (Math.cos(pFace) < 0) c.scale(-1, 1);
      c.drawImage(petImg, -dw / 2, -dh / 2, dw, dh); c.restore();
    } else {
      c.save();
      const pFace = Math.hypot(P.vx || 0, P.vy || 0) > 15 ? Math.atan2(P.vy, P.vx) : (f.face || 0);
      if (Math.cos(pFace) < 0) c.scale(-1, 1);
      drawPetShape(c, P.def, EB.NOW);
      c.restore();
    }
    c.restore();
  }

  /* ---------- 英雄動態立繪（日系街機聚光光束＋魔法陣＋高精角色） ---------- */
  EB.drawPortrait = function drawPortrait(canvas, chDef, palIdx = 0, t = EB.NOW, cos, opts) {
    if (!canvas || !chDef) return;
    const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    const trans = !!(opts && opts.transparent);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    const el = EL[chDef.el || 'fire'];
    if (!trans) {
      const bg = c.createRadialGradient(w * 0.5, h * 0.52, 8, w * 0.5, h * 0.52, w * 0.58);
      bg.addColorStop(0, rgba(el.c2, 0.45));
      bg.addColorStop(0.35, rgba(el.c, 0.55));
      bg.addColorStop(0.75, rgba(el.dk, 0.35));
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = bg; c.fillRect(0, 0, w, h);

      // 旋轉聚光光芒扇形
      c.save(); c.translate(w * 0.5, h * 0.52);
      c.beginPath(); c.arc(0, 0, Math.min(w, h) * 0.48, 0, TAU); c.clip();
      c.rotate(t * 0.25);
      c.fillStyle = rgba(el.c2, 0.16);
      for (let i = 0; i < 8; i++) {
        const a0 = i * TAU / 8, a1 = a0 + 0.22;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a0) * w, Math.sin(a0) * w); c.lineTo(Math.cos(a1) * w, Math.sin(a1) * w); c.closePath(); c.fill();
      }
      c.restore();
    } else if (opts && opts.auraGlow) {
      const gg = c.createRadialGradient(w * 0.5, h * 0.55, 4, w * 0.5, h * 0.55, Math.min(w, h) * 0.46);
      gg.addColorStop(0, rgba(el.c2, 0.36)); gg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gg; c.fillRect(0, 0, w, h);
    }

    // 腳下發光元素魔法陣與浮光粒子
    c.save(); c.translate(w * 0.5, h * 0.82);
    c.strokeStyle = rgba(el.c2, trans ? 0.48 : 0.65); c.lineWidth = 2; c.beginPath(); c.ellipse(0, 0, w * 0.26, h * 0.08, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba('#ffffff', trans ? 0.3 : 0.45); c.lineWidth = 1.2; c.beginPath(); c.ellipse(0, 0, w * 0.18, h * 0.055, 0, 0, TAU); c.stroke();
    c.restore();

    if (!trans) {
      c.save(); c.translate(w * 0.5, h * 0.55);
      for (let i = 0; i < 6; i++) {
        const a = t * 0.7 + i * TAU / 6;
        c.globalCompositeOperation = 'lighter';
        glow(c, Math.cos(a) * w * 0.26, Math.sin(a) * h * 0.15 - 20, 28, el.c2, 0.72);
      }
      c.globalCompositeOperation = 'source-over';
      c.restore();
    }

    const customImg = ART.imgs['char:' + chDef.id];
    if (customImg && !ART.packs[chDef.id]) {
      const sc = Math.min(w * 0.72 / (customImg.naturalWidth || 64), h * 0.78 / (customImg.naturalHeight || 64));
      const dw = customImg.naturalWidth * sc, dh = customImg.naturalHeight * sc;
      c.drawImage(customImg, (w - dw) / 2, h * 0.88 - dh + Math.sin(t * 2.5) * 4, dw, dh);
      return;
    }

    const cEq = cos === undefined ? (EB.S && EB.S.cosmetics ? EB.S.cosmetics.equip : null) : cos;
    const hasWearCos = !!(cEq && (cEq.hat || cEq.cape));
    const bPortrait = (!palIdx && !hasWearCos && !ART.packs[chDef.id]) ? BUILTIN.portraits[chDef.id] : null;
    if (bPortrait && bPortrait.naturalWidth > 0) {
      if (cEq && cEq.aura) {
        c.save(); c.translate(w / 2, h * 0.82); c.scale(w / 84, w / 84);
        drawCosFloor(c, cEq, el); c.restore();
      }
      const sc = Math.min((w * 0.84) / bPortrait.naturalWidth, (h * 0.86) / bPortrait.naturalHeight);
      const dw = bPortrait.naturalWidth * sc, dh = bPortrait.naturalHeight * sc;
      const breath = Math.sin(t * 2.4) * 3;
      c.drawImage(bPortrait, (w - dw) / 2, h * 0.89 - dh + breath, dw, dh);
      return;
    }

    const f = EB.fakeFighter(chDef, palIdx, cEq);
    f.face = Math.PI / 2 - 0.35 + Math.sin(t * 1.1) * 0.25;
    f.aim = f.face;
    const sc = Math.min(w, h) / (trans ? 76 : 86);
    c.setTransform(sc, 0, 0, sc, w / 2, h * 0.82);
    EB.drawChar(c, f, 1);
    c.setTransform(1, 0, 0, 1, 0, 0);
  };

  EB.fakeFighter = (def, pal = 0, cos = null) => ({
    def, r: 18, x: 0, y: 0, face: Math.PI / 2, aim: Math.PI / 2, walk: 0, moving: false,
    swing: 0, flash: 0, frz: 0, stun: 0, id: 3, team: 0, inv: 0, armor: 0, atkT: 0, spawnT: 0, sk: null, pal, cos,
  });

  function drawSingleSprite(c, img, f, alpha, targetH) {
    const sc = targetH / Math.max(16, img.naturalHeight || targetH);
    const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
    const lift = (f.z || 0) + (f.spawnT > 0 ? f.spawnT * 30 : 0);
    c.save(); c.translate(f.x, f.y);
    if (alpha < 1) c.globalAlpha = alpha;
    c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, 0, 2, 15 * (f.r || 18) / 18, 6);
    c.translate(0, -lift);
    if (Math.cos(f.face || f.aim || 0) < 0) c.scale(-1, 1);
    c.drawImage(img, -dw / 2, -dh, dw, dh);
    if (f.flash > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha *= 0.6; c.drawImage(img, -dw / 2, -dh, dw, dh); c.globalCompositeOperation = 'source-over'; }
    if (f.frz > 0) { c.fillStyle = 'rgba(170,225,255,.55)'; rrect(c, -16, -dh, 32, dh, 6); c.fill(); }
    c.restore();
  }

  function drawCharArt(c, f, alpha, pk) {
    const A = pk.atlas, s = (A.scale || 1) * (f.r || 18) / 18;
    const [want, prog] = charAction(f), [name, act] = artPick(A, want);
    const fi = frameIndex(act, prog, f), [r, flip] = artRect(act.frames[fi], dir8(f.face), A.flipOne);
    const lift = (f.z || 0) + (f.spawnT > 0 ? f.spawnT * 30 : 0);
    c.save(); c.translate(f.x, f.y);
    if (alpha < 1) c.globalAlpha = alpha;
    if (A.shadow !== false) { c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, 0, 2, Math.max(7, 16 - lift * 0.12) * (f.r || 18) / 18, Math.max(3, 6.5 - lift * 0.05) * (f.r || 18) / 18); }
    c.translate(0, -lift);
    if (want === 'down' && name !== 'down') { const sd = Math.cos(f.hurtA || 0) >= 0 ? 1 : -1; c.rotate(f.rot !== undefined ? f.rot : (f.downT > 0 ? 1.35 : 0.8) * sd); }
    blitRect(c, pk.img, r, 0, 0, s, flip, 1, f.flash > 0);
    if (f.frz > 0) { c.fillStyle = 'rgba(170,225,255,.55)'; rrect(c, -16, -58, 32, 58, 6); c.fill(); }
    if (f.stun > 0) for (let i = 0; i < 3; i++) { const a = EB.NOW * 5 + i * TAU / 3; drawStar(c, Math.cos(a) * 13, -64 + Math.sin(a) * 4, 4, '#ffe36b'); }
    c.restore();
  }

  EB.drawChar = function drawChar(c, f, alpha = 1) {
    const pk = f.def && ART.packs[f.def.id];
    if (pk) return drawCharArt(c, f, alpha, pk);
    const single = f.def && ART.imgs['char:' + f.def.id];
    if (single) return drawSingleSprite(c, single, f, alpha, 58 * (f.r || 18) / 18);
    return drawCharProc(c, f, alpha);
  };

  /* ---------- 怪物（含骷髏族與 3 大任務首領：漫畫粗邊賽璐璐高光） ---------- */
  function drawMonProc(c, f) {
    const k = f.def.mon, el = f.def.el ? EL[f.def.el] : EL.fire, s = f.r / ((MON[k] && MON[k].r) || 16);
    const fl = f.flash > 0 ? 0.7 : 0, col = h => fl ? mix(h, '#ffffff', fl) : h;
    const dying = f.dead ? Math.max(0, f.gone / 0.5) : 1;
    const T = (EB.G && EB.G.t) || EB.NOW;
    c.save(); c.translate(f.x, f.y); c.globalAlpha = dying;
    if (f.dead) c.scale(1 + (1 - dying) * 0.5, dying);
    const fx = Math.cos(f.aim), OUT = '#180b24';
    c.strokeStyle = OUT; c.lineWidth = 1.9; c.lineJoin = 'round';

    if (k === 'dummy') {
      c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, 0, 2, 16, 6);
      const wob = f.flash > 0 ? Math.sin(EB.NOW * 60) * 3 : 0;
      c.fillStyle = '#7a4a2a'; c.fillRect(-3, -40, 6, 40); c.strokeRect(-3, -40, 6, 40);
      c.fillStyle = col('#f0ca6a'); rrect(c, -13 + wob, -46, 26, 30, 8); c.fill(); c.stroke();
      c.fillStyle = '#d23a3a'; circ(c, wob, -31, 8); c.fillStyle = '#fff'; circ(c, wob, -31, 5); c.fillStyle = '#d23a3a'; circ(c, wob, -31, 2.4);
      c.fillStyle = col('#f0ca6a'); c.beginPath(); c.arc(wob * 1.3, -54, 10, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#7a4a2a'; c.fillRect(-20 + wob, -40, 40, 4); c.strokeRect(-20 + wob, -40, 40, 4);
    } else if (k === 'slime') {
      const hop = Math.max(0, Math.sin(T * 6 + f.id)), sq = 1 + (1 - hop) * 0.15;
      c.fillStyle = 'rgba(0,0,0,.28)'; ell(c, 0, 2, 16 * s, 6 * s);
      c.translate(0, -hop * 10);
      c.fillStyle = col(el.c); c.beginPath(); c.ellipse(0, -12 * s / sq, 18 * s * sq, 14 * s / sq, 0, Math.PI, 0); c.lineTo(18 * s * sq, 0); c.quadraticCurveTo(0, 4, -18 * s * sq, 0); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.55)'; ell(c, -6 * s, -20 * s, 5 * s, 3 * s);
      c.fillStyle = '#180b24'; ell(c, fx * 5 - 5, -12 * s, 2.5, 3.5); ell(c, fx * 5 + 5, -12 * s, 2.5, 3.5);
      c.fillStyle = '#fff'; circ(c, fx * 5 - 5.7, -13.2 * s, 1); circ(c, fx * 5 + 4.3, -13.2 * s, 1);
    } else if (k === 'bat') {
      const h = 26 + Math.sin(T * 4 + f.id) * 5, fl2 = Math.sin(T * 22 + f.id);
      c.fillStyle = 'rgba(0,0,0,.25)'; ell(c, 0, 2, 11, 4);
      c.translate(0, -h); c.fillStyle = col('#5e3282');
      for (const sd of [-1, 1]) { c.beginPath(); c.moveTo(sd * 5, 0); c.lineTo(sd * 22, -8 - fl2 * 8); c.lineTo(sd * 17, 2); c.lineTo(sd * 12, -2); c.lineTo(sd * 8, 5); c.closePath(); c.fill(); c.stroke(); }
      c.fillStyle = col(el.c); c.beginPath(); c.arc(0, 0, 9.2, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#ff4066'; circ(c, fx * 3 - 3, -1, 2.1); circ(c, fx * 3 + 3, -1, 2.1);
      c.fillStyle = '#fff'; circ(c, fx * 3 - 3.5, -1.6, 0.8); circ(c, fx * 3 + 2.5, -1.6, 0.8);
    } else if (k === 'shroom') {
      c.fillStyle = 'rgba(0,0,0,.28)'; ell(c, 0, 2, 15, 6);
      const b = Math.sin(T * 5 + f.id) * 1.5;
      c.fillStyle = col('#f8ecd4'); rrect(c, -8, -20 + b, 16, 20, 5); c.fill(); c.stroke();
      c.fillStyle = '#180b24'; ell(c, fx * 3 - 3.5, -10 + b, 2, 2.8); ell(c, fx * 3 + 3.5, -10 + b, 2, 2.8);
      c.fillStyle = '#fff'; circ(c, fx * 3 - 4, -11 + b, 0.8); circ(c, fx * 3 + 3, -11 + b, 0.8);
      c.fillStyle = col(el.c); c.beginPath(); c.ellipse(0, -22 + b, 19, 13, 0, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.92)'; circ(c, -8, -27 + b, 3.2); circ(c, 5, -31 + b, 2.6);
    } else if (k === 'skel' || k === 'skel_archer' || k === 'skel_knight') {
      const sc = k === 'skel_knight' ? 1.35 : 1;
      const b = f.moving ? Math.abs(Math.sin(f.walk)) * 3 : 0;
      c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, 0, 2, 14 * sc, 5 * sc);
      c.scale(sc, sc);
      c.fillStyle = col('#eaeef8'); rrect(c, -7, -24 - b, 14, 18, 4); c.fill(); c.stroke();
      c.fillStyle = '#1f2336'; c.fillRect(-5, -20 - b, 10, 2); c.fillRect(-5, -15 - b, 10, 2);
      c.fillStyle = col('#f6f8ff'); c.beginPath(); c.arc(0, -34 - b, 10, 0, TAU); c.fill(); c.stroke();
      if (k === 'skel_knight') { c.fillStyle = col('#7c469a'); rrect(c, -11, -46 - b, 22, 10, 4); c.fill(); c.stroke(); }
      c.fillStyle = k === 'skel_archer' ? '#45ff98' : '#ff4d6a';
      circ(c, fx * 3 - 3.5, -34 - b, 2.3); circ(c, fx * 3 + 3.5, -34 - b, 2.3);
      c.fillStyle = k === 'skel_archer' ? '#8a5a2a' : '#d2daea';
      c.fillRect(fx * 10 - 2, -24 - b, 4.5, 16); c.strokeRect(fx * 10 - 2, -24 - b, 4.5, 16);
    } else if (k === 'golem') {
      c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, 0, 3, 28, 10);
      const st = f.moving ? Math.sin(f.walk) * 2 : 0;
      c.fillStyle = col('#78726a'); rrect(c, -22, -16 + st, 14, 16, 5); c.fill(); c.stroke(); rrect(c, 8, -16 - st, 14, 16, 5); c.fill(); c.stroke();
      c.fillStyle = col('#9c968c'); rrect(c, -24, -54, 48, 40, 12); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,235,.22)'; rrect(c, -20, -51, 22, 10, 5); c.fill();
      c.fillStyle = col('#868076'); rrect(c, -34, -50 + st, 14, 30, 6); c.fill(); c.stroke(); rrect(c, 20, -50 - st, 14, 30, 6); c.fill(); c.stroke();
      c.fillStyle = col('#b2aba0'); rrect(c, -15, -72, 30, 22, 8); c.fill(); c.stroke();
      c.globalCompositeOperation = 'lighter'; glow(c, fx * 4 - 6, -62, 18, el.c, 0.9); glow(c, fx * 4 + 6, -62, 18, el.c, 0.9); c.globalCompositeOperation = 'source-over';
      c.fillStyle = el.c2; circ(c, fx * 4 - 6, -62, 2.8); circ(c, fx * 4 + 6, -62, 2.8);
    } else if (k === 'gargoyle' || k === 'treant' || k === 'dragon' || k === 'boss') {
      c.fillStyle = 'rgba(0,0,0,.36)'; ell(c, 0, 4, 44, 15);
      const fl3 = Math.sin(T * 2.5) * 4;
      c.translate(0, -10 + fl3);
      if (k === 'gargoyle') {
        c.fillStyle = col('#525a70');
        for (const sd of [-1, 1]) { c.beginPath(); c.moveTo(sd * 14, -46); c.lineTo(sd * 48, -78); c.lineTo(sd * 36, -28); c.closePath(); c.fill(); c.stroke(); }
        c.fillStyle = col('#747e98'); rrect(c, -26, -72, 52, 62, 14); c.fill(); c.stroke();
        c.fillStyle = '#ff5a7a'; circ(c, fx * 6 - 10, -56, 4.2); circ(c, fx * 6 + 10, -56, 4.2);
        c.fillStyle = '#fff'; circ(c, fx * 6 - 11, -57, 1.4); circ(c, fx * 6 + 9, -57, 1.4);
      } else if (k === 'treant') {
        c.fillStyle = col('#644226'); rrect(c, -28, -82, 56, 82, 14); c.fill(); c.stroke();
        c.fillStyle = col('#388e46'); c.beginPath(); c.arc(0, -90, 38, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = col('#56b84e'); circ(c, -26, -76, 22); circ(c, 26, -76, 22);
        c.fillStyle = '#ffd845'; circ(c, fx * 6 - 10, -52, 4.5); circ(c, fx * 6 + 10, -52, 4.5);
      } else if (k === 'dragon') {
        c.fillStyle = col('#8a221c');
        for (const sd of [-1, 1]) { c.beginPath(); c.moveTo(sd * 16, -50); c.lineTo(sd * 56, -86); c.lineTo(sd * 44, -26); c.closePath(); c.fill(); c.stroke(); }
        c.fillStyle = col('#cc3828'); rrect(c, -28, -80, 56, 70, 16); c.fill(); c.stroke();
        c.fillStyle = '#ffe36b'; c.beginPath(); c.moveTo(-16, -78); c.lineTo(-28, -104); c.lineTo(-8, -82); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(16, -78); c.lineTo(28, -104); c.lineTo(8, -82); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#ffea70'; circ(c, fx * 7 - 10, -58, 4.8); circ(c, fx * 7 + 10, -58, 4.8);
      } else {
        const gr = c.createLinearGradient(0, -90, 0, 0); gr.addColorStop(0, col('#e6c8ff')); gr.addColorStop(1, col('#52249c'));
        c.fillStyle = gr; c.beginPath(); c.moveTo(0, -96); c.lineTo(40, -48); c.lineTo(26, 0); c.lineTo(-26, 0); c.lineTo(-40, -48); c.closePath(); c.fill(); c.stroke();
        for (let i = 0; i < 3; i++) { c.fillStyle = col('#ffd845'); c.beginPath(); c.moveTo(-18 + i * 18, -84 + Math.abs(i - 1) * 8); c.lineTo(-12 + i * 18, -104 + Math.abs(i - 1) * 8); c.lineTo(-6 + i * 18, -84 + Math.abs(i - 1) * 8); c.closePath(); c.fill(); c.stroke(); }
        c.fillStyle = '#ffffff'; ell(c, fx * 8 - 12, -52, 7, 9); ell(c, fx * 8 + 12, -52, 7, 9);
        c.fillStyle = '#ff2a5a'; circ(c, fx * 10 - 12, -51, 3.6); circ(c, fx * 10 + 12, -51, 3.6);
        c.globalCompositeOperation = 'lighter';
        EL_IDS.forEach((e, i) => { const a = T * 1.6 + i * TAU / 4; glow(c, Math.cos(a) * 62, -48 + Math.sin(a) * 26, 40, EL[e].c, 0.9); });
        c.globalCompositeOperation = 'source-over';
        EL_IDS.forEach((e, i) => { const a = T * 1.6 + i * TAU / 4; c.fillStyle = EL[e].c2; circ(c, Math.cos(a) * 62, -48 + Math.sin(a) * 26, 7); });
      }
    }
    if (f.frz > 0) { c.fillStyle = 'rgba(170,225,255,.5)'; rrect(c, -f.r, -f.r * 2.4, f.r * 2, f.r * 2.4, 6); c.fill(); }
    if (f.stun > 0 && !f.dead) for (let i = 0; i < 3; i++) { const a = EB.NOW * 5 + i * TAU / 3; drawStar(c, Math.cos(a) * 12, -f.r * 2.4 + Math.sin(a) * 4, 4, '#ffe36b'); }
    c.restore();
  }

  function drawMon(c, f) {
    const pk = ART.packs[f.def.mon];
    if (!pk) {
      const single = ART.imgs['mon:' + f.def.mon];
      if (single) return drawSingleSprite(c, single, f, f.dead ? Math.max(0, f.gone / 0.5) : 1, (f.r || 16) * 2.5);
      return drawMonProc(c, f);
    }
    const A = pk.atlas, s = (A.scale || 1) * f.r / (MON[f.def.mon].r || 16);
    const want = f.dead ? 'down' : f.hurt > 0 ? 'hurt' : f.swing > 0 || f.atkT > 0 ? 'attack' : f.moving ? 'walk' : 'idle';
    const [, act] = artPick(A, want);
    const prog = f.dead ? 1 - Math.max(0, f.gone / 0.5) : want === 'hurt' ? 1 - f.hurt / 0.24 : -1;
    const fi = frameIndex(act, prog, f), [r, flip] = artRect(act.frames[fi], dir8(f.aim), A.flipOne);
    const lift = f.def.fly ? 26 + Math.sin(EB.NOW * 4 + f.id) * 5 : 0;
    c.save(); c.translate(f.x, f.y);
    if (f.dead) c.globalAlpha = Math.max(0, f.gone / 0.5);
    if (A.shadow !== false) { c.fillStyle = 'rgba(0,0,0,.28)'; ell(c, 0, 2, f.r * 0.9, f.r * 0.35); }
    blitRect(c, pk.img, r, 0, -lift, s, flip, 1, f.flash > 0);
    c.restore();
  }

  /* ---------- 特效、飛彈、象徵物、經驗晶石、球/冰球 ---------- */
  function fxAnim(name) { return ART.fx && ART.fx.atlas.actions[name] ? ART.fx.atlas.actions[name] : null; }
  function drawFxArt(name, x, y, prog, ang, size) {
    const act = fxAnim(name); if (!act) return false;
    const n = act.frames.length, fi = prog >= 0 ? Math.min(n - 1, Math.floor(prog * n)) : Math.floor(EB.NOW * (act.fps || 12)) % n;
    const fr = act.frames[fi], r = Array.isArray(fr[0]) ? fr[0] : fr;
    const sc = (act.scale || 1) * (act.size && size ? size / act.size : 1);
    ctx.save();
    if (act.blend === 'screen' || act.blend === 'lighter') ctx.globalCompositeOperation = act.blend;
    ctx.translate(x, y); if (act.rotate && ang !== undefined) ctx.rotate(ang);
    ctx.drawImage(ART.fx.img, r[0], r[1], r[2], r[3], -r[4] * sc, -r[5] * sc, r[2] * sc, r[3] * sc);
    ctx.restore();
    return true;
  }

  function drawProj(p) {
    const el = p.el ? EL[p.el] : null, c1 = el ? el.c : '#a86bff', c2 = el ? el.c2 : '#e0c8ff';
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ell(ctx, p.x, p.y, p.r * 0.9, p.r * 0.4);
    const x = p.x, y = p.y - (p.h || 18), a = Math.atan2(p.vy, p.vx);
    if (drawFxArt(p.prof === 'mine' ? 'shot_mine' : 'shot_' + p.k, x, y, -1, a, p.r * 2)) return;
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, x, y, p.r * (p.k === 'lance' ? 7 : 4.5), c1, 0.85);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.translate(x, y);
    switch (p.k) {
      case 'snowball': ctx.fillStyle = '#f2f9ff'; circ(ctx, 0, 0, p.r * 0.85); ctx.strokeStyle = '#9bd4ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, p.r * 0.85, 0, TAU); ctx.stroke(); break;
      case 'dodgeball': ctx.fillStyle = '#ff7a20'; circ(ctx, 0, 0, p.r); ctx.fillStyle = '#ffe36b'; circ(ctx, -3, -3, p.r * 0.45); ctx.strokeStyle = '#fff8c8'; ctx.lineWidth = 2.2; ctx.rotate(p.spin); ctx.beginPath(); ctx.arc(0, 0, p.r * 0.72, 0.3, Math.PI - 0.3); ctx.stroke(); break;
      case 'fireball': case 'flame': ctx.fillStyle = '#fff3c4'; circ(ctx, 0, 0, p.r * 0.7); ctx.fillStyle = c2; circ(ctx, -Math.cos(a) * p.r * 0.5, -Math.sin(a) * p.r * 0.5, p.r * 0.55); break;
      case 'flame_wave': ctx.rotate(a); ctx.strokeStyle = '#ffb84d'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(-4, 0, p.r * 1.4, -1.1, 1.1); ctx.stroke(); ctx.strokeStyle = '#fff5d4'; ctx.lineWidth = 2.2; ctx.stroke(); break;
      case 'bubble': case 'frost_orb': ctx.fillStyle = 'rgba(150,210,255,.5)'; circ(ctx, 0, 0, p.r); ctx.strokeStyle = '#e0f4ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.stroke(); break;
      case 'needle': case 'wind_bolt': ctx.rotate(a); ctx.fillStyle = p.k === 'wind_bolt' ? '#d8ffea' : '#e8f8ff'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-10, -3); ctx.lineTo(-6, 0); ctx.lineTo(-10, 3); ctx.closePath(); ctx.fill(); break;
      case 'blade': ctx.rotate(a); ctx.strokeStyle = '#eafff2'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(-4, 0, p.r * 1.3, -1.2, 1.2); ctx.stroke(); ctx.strokeStyle = c1; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-7, 0, p.r * 1.2, -1.1, 1.1); ctx.stroke(); break;
      case 'whirl': ctx.rotate(p.spin); ctx.strokeStyle = '#eafff2'; ctx.lineWidth = 2.5; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, p.r * (0.5 + i * 0.3), i * 2, i * 2 + 3.4); ctx.stroke(); } break;
      case 'rock': ctx.rotate(p.spin * 0.5); ctx.fillStyle = '#8a6a4a'; ctx.beginPath(); for (let i = 0; i < 6; i++) { const aa = i * TAU / 6, rr = p.r * (i % 2 ? 0.8 : 1.05); ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); } ctx.closePath(); ctx.fill(); break;
      case 'stone_spear': ctx.rotate(a); ctx.fillStyle = '#e0a960'; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-12, -4); cLineTo(-12, 4); ctx.closePath(); ctx.fill(); break;
      case 'thorn': ctx.rotate(a); ctx.fillStyle = '#a3713a'; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-8, -6); ctx.lineTo(-4, 0); ctx.lineTo(-8, 6); ctx.closePath(); ctx.fill(); break;
      case 'lance': ctx.rotate(a); ctx.fillStyle = 'rgba(200,240,255,.9)'; ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(4, -9); ctx.lineTo(-30, -4); ctx.lineTo(-24, 0); ctx.lineTo(-30, 4); ctx.lineTo(4, 9); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-20, -1.5, 46, 3); break;
      default: ctx.fillStyle = c2; circ(ctx, 0, 0, p.r * 0.75); ctx.fillStyle = '#fff'; circ(ctx, 0, 0, p.r * 0.35);
    }
    ctx.restore();
  }
  function cLineTo(x, y) { ctx.lineTo(x, y); }

  function drawZoneFloor(z) {
    const pr = z.max ? 1 - Math.max(0, z.delay > 0 ? z.delay : z.t) / z.max : 0;
    switch (z.k) {
      case 'meteor': if (z.delay > 0) { ctx.fillStyle = `rgba(255,70,40,${0.12 + pr * 0.25})`; ell(ctx, z.x, z.y, z.r, z.r * 0.8); ctx.strokeStyle = 'rgba(255,90,60,.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r * pr, z.r * 0.8 * pr, 0, 0, TAU); ctx.stroke(); } break;
      case 'lightning_warn': if (z.delay > 0) { ctx.fillStyle = `rgba(255,220,60,${0.2 + 0.25 * Math.abs(Math.sin(EB.NOW * 20))})`; ell(ctx, z.x, z.y, z.r, z.r * 0.78); ctx.strokeStyle = '#ff5a36'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r * pr, z.r * 0.78 * pr, 0, 0, TAU); ctx.stroke(); } break;
      case 'slam': if (z.delay > 0) { ctx.fillStyle = `rgba(168,107,255,${0.12 + pr * 0.3})`; ell(ctx, z.x, z.y, z.r, z.r * 0.8); ctx.strokeStyle = '#c39bff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r * pr, z.r * 0.8 * pr, 0, 0, TAU); ctx.stroke(); } break;
      case 'spike': if (z.delay > 0) { ctx.fillStyle = 'rgba(90,58,18,.4)'; ell(ctx, z.x, z.y, z.r * 0.6, z.r * 0.4); } break;
      case 'line': ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(z.a); ctx.fillStyle = `rgba(255,50,80,${0.15 + 0.25 * Math.abs(Math.sin(EB.NOW * 12))})`; ctx.fillRect(0, -46, z.len, 92); ctx.restore(); break;
      case 'spawn': ctx.save(); ctx.translate(z.x, z.y); ctx.scale(1, 0.75); ctx.rotate(EB.NOW * 4); ctx.strokeStyle = `rgba(190,120,255,${0.4 + pr * 0.6})`; ctx.lineWidth = 3; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, z.r * (0.4 + pr * 0.8), i * 2.1, i * 2.1 + 1.4); ctx.stroke(); } ctx.restore(); break;
      case 'heal': { const a = Math.min(1, z.t / 0.5); ctx.fillStyle = `rgba(80,180,255,${0.22 * a})`; ell(ctx, z.x, z.y, z.r, z.r * 0.8); ctx.strokeStyle = `rgba(160,230,255,${0.7 * a})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.8, 0, 0, TAU); ctx.stroke(); break; }
      case 'ring': { const t = 1 - z.t / z.max; ctx.strokeStyle = rgba(z.col || '#ffffff', 1 - t); ctx.lineWidth = 10 * (1 - t) + 2; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r * (0.3 + t * 0.7), z.r * 0.8 * (0.3 + t * 0.7), 0, 0, TAU); ctx.stroke(); break; }
    }
  }

  function drawZoneTop(z) {
    const zn = { meteor: 'meteor', boom: 'boom', tornado: 'tornado', spikefx: 'spike' }[z.k];
    if (zn && fxAnim(zn)) {
      if (z.k === 'meteor') { if (z.delay > 0 && z.delay < 0.4) { const h = z.delay * 1100; drawFxArt('meteor', z.x + h * 0.3, z.y - h, -1, undefined, 26); } return; }
      if (drawFxArt(zn, z.x, z.y, z.k === 'tornado' ? -1 : 1 - z.t / z.max, undefined, z.r * 2)) return;
    }
    switch (z.k) {
      case 'meteor': if (z.delay > 0 && z.delay < 0.4) { const h = z.delay * 1100; ctx.globalCompositeOperation = 'lighter'; glow(ctx, z.x + h * 0.3, z.y - h, 70, '#ff7a3a', 1); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#5a2a1a'; circ(ctx, z.x + h * 0.3, z.y - h, 13); ctx.fillStyle = '#ffb04a'; circ(ctx, z.x + h * 0.3 - 3, z.y - h - 3, 6); } break;
      case 'lightning_hit': {
        const a = clamp(z.t / (z.max || 0.4), 0, 1);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        glow(ctx, z.x, z.y - 12, z.r * 2.2, '#ffe670', a);
        ctx.strokeStyle = `rgba(255,250,190,${a})`; ctx.lineWidth = 5 * a + 1.5;
        ctx.beginPath(); ctx.moveTo(z.x + 18, z.y - 240); ctx.lineTo(z.x - 14, z.y - 165); ctx.lineTo(z.x + 12, z.y - 105); ctx.lineTo(z.x - 10, z.y - 45); ctx.lineTo(z.x, z.y); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'boom': { const t = 1 - z.t / z.max; ctx.globalCompositeOperation = 'lighter'; glow(ctx, z.x, z.y - 10, z.r * 3 * (0.5 + t), z.col || '#ff7a3a', 1 - t); ctx.globalCompositeOperation = 'source-over'; break; }
      case 'tornado': {
        const a = Math.min(1, z.t / 0.4);
        for (let i = 0; i < 7; i++) {
          const h = i * 14, rr = z.r * (0.35 + i * 0.1), w = EB.NOW * 9 + i;
          ctx.strokeStyle = i % 2 ? `rgba(184,255,216,${0.55 * a})` : `rgba(255,255,255,${0.45 * a})`; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.ellipse(z.x + Math.sin(w * 0.7) * 6, z.y - h, rr, rr * 0.35, 0, w, w + 4.2); ctx.stroke();
        }
        break;
      }
      case 'spikefx': {
        const t = 1 - z.t / z.max, up = t < 0.2 ? t / 0.2 : t > 0.7 ? (1 - t) / 0.3 : 1;
        for (let i = 0; i < 4; i++) {
          const ox = [-12, 8, -2, 14][i], oy = [4, -4, 8, 6][i], h = [34, 26, 20, 16][i] * up;
          ctx.fillStyle = i % 2 ? '#8a5a2b' : '#b07a3e'; ctx.beginPath(); ctx.moveTo(z.x + ox - 8, z.y + oy); ctx.lineTo(z.x + ox, z.y + oy - h); ctx.lineTo(z.x + ox + 8, z.y + oy); ctx.closePath(); ctx.fill();
        }
        break;
      }
    }
  }

  function drawSymbols() {
    for (const s of (EB.G.symbols || [])) {
      const c = s.owner === 0 ? '#4aa8ff' : s.owner === 1 ? '#ff4d6a' : '#ffd34d';
      ctx.fillStyle = rgba(c, 0.2); ell(ctx, s.x, s.y, s.r, s.r * 0.78);
      ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.78, 0, 0, TAU); ctx.stroke();
      const pr = Math.abs(s.cap) / 100;
      if (pr > 0.02) {
        ctx.strokeStyle = s.cap > 0 ? '#4aa8ff' : '#ff4d6a'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r - 6, (s.r - 6) * 0.78, 0, -Math.PI / 2, -Math.PI / 2 + TAU * pr); ctx.stroke();
      }
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(s.x, s.y - 34); ctx.lineTo(s.x + 14, s.y - 16); ctx.lineTo(s.x, s.y + 2); ctx.lineTo(s.x - 14, s.y - 16); ctx.closePath(); ctx.fill();
    }
  }

  function drawPickup(p) {
    const b = Math.sin(p.t * 4) * 4, y = p.y - 18 + b;
    if (p.life < 3 && Math.sin(p.t * 20) < 0) return;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ell(ctx, p.x, p.y, 12, 5);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, p.x, y, 54, p.k === 'heart' ? '#ff4d6a' : p.k === 'magnet' ? '#ffd34d' : '#4aa8ff', 0.7); ctx.globalCompositeOperation = 'source-over';
    if (p.k === 'heart') {
      ctx.fillStyle = '#ff3a5a'; ctx.beginPath(); ctx.moveTo(p.x, y + 9); ctx.bezierCurveTo(p.x - 16, y - 2, p.x - 9, y - 16, p.x, y - 6); ctx.bezierCurveTo(p.x + 9, y - 16, p.x + 16, y - 2, p.x, y + 9); ctx.fill();
    } else if (p.k === 'magnet') {
      ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(p.x, y - 1, 9, Math.PI, 0, false); ctx.lineTo(p.x + 9, y + 7); ctx.moveTo(p.x - 9, y - 1); ctx.lineTo(p.x - 9, y + 7); ctx.stroke();
      ctx.fillStyle = '#e8f2ff'; ctx.fillRect(p.x - 12, y + 4, 6, 4); ctx.fillRect(p.x + 6, y + 4, 6, 4); ctx.lineCap = 'butt';
    } else {
      ctx.fillStyle = '#2d8fff'; circ(ctx, p.x, y, 11); ctx.fillStyle = '#ffe36b';
      ctx.beginPath(); ctx.moveTo(p.x + 2, y - 9); ctx.lineTo(p.x - 5, y + 1); ctx.lineTo(p.x, y + 1); ctx.lineTo(p.x - 2, y + 9); ctx.lineTo(p.x + 5, y - 1); ctx.lineTo(p.x, y - 1); ctx.closePath(); ctx.fill();
    }
  }

  function drawCrystal(cr) {
    if (cr.life < 3 && Math.sin(cr.t * 20) < 0) return;
    const b = Math.sin(cr.t * 4.5 + cr.x * 0.01) * 4, y = cr.y - 18 + b;
    const c1 = cr.gold ? '#ffb820' : EL[cr.el || 'water'].c, c2 = cr.gold ? '#fff2a0' : EL[cr.el || 'water'].c2;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ell(ctx, cr.x, cr.y, cr.gold ? 14 : 11, 5);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; glow(ctx, cr.x, y, cr.gold ? 60 : 42, c1, cr.gold ? 0.85 : 0.65); ctx.restore();
    const s = cr.gold ? 14 : 10.5;
    ctx.fillStyle = c1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(cr.x, y - s * 1.35); ctx.lineTo(cr.x + s, y); ctx.lineTo(cr.x, y + s * 1.1); ctx.lineTo(cr.x - s, y); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = c2;
    ctx.beginPath(); ctx.moveTo(cr.x, y - s * 1.1); ctx.lineTo(cr.x + s * 0.45, y - 1); ctx.lineTo(cr.x, y + s * 0.5); ctx.closePath(); ctx.fill();
  }

  function drawOrbs() {
    for (const o of (EB.G.orbs || [])) {
      const y = o.y - 8 + Math.sin(o.t * 6) * 3;
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, o.x, y, 24, '#5dff9a', 0.7); ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#8bffc4'; ctx.beginPath(); ctx.moveTo(o.x, y - 6); ctx.lineTo(o.x + 5, y); ctx.lineTo(o.x, y + 6); ctx.lineTo(o.x - 5, y); ctx.closePath(); ctx.fill();
    }
  }

  function drawBall(b) {
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ell(ctx, b.x, b.y + 2, b.r * (1 - Math.min(0.4, (b.z || 0) / 200)), b.r * 0.45);
    const y = b.y - b.r - (b.z || 0);
    if (b.puck) {
      ctx.fillStyle = '#181c2c'; ell(ctx, b.x, b.y - 2, b.r, b.r * 0.55);
      ctx.fillStyle = '#2d344e'; ell(ctx, b.x, b.y - 7, b.r, b.r * 0.5);
      ctx.strokeStyle = '#60c8ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(b.x, b.y - 7, b.r, b.r * 0.5, 0, 0, TAU); ctx.stroke();
      return;
    }
    ctx.fillStyle = '#ffffff'; circ(ctx, b.x, y, b.r);
    ctx.save(); ctx.beginPath(); ctx.arc(b.x, y, b.r, 0, TAU); ctx.clip();
    ctx.fillStyle = '#20202a';
    for (let i = 0; i < 3; i++) { const a = b.rot + i * TAU / 3; circ(ctx, b.x + Math.cos(a) * b.r * 0.62, y + Math.sin(a * 0.7) * b.r * 0.5, b.r * 0.32); }
    ctx.restore();
    ctx.strokeStyle = '#20202a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(b.x, y, b.r, 0, TAU); ctx.stroke();
  }

  function teamColor(f) {
    const G = EB.G;
    if (f.player) return '#ffe84a';
    const p = G.player;
    if (G.mode === 'ffa' || G.mode === 'race') return '#ff9ca8';
    if (p && f.team === p.team) return '#8ee0ff';
    return '#ff9ca8';
  }
  function drawVecIcon(c, kind, x, y, r = 6) {
    c.save(); c.translate(x, y); c.strokeStyle = '#180c24'; c.lineWidth = 1.4; c.lineJoin = 'round';
    if (kind === 'star' || kind === 'elite') {
      c.fillStyle = '#ffd845';
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.46 : r; i ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.closePath(); c.fill(); c.stroke();
    } else if (kind === 'crown') {
      c.fillStyle = '#ffd34d';
      c.beginPath(); c.moveTo(-r, r * 0.7); c.lineTo(-r * 1.15, -r * 0.65); c.lineTo(-r * 0.35, -r * 0.05); c.lineTo(0, -r * 0.9); c.lineTo(r * 0.35, -r * 0.05); c.lineTo(r * 1.15, -r * 0.65); c.lineTo(r, r * 0.7); c.closePath(); c.fill(); c.stroke();
    } else if (kind === 'arrow_down') {
      c.fillStyle = '#ffe84a';
      c.beginPath(); c.moveTo(-r * 0.45, -r); c.lineTo(r * 0.45, -r); c.lineTo(r * 0.45, 0); c.lineTo(r * 0.95, 0); c.lineTo(0, r * 1.05); c.lineTo(-r * 0.95, 0); c.lineTo(-r * 0.45, 0); c.closePath(); c.fill(); c.stroke();
    } else if (kind === 'sword') {
      c.fillStyle = '#e8f2ff'; c.beginPath(); c.moveTo(-r * 0.7, r * 0.5); c.lineTo(r * 0.8, -r * 0.8); c.lineTo(r * 0.45, -r * 0.15); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#ffd34d'; c.lineWidth = 2; c.beginPath(); c.moveTo(-r * 0.75, r * 0.55); c.lineTo(r * 0.5, -r * 0.5); c.stroke();
    } else if (kind === 'shield') {
      c.fillStyle = '#4aa8ff'; c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.85, -r * 0.45); c.lineTo(r * 0.65, r * 0.5); c.lineTo(0, r); c.lineTo(-r * 0.65, r * 0.5); c.lineTo(-r * 0.85, -r * 0.45); c.closePath(); c.fill(); c.stroke();
    } else if (kind === 'fire') {
      c.fillStyle = '#ff6028'; c.beginPath(); c.arc(0, r * 0.25, r * 0.65, 0, Math.PI); c.lineTo(0, -r * 0.9); c.closePath(); c.fill(); c.stroke();
    } else if (kind === 'thumbsup') {
      c.fillStyle = '#ffd34d'; circ(c, 0, 0, r * 0.78); c.stroke();
    } else {
      const fxCol = { poison: '#9b4dff', root: '#8c6e4e', lock: '#ffa834', barrier: '#5ce1ff', cloak: '#cfd8ff', haste: '#46f0a8', magnet: '#ffd34d', eye: '#ff5278', mute: '#ff5252', ban: '#ff4848', slow: '#64a8ff', confuse: '#f27bff', noheal: '#ff6060', defdn: '#ff8a48', rev: '#d07bff', noturn: '#ffb84d', noarm: '#a8b0c8' };
      c.fillStyle = fxCol[kind] || '#ffd34d'; circ(c, 0, 0, r * 0.78); c.stroke();
      c.fillStyle = '#ffffff'; circ(c, -r * 0.22, -r * 0.22, r * 0.25);
    }
    c.restore();
  }

  function drawOverhead(f) {
    const G = EB.G;
    if (f.dead || f.def.mon === 'dummy') return;
    const s = f.r / 18, top = f.def.mon ? (f.def.mon === 'bat' ? f.y - 50 : f.def.boss ? f.y - 130 : f.y - f.r * 2.6 - 8) : f.y - 68 * s;
    if (f.def.mon) {
      if (f.def.boss || (!f.elite && f.hp >= f.maxHp)) return;
      const w = f.elite ? 40 : 32;
      ctx.fillStyle = '#0e0c1e'; rrect(ctx, f.x - w / 2 - 2, top - 2, w + 4, 8, 3); ctx.fill();
      ctx.fillStyle = f.elite ? '#ffd845' : '#ff4d6a'; rrect(ctx, f.x - w / 2, top, Math.max(2, w * f.hp / f.maxHp), 4.5, 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(f.x - w / 2 + 1, top, Math.max(0, w * f.hp / f.maxHp - 2), 1.5);
      if (f.elite) {
        drawVecIcon(ctx, 'elite', f.x - 16, top - 11.5, 5.5);
        outlineText(ctx, '精英', f.x + 5, top - 11, 11, '#ffd845');
      }
      return;
    }
    const w = 46, tc = teamColor(f), pct = clamp(f.hp / f.maxHp, 0, 1);
    ctx.fillStyle = '#0b1024'; rrect(ctx, f.x - w / 2 - 2, top - 2, w + 4, 10, 4); ctx.fill();
    ctx.strokeStyle = '#ffffff44'; ctx.lineWidth = 1; rrect(ctx, f.x - w / 2 - 1.5, top - 1.5, w + 3, 9, 3.5); ctx.stroke();
    ctx.fillStyle = pct < 0.3 ? '#ff4866' : (f.player ? '#64e822' : tc);
    rrect(ctx, f.x - w / 2, top, Math.max(2, w * pct), 6, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; rrect(ctx, f.x - w / 2 + 1, top + 0.6, Math.max(0, w * pct - 2), 1.8, 1); ctx.fill();
    if (f.isKing) {
      drawVecIcon(ctx, 'crown', f.x - ctx.measureText(f.name).width * 0.55 - 10, top - 12.5, 6.5);
    }
    outlineText(ctx, f.name, f.x, top - 12, 13.5, tc);
    if (f.st) {
      const ic = []; for (const k in f.st) if (f.st[k] > 0 && EB.FXD[k] && EB.FXD[k][2]) ic.push(EB.FXD[k][2]);
      ic.slice(0, 4).forEach((tok, idx) => drawVecIcon(ctx, tok, f.x + w / 2 + 10 + idx * 12, top + 3, 5.2));
    }
    if (f.player) {
      ctx.fillStyle = '#ffe84a'; ctx.strokeStyle = '#180c00'; ctx.lineWidth = 1.6;
      const y = top - 28 + Math.sin(EB.NOW * 5) * 2;
      ctx.beginPath(); ctx.moveTo(f.x - 6.5, y); ctx.lineTo(f.x + 6.5, y); ctx.lineTo(f.x, y + 7.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (f.chat && f.chat.t > 0) {
      const a = clamp(f.chat.t / 0.4, 0, 1), bx = f.x, by = top - 34;
      const msg = f.chat.txt || '';
      ctx.save(); ctx.globalAlpha = a;
      ctx.font = 'bold 13px Huninn,"PingFang HK","Microsoft JhengHei",sans-serif';
      const tw = Math.max(54, ctx.measureText(msg).width + 32), bh = 25;
      ctx.fillStyle = '#ffffff'; rrect(ctx, bx - tw / 2, by - bh, tw, bh, 10); ctx.fill();
      ctx.strokeStyle = '#0e52ba'; ctx.lineWidth = 2.2; rrect(ctx, bx - tw / 2, by - bh, tw, bh, 10); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(bx - 5, by - 1); ctx.lineTo(bx + 5, by - 1); ctx.lineTo(bx, by + 6); ctx.closePath(); ctx.fill();
      drawVecIcon(ctx, f.chat.ic || 'sword', bx - tw / 2 + 13, by - bh / 2, 6.2);
      ctx.fillStyle = '#082058'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(msg, bx + 7, by - bh / 2 + 0.5);
      ctx.restore();
    }
  }

  function drawSwing(f) {
    if (f.swing <= 0 || f.dead) return;
    const m = melOf(f.def), el = EL[f.def.el || 'fire'], [a0, a1, s0, s1] = swingPath(f), p = 1 - f.swing / (f.swMax || 0.24);
    if (p < s0) return;
    const k = easeIn(clamp((p - s0) / (s1 - s0), 0, 1)), fade = p > s1 ? 1 - (p - s1) / (1 - s1) : 1;
    const head = f.aim + lerp(a0, a1, k), tail = f.aim + lerp(a0, a1, Math.max(0, k - (p > s1 ? 0.9 * (p - s1) / (1 - s1) + 0.1 : 0.75)));
    const R = m.range + 12, r0 = R * 0.45, ccw = a1 < a0;
    ctx.save(); ctx.translate(f.x, f.y - 18 - (f.z || 0)); ctx.scale(1, 0.75);
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.arc(0, 0, R, tail, head, ccw); ctx.arc(0, 0, r0, head, tail, !ccw); ctx.closePath();
    ctx.fillStyle = rgba(el.c2, 0.62 * fade); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, R * 0.98, tail, head, ccw); ctx.arc(0, 0, R * 0.78, head, tail, !ccw); ctx.closePath();
    ctx.fillStyle = rgba('#ffffff', 0.88 * fade); ctx.fill();
    ctx.restore();
  }

  function drawFx(e) {
    const q = 1 - e.life / e.max, y = e.y - e.z;
    if (drawFxArt(e.k === 'ring2' ? 'ring' : e.k, e.x, y, q, e.a, e.size)) return;
    ctx.globalCompositeOperation = 'lighter';
    if (e.k === 'spark') {
      glow(ctx, e.x, y, e.size * (1.2 + q), e.col, 1 - q);
      ctx.strokeStyle = rgba('#ffffff', 1 - q); ctx.lineCap = 'round';
      for (const [a, l] of e.rays) {
        const L = e.size * l * (0.35 + 0.65 * easeOut(q)), r0 = L * Math.min(0.85, q * 1.4);
        ctx.lineWidth = 4 * (1 - q) + 1;
        ctx.beginPath(); ctx.moveTo(e.x + Math.cos(a) * r0, y + Math.sin(a) * r0 * 0.8); ctx.lineTo(e.x + Math.cos(a) * L, y + Math.sin(a) * L * 0.8); ctx.stroke();
      }
      if (q < 0.4) { drawStar(ctx, e.x, y, e.size * 0.34 * (1 - q), rgba('#ffe868', 1 - q / 0.4)); drawStar(ctx, e.x, y, e.size * 0.22 * (1 - q), rgba('#ffffff', 1 - q / 0.4)); }
    } else if (e.k === 'slash') {
      const L = e.size * easeOut(Math.min(1, q * 2.5)), ca = Math.cos(e.a), sa = Math.sin(e.a) * 0.8;
      glow(ctx, e.x, y, e.size * 1.2, e.col, 0.68 * (1 - q));
      ctx.strokeStyle = rgba('#ffffff', 1 - q); ctx.lineWidth = 6 * (1 - q) + 1.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(e.x - ca * L * 0.5, y - sa * L * 0.5); ctx.lineTo(e.x + ca * L * 0.5, y + sa * L * 0.5); ctx.stroke();
    } else if (e.k === 'ring2') {
      const r = e.size * (0.25 + 0.85 * easeOut(q));
      ctx.strokeStyle = rgba(e.col, 0.92 * (1 - q)); ctx.lineWidth = 9 * (1 - q) + 1.5;
      ctx.beginPath(); ctx.ellipse(e.x, y, r, r * 0.72, 0, 0, TAU); ctx.stroke();
    } else if (e.k === 'guard') {
      const r = e.size * 0.5 * (0.8 + 0.5 * easeOut(q));
      glow(ctx, e.x, y, e.size * 1.4, e.col, 0.85 * (1 - q));
      ctx.strokeStyle = rgba('#ffffff', 1 - q); ctx.lineWidth = 5 * (1 - q) + 1.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(e.x, y, r * 0.55, r, e.a, -1.1, 1.1); ctx.stroke();
    } else if (e.k === 'muzzle') {
      glow(ctx, e.x, y, e.size * 1.6, e.col, 1 - q);
      ctx.fillStyle = rgba('#ffffff', 1 - q); circ(ctx, e.x, y, e.size * 0.25 * (1 - q));
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'butt';
  }

  function drawDying(f) {
    const p = 1 - f.dieT / 0.8, side = Math.cos(f.dieA) >= 0 ? 1 : -1;
    const o = Object.assign({}, f, {
      x: f.dieX + Math.cos(f.dieA) * 130 * easeOut(p), y: f.dieY + Math.sin(f.dieA) * 80 * easeOut(p),
      z: f.dieZ + Math.sin(Math.min(1, p * 1.3) * Math.PI) * 70, rot: side * p * Math.PI * 1.6,
      flash: p < 0.15 ? 1 : 0, hurt: 0.2, swing: 0, sk: null, stun: 0, frz: 0, armor: 0,
    });
    EB.drawChar(ctx, o, Math.max(0, 1 - p * p));
  }

  function drawCutin(ci) {
    const W = EB.W, H = EB.H, t = 1 - ci.t / ci.max, f = ci.f, el = EL[f.def.el];
    const slide = t < 0.18 ? easeOut(t / 0.18) : t > 0.82 ? 1 - easeIn((t - 0.82) / 0.18) : 1;
    const bh = Math.min(126, H * 0.24), by = H * 0.34;
    ctx.fillStyle = `rgba(0,18,56,${0.32 * slide})`; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate((1 - slide) * -W, 0);
    ctx.beginPath(); ctx.moveTo(0, by + 14); ctx.lineTo(W, by); ctx.lineTo(W, by + bh - 14); ctx.lineTo(0, by + bh); ctx.closePath();
    const gr = ctx.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, '#073c94'); gr.addColorStop(0.45, rgba(el.c, 0.94)); gr.addColorStop(1, rgba(el.c2, 0.88));
    ctx.fillStyle = gr; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 14; i++) { const yy = by + ((i * 37) % bh), xx = ((EB.NOW * 1600 + i * 211) % (W + 300)) - 150; ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + 120, yy - 4); ctx.stroke(); }
    const bPort = ((f.pal || 0) === 0 && !ART.packs[f.def.id]) ? BUILTIN.portraits[f.def.id] : null;
    if (bPort && bPort.naturalWidth > 0) {
      const ph = bh * 0.98, pw = ph * (bPort.naturalWidth / bPort.naturalHeight);
      ctx.drawImage(bPort, Math.min(W * 0.22, 150) - pw * 0.5 + t * 18, by + bh * 0.96 - ph, pw, ph);
    } else {
      const cDef = f.def.hover ? Object.assign({}, f.def, { hover: false }) : f.def;
      const sc = bh / 76, o = Object.assign({}, f, { def: cDef, x: 0, y: 0, face: Math.PI / 2 - 0.35, aim: Math.PI / 2 - 0.35, swing: 0, atkT: 0, shotT: 0, magT: 0, guardT: 0, z: 0, downT: 0, hurt: 0, flash: 0, frz: 0, stun: 0, sk: null, armor: 0, recoil: 0, moving: false, rot: 0 });
      ctx.save(); ctx.translate(Math.min(W * 0.22, 150) + t * 18, by + bh * 0.92); ctx.scale(sc, sc); EB.drawChar(ctx, o, 1); ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = '#ffd845'; ctx.fillRect(0, by + bh - 4, W, 4); ctx.fillRect(0, by + 10, W, 4);
    const tx = Math.min(W * 0.62, W - 150) - t * 20;
    outlineText(ctx, chName(f.def), tx, by + bh * 0.3, Math.round(bh * 0.17), '#ffffff');
    outlineText(ctx, ci.name, tx, by + bh * 0.62, Math.round(bh * 0.32), '#ffe852');
    ctx.restore();
  }

  function drawWeather() {
    const G = EB.G;
    if (!G || G.map.weather === 'none' || G.q < 0.6) return;
    const w = G.map.weather, cnt = 18;
    ctx.fillStyle = w === 'snow' ? 'rgba(240,250,255,.65)' : w === 'ember' ? 'rgba(255,150,60,.65)' : w === 'leaf' ? 'rgba(130,235,140,.55)' : 'rgba(220,248,255,.35)';
    for (let i = 0; i < cnt; i++) {
      const px = ((i * 197 + EB.NOW * (w === 'wind' ? 220 : 40)) % EB.W);
      const py = ((i * 131 + EB.NOW * (w === 'ember' ? -60 : 55)) % EB.H + EB.H) % EB.H;
      if (w === 'wind') ctx.fillRect(px, py, 24, 2);
      else circ(ctx, px, py, w === 'snow' ? 2.5 : 3);
    }
  }

  /* ---------- 小地圖 ---------- */
  EB.drawMinimap = function drawMinimap(mm) {
    const G = EB.G;
    if (!mm || !G) return;
    const g = mm.getContext('2d'), mw = mm.width, mh = mm.height;
    g.clearRect(0, 0, mw, mh);
    g.fillStyle = 'rgba(10,14,32,.65)'; g.fillRect(0, 0, mw, mh);
    const sx = mw / G.map.w, sy = mh / G.map.h;
    g.fillStyle = 'rgba(120,140,190,.45)';
    for (const o of G.map.obs) {
      if (o.w != null) g.fillRect((o.x - o.w / 2) * sx, (o.y - o.h / 2) * sy, o.w * sx, o.h * sy);
      else circ(g, o.x * sx, o.y * sy, Math.max(2, o.r * sx));
    }
    for (const s of (G.symbols || [])) {
      g.fillStyle = s.owner === 0 ? '#4aa8ff' : s.owner === 1 ? '#ff4d6a' : '#ffd34d';
      g.fillRect(s.x * sx - 3, s.y * sy - 3, 6, 6);
    }
    if (G.ball) { g.fillStyle = '#fff'; circ(g, G.ball.x * sx, G.ball.y * sy, 3.2); }
    for (const f of G.fighters) {
      if (f.dead) continue;
      if (f.player) g.fillStyle = '#ffd34d';
      else if (f.def.boss) g.fillStyle = '#d380ff';
      else if (f.def.mon) g.fillStyle = '#ff8a5c';
      else if (G.player && f.team === G.player.team && G.mode !== 'ffa' && G.mode !== 'race') g.fillStyle = '#4aa8ff';
      else g.fillStyle = '#ff4d6a';
      circ(g, f.x * sx, f.y * sy, f.player ? 3.8 : f.def.boss ? 4.2 : 2.5);
    }
  };

  function drawFootsteps() {
    for (const s of (EB.G.footsteps || [])) {
      const a = clamp(s.t / s.max, 0, 1) * 0.55;
      const el = EL[s.el || 'fire'];
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.globalAlpha = a;
      ctx.fillStyle = el ? el.c2 : '#fff';
      ell(ctx, 0, -4, 4.5, 2.2); ell(ctx, 3, 4, 4.5, 2.2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawSpirit(s) {
    const el = EL[s.el || 'fire'], bob = Math.sin(s.t * 4.5) * 5, y = s.y - 22 + bob;
    if (s.life < 3 && Math.sin(s.t * 20) < 0) return;
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ell(ctx, s.x, s.y + 2, 11, 4.5);
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, s.x, y, 42, el.c, 0.72); ctx.globalCompositeOperation = 'source-over';
    const w = Math.sin(s.t * 11) * 3;
    ctx.fillStyle = rgba(el.c2, 0.75);
    ctx.beginPath(); ctx.moveTo(s.x - 4, y); ctx.quadraticCurveTo(s.x - 16, y - 10 - w, s.x - 10, y + 4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(s.x + 4, y); ctx.quadraticCurveTo(s.x + 16, y - 10 - w, s.x + 10, y + 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = el.c; circ(ctx, s.x, y, 8);
    ctx.fillStyle = '#fff'; circ(ctx, s.x - 2, y - 2, 2.8);
  }

  /* ---------- 主渲染管線 ---------- */
  const ENT = [];
  EB.render = function render() {
    if (!ctx) return;
    const G = EB.G, W = EB.W, H = EB.H, DPR = EB.DPR;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07080f'; ctx.fillRect(0, 0, cv.width, cv.height);
    if (!G || G.headless) return;
    const z = cam.z * DPR, sh = G.shake || 0;
    const ox = (sh ? rand(-sh, sh) : 0) - (G.ckx || 0), oy = (sh ? rand(-sh, sh) : 0) - (G.cky || 0);
    ctx.setTransform(z, 0, 0, z, W * DPR / 2 - (cam.x + ox) * z, H * DPR / 2 - (cam.y + oy) * z);

    drawGround();
    for (const z of (G.map.zones || [])) {
      if (z.type !== 'gust') continue;
      const dir = (z.fx || 0) >= 0 ? 1 : -1;
      ctx.strokeStyle = 'rgba(200,255,235,.34)'; ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const py = z.y + 18 + (i * 22) % Math.max(20, z.h - 24);
        const span = Math.max(40, z.w - 80);
        const px = z.x + 20 + (((EB.NOW * 220 * (dir > 0 ? 1 : -1) + i * 230) % span + span) % span);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 38 * dir, py); ctx.stroke();
      }
    }
    if (G.mode === 'symbol') drawSymbols();
    drawOrbs();
    drawFootsteps();
    for (const zz of (G.zones || [])) drawZoneFloor(zz);
    for (const g of (G.ghosts || [])) EB.drawChar(ctx, g.o, 0.4 * g.life / 0.22);

    ENT.length = 0;
    for (const f of G.fighters) {
      if (!f.dead || (f.def.mon && f.gone > 0)) ENT.push({ y: f.y, t: 0, o: f });
      else if (f.dieT > 0 && !f.def.mon) ENT.push({ y: f.dieY, t: 4, o: f });
    }
    for (const o of G.map.obs) ENT.push({ y: o.y + (o.h ? o.h / 2 : 0), t: 1, o });
    for (const p of (G.pickups || [])) ENT.push({ y: p.y, t: 2, o: p });
    for (const s of (G.spirits || [])) ENT.push({ y: s.y, t: 5, o: s });
    for (const c of (G.crystals || [])) ENT.push({ y: c.y, t: 6, o: c });
    if (G.ball) ENT.push({ y: G.ball.y, t: 3, o: G.ball });
    ENT.sort((a, b) => a.y - b.y);

    const pEye = G.player && G.player.st && G.player.st.evilEye > 0;
    for (const e of ENT) {
      if (e.t === 0) {
        const f = e.o;
        if (f.def.mon) drawMon(ctx, f);
        else {
          if (f.pet) drawPet(ctx, f);
          let a = f.inv > 0 && f.spawnT <= 0 && !(f.st && f.st.barrier > 0) ? (Math.sin(EB.NOW * 30) > 0 ? 0.45 : 0.9) : 1;
          if (f.st && f.st.cloak > 0) a = (f.player || (G.player && f.team === G.player.team)) ? 0.42 : (pEye ? 0.58 : 0.12);
          drawSwing(f); EB.drawChar(ctx, f, a);
          if (f.st && f.st.cloak > 0 && pEye && G.player && f.team !== G.player.team) {
            ctx.save(); ctx.strokeStyle = '#ff6ae0'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
            ctx.beginPath(); ctx.ellipse(f.x, f.y - 24, 22, 28, 0, 0, TAU); ctx.stroke(); ctx.restore();
          }
          if (f.st && f.st.barrier > 0) {
            ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(155,224,255,.85)'; ctx.lineWidth = 3;
            ctx.fillStyle = 'rgba(120,200,255,.18)'; ctx.beginPath(); ctx.ellipse(f.x, f.y - 24 - (f.z || 0), 30, 36, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
          }
        }
      } else if (e.t === 1) drawObs(e.o);
      else if (e.t === 2) drawPickup(e.o);
      else if (e.t === 4) drawDying(e.o);
      else if (e.t === 5) drawSpirit(e.o);
      else if (e.t === 6) drawCrystal(e.o);
      else drawBall(e.o);
    }

    if (G.map.theme === 'pitch' || G.map.theme === 'rink') drawGoals(true);
    for (const f of G.fighters) if (!f.dead && !f.def.mon && f.sk && f.sk.id === 'spin') {
      ctx.save(); ctx.translate(f.x, f.y - 14); ctx.scale(1, 0.6); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) { const a = EB.NOW * 12 + i * TAU / 6; glow(ctx, Math.cos(a) * 70, Math.sin(a) * 70, 56, i % 2 ? '#ff5a36' : '#ffc04a', 0.9); }
      ctx.restore();
    }
    for (const p of G.projs) drawProj(p);
    for (const zz of (G.zones || [])) drawZoneTop(zz);
    for (const e of (G.fx || [])) drawFx(e);

    ctx.globalCompositeOperation = 'lighter';
    for (const p of (G.parts || [])) if (p.glow) glow(ctx, p.x, p.y - p.z, p.size * 2.6, p.color, Math.min(1, p.life / p.max * 1.5));
    ctx.globalCompositeOperation = 'source-over';
    for (const p of (G.parts || [])) if (!p.glow) { ctx.globalAlpha = Math.min(1, p.life / p.max * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.z - p.size / 2, p.size, p.size); }
    ctx.globalAlpha = 1;
    for (const f of G.fighters) drawOverhead(f);
    if (G.mode === 'tut') drawTutWorld();
    for (const t of (G.texts || [])) {
      const k = 1 - t.life / t.max, y = t.y - k * 34, sc = t.sc * (k < 0.15 ? 0.6 + k / 0.15 * 0.6 : 1.2 - Math.min(0.2, (k - 0.15)));
      ctx.globalAlpha = Math.min(1, t.life / t.max * 3);
      outlineText(ctx, t.txt, t.x, y, 20 * sc, t.col);
    }
    ctx.globalAlpha = 1;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawWeather();
    if (G.flashT > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(0.32, G.flashT * 2.4)})`; ctx.fillRect(0, 0, W, H); }
    if (G.cutin) drawCutin(G.cutin);
    drawIndicators();
    const p = G.player;
    if (p && !p.dead && p.hp < p.maxHp * 0.3) {
      const a = 0.25 + 0.15 * Math.sin(EB.NOW * 6);
      const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
      gr.addColorStop(0, 'rgba(255,0,40,0)'); gr.addColorStop(1, `rgba(255,0,40,${a})`);
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    }
    if (p && p.dead && p.resp > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
      outlineText(ctx, `${Math.ceil(p.resp)}`, W / 2, H * 0.42, 64, '#ffffff');
    }
    const mm = $('#mm');
    if (mm) EB.drawMinimap(mm);
  };

  function drawTutWorld() {
    const T = EB.G.tut; if (!T || T.step < 0 || T.wait > 0) return;
    const st = ['move', 'melee', 'shot', 'guard', 'skill', 'elem'][T.step];
    const b = Math.sin(EB.NOW * 6) * 6;
    if (st === 'move') {
      ctx.globalCompositeOperation = 'lighter'; glow(ctx, T.tx, T.ty, 140, '#ffd34d', 0.5 + 0.2 * Math.sin(EB.NOW * 5)); ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(T.tx, T.ty, 46, 36, 0, 0, TAU); ctx.stroke();
      ctx.setLineDash([10, 12]); ctx.lineDashOffset = -EB.NOW * 40; ctx.strokeStyle = 'rgba(255,211,77,.7)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(EB.G.player.x, EB.G.player.y); ctx.lineTo(T.tx, T.ty); ctx.stroke(); ctx.setLineDash([]);
      drawVecIcon(ctx, 'arrow_down', T.tx, T.ty - 52 + b, 14);
    }
    if (T.targets) for (const d of T.targets) if (EB.G.fighters.includes(d)) drawVecIcon(ctx, 'arrow_down', d.x, d.y - 78 + b, 13);
  }

  function w2s(x, y) { return [(x - cam.x) * cam.z + EB.W / 2, (y - cam.y) * cam.z + EB.H / 2]; }
  function drawIndicators() {
    const G = EB.G, W = EB.W, H = EB.H, p = G.player; if (!p) return;
    const list = [];
    if (G.ball) list.push({ x: G.ball.x, y: G.ball.y, c: '#ffffff', ball: true });
    for (const f of G.fighters) if (f.def.boss && !f.dead) list.push({ x: f.x, y: f.y, c: '#c39bff' });
    for (const it of list) {
      const [sx, sy] = w2s(it.x, it.y - 14), m = 34;
      if (sx > m && sx < W - m && sy > m + 40 && sy < H - m) continue;
      const cx = W / 2, cy = H / 2, a = Math.atan2(sy - cy, sx - cx);
      const ex = clamp(sx, m, W - m), ey = clamp(sy, m + 44, H - m);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
      ctx.fillStyle = 'rgba(0,0,0,.5)'; circ(ctx, 0, 0, 16);
      ctx.fillStyle = it.c; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(2, -9); ctx.lineTo(2, 9); ctx.closePath(); ctx.fill();
      ctx.restore();
      if (it.ball) { ctx.fillStyle = '#fff'; circ(ctx, ex, ey, 6); }
    }
    const boss = G.fighters.find(f => f.def.boss && !f.dead);
    if (boss) {
      const w = Math.min(W * 0.5, 360), x = W / 2 - w / 2, y = 58 + ((EB.HUD && EB.HUD.topInset) || 0);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; rrect(ctx, x - 3, y - 3, w + 6, 16, 6); ctx.fill();
      const gr = ctx.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#a86bff'); gr.addColorStop(1, '#ff4d9a');
      ctx.fillStyle = gr; rrect(ctx, x, y, Math.max(4, w * boss.hp / boss.maxHp), 10, 5); ctx.fill();
      outlineText(ctx, boss.name, W / 2, y + 26, 15, '#e0c8ff');
    }
  }

  EB.camUpdate = function camUpdate(dt, snap) {
    const G = EB.G, W = EB.W, H = EB.H;
    if (!G) return;
    const p = G.player || G.fighters[0]; if (!p) return;
    let tx = p.x + Math.cos(p.aim || p.face) * 30, ty = p.y - 20 + Math.sin(p.aim || p.face) * 22;
    if (G.ball) { tx = lerp(p.x, G.ball.x, 0.35); ty = lerp(p.y, G.ball.y, 0.35) - 20; }
    const base = (G.mode === 'soccer' || G.mode === 'hockey') ? 560 : 500;
    cam.z = clamp(Math.min(W, H) / base, 0.5, 1.5);
    if (Math.max(W, H) / cam.z < 760) cam.z = Math.max(W, H) / 760;
    cam.z *= 1 + (G.zoomP || 0);
    const kd = Math.exp(-dt * 10); G.zoomP = (G.zoomP || 0) * Math.exp(-dt * 7); G.ckx = (G.ckx || 0) * kd; G.cky = (G.cky || 0) * kd;
    if (G.flashT > 0) G.flashT -= dt;
    if (G.cutin) { G.cutin.t -= dt; if (G.cutin.t <= 0) G.cutin = null; }
    const vw = W / cam.z, vh = H / cam.z, M = G.map, mg = 70;
    tx = vw >= M.w + mg * 2 ? M.w / 2 : clamp(tx, vw / 2 - mg, M.w - vw / 2 + mg);
    ty = vh >= M.h + mg * 2 ? M.h / 2 : clamp(ty, vh / 2 - mg - 30, M.h - vh / 2 + mg);
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  };
  EB.screenToWorld = (sx, sy) => [(sx - EB.W / 2) / cam.z + cam.x, (sy - EB.H / 2) / cam.z + cam.y];

  EB.elemCycleSVG = function elemCycleSVG(size) {
    const r = size * 0.15, c = size / 2, d = size * 0.33;
    const pos = { water: [c, c - d], fire: [c + d, c], wind: [c, c + d], earth: [c - d, c] };
    const order = ['water', 'fire', 'wind', 'earth'];
    let s = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="overflow:visible"><defs><marker id="ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#ffd34d"/></marker></defs>`;
    order.forEach((e, i) => {
      const a = pos[e], b = pos[order[(i + 1) % 4]];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      s += `<line x1="${a[0] + ux * (r + 6)}" y1="${a[1] + uy * (r + 6)}" x2="${b[0] - ux * (r + 10)}" y2="${b[1] - uy * (r + 10)}" stroke="#ffd34d" stroke-width="5" stroke-dasharray="10 8" marker-end="url(#ah)"><animate attributeName="stroke-dashoffset" from="36" to="0" dur="0.9s" repeatCount="indefinite"/></line>`;
    });
    order.forEach(e => { const a = pos[e]; s += `<circle cx="${a[0]}" cy="${a[1]}" r="${r}" fill="${EL[e].c}" stroke="#fff" stroke-width="3"/><text x="${a[0]}" y="${a[1] + r * 0.36}" font-size="${r * 1.05}" text-anchor="middle" fill="#fff" font-weight="700" style="paint-order:stroke" stroke="#0008" stroke-width="3">${EL[e].name}</text>`; });
    return s + '</svg>';
  };

  /* ---------- 美術包範本匯出 ---------- */
  EB.artTemplate = function artTemplate(id) {
    const slot = ART_SLOTS().find(x => x.id === id), CELL = ['boss', 'dragon', 'treant', 'gargoyle'].includes(id) ? 192 : id === 'golem' ? 128 : 96;
    const kind = slot.kind;
    const savePack = ART.packs[id], saveFx = ART.fx, saveNow = EB.NOW, saveCtx = ctx;
    delete ART.packs[id]; if (id === 'fx') ART.fx = null;
    let atlas;
    if (kind === 'fx') {
      const list = [['spark', 6, 60, 'lighter', true], ['slash', 4, 60, 'lighter', true], ['ring', 6, 90, 'lighter', false], ['muzzle', 3, 30, 'lighter', false], ['guard', 4, 46, 'lighter', true], ['boom', 6, 120, 'lighter', false],
        ['meteor', 1, 26, 'normal', false], ['tornado', 6, 190, 'normal', false], ['spike', 6, 80, 'normal', false],
        ...['fireball', 'flame', 'bubble', 'needle', 'blade', 'whirl', 'rock', 'thorn', 'lance', 'mon', 'mine'].map(k => ['shot_' + k, 4, 0, 'normal', true])];
      atlas = { id, image: 'sheet.png', actions: {} };
      const CF = 160, cols = 6, cv2 = document.createElement('canvas'); cv2.width = cols * CF; cv2.height = list.length * CF;
      const FSC = { ring: 0.7, boom: 0.5, tornado: 0.8 }, FOY = { tornado: 40, spike: 20 };
      ctx = cv2.getContext('2d');
      list.forEach(([name, n, size, blend, rotate], row) => {
        const frames = [];
        for (let i = 0; i < n; i++) {
          const cx = i * CF + CF / 2, cy = row * CF + CF / 2, q = (i + 0.5) / n;
          ctx.save(); ctx.beginPath(); ctx.rect(i * CF, row * CF, CF, CF); ctx.clip();
          const sc = FSC[name] || 1;
          ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
          if (name.startsWith('shot_')) {
            const k = name.slice(5), pr = { x: cx, y: cy + 18, h: 18, r: k === 'lance' ? 16 : k === 'mine' ? 14 : 9, vx: 1, vy: 0, k: k === 'mine' ? 'thorn' : k, el: k === 'mon' ? null : { fireball: 'fire', flame: 'fire', bubble: 'water', needle: 'water', lance: 'water', blade: 'wind', whirl: 'wind', rock: 'earth', thorn: 'earth', mine: 'earth' }[k], spin: i * 0.8, prof: '' };
            drawProj(pr);
          } else if (['meteor', 'tornado', 'spike', 'boom'].includes(name)) {
            const z = { k: name === 'spike' ? 'spikefx' : name, x: cx, y: cy + (name === 'tornado' ? 40 : name === 'spike' ? 20 : 0), r: name === 'boom' ? 62 : 95, t: (1 - q) * 0.7, max: 0.7, delay: name === 'meteor' ? 0.0001 : 0, col: '#ff7a3a' };
            if (name === 'meteor') { ctx.fillStyle = '#5a2a1a'; circ(ctx, cx, cy, 13); ctx.fillStyle = '#ffb04a'; circ(ctx, cx - 3, cy - 3, 6); }
            else drawZoneTop(z);
          } else {
            const e = { k: name === 'ring' ? 'ring2' : name, x: cx, y: cy, z: 0, a: 0, size, col: '#ffc04a', life: (1 - q) * 0.3, max: 0.3, rays: Array.from({ length: 8 }, (_, j) => [j * TAU / 8, 0.9]) };
            drawFx(e);
          }
          ctx.restore();
          frames.push([i * CF, row * CF, CF, CF, CF / 2, CF / 2 + (FOY[name] || 0) * sc]);
        }
        const act = { fps: 12, frames };
        if (blend !== 'normal') act.blend = blend;
        if (rotate) act.rotate = true;
        if (size) act.size = size;
        if (FSC[name]) act.scale = Math.round(1 / FSC[name] * 100) / 100;
        atlas.actions[name] = act;
      });
      ctx = saveCtx; ART.fx = saveFx; EB.NOW = saveNow;
      return { canvas: cv2, atlas };
    }
    const ACTS = kind === 'char' ? CHAR_ACTIONS : MON_ACTIONS;
    const total = Object.values(ACTS).reduce((a, b) => a + b, 0);
    const cv2 = document.createElement('canvas'); cv2.width = 8 * CELL; cv2.height = total * CELL;
    const c = cv2.getContext('2d');
    atlas = { id, image: 'sheet.png', scale: 1, shadow: true, actions: {} };
    let row = 0;
    const base = kind === 'char' ? CHM[id] : Object.assign({}, MON[id], { mon: id, el: 'fire' });
    for (const [name, n] of Object.entries(ACTS)) {
      const frames = [];
      for (let i = 0; i < n; i++) {
        const fr = [], q = (i + 0.5) / n;
        for (let d = 0; d < 8; d++) {
          const face = -d * TAU / 8, cx = d * CELL + CELL / 2, cy = row * CELL + CELL - 14;
          const f = Object.assign(EB.fakeFighter(base), { x: cx, y: cy, face, aim: face, r: kind === 'char' ? 18 : (MON[id].r || 16), mods: EB.MODS0(), st: {}, hurtA: face + Math.PI });
          EB.NOW = i * 0.25;
          if (kind === 'char') {
            if (name === 'walk' || name === 'run') { f.moving = true; f.walk = q * TAU; f.running = name === 'run'; }
            if (name === 'melee') { f.swMax = 0.574; f.swing = 0.574 * (1 - q); f.mstep = 1; f.atkT = 0.2; }
            if (name === 'shot') { f.atkT = 0.2; f.recoil = 0.1 * (1 - q); }
            if (name === 'magic' || name === 'skill') { f.atkT = 0.2; f.magT = 0.45 * (1 - q); f.magMax = 0.45; f.mods = Object.assign(EB.MODS0(), { magic: { el: base.el } }); }
            if (name === 'guard') { f.guardT = i === 0 ? 0.2 : 0; f.grecT = i === 0 ? 0 : 0.05; }
            if (name === 'hurt') f.hurt = 0.24 * (1 - q);
            if (name === 'down') { f.rot = (i === 0 ? 0.6 : 1.35); f.hurt = 0.1; }
            drawCharProc(c, f, 1);
          } else {
            const save = EB.G;
            EB.G = EB.G || { t: 0 }; const gt = EB.G.t; EB.G.t = i * 0.2;
            if (name === 'walk') { f.moving = true; f.walk = q * TAU; }
            if (name === 'attack') f.swing = 0.25 * (1 - q);
            if (name === 'hurt') f.flash = 0.1;
            if (name === 'down') { f.dead = true; f.gone = 0.5 * (1 - q); }
            f.aim = face; drawMonProc(c, f);
            EB.G.t = gt; if (!save) EB.G = null;
          }
          fr.push([d * CELL, row * CELL, CELL, CELL, CELL / 2, CELL - 14]);
        }
        frames.push(fr); row++;
      }
      atlas.actions[name] = { fps: name === 'idle' ? 4 : 10, frames };
    }
    EB.NOW = saveNow; if (savePack) ART.packs[id] = savePack;
    return { canvas: cv2, atlas };
  };

  /* ---------- 原創精繪放射背景卡片圖示（36 款裝備＋16 款寵物，72×90 快取） ---------- */
  EB.renderCardArt = function renderCardArt(cOrOpt) {
    if (!cOrOpt) return '';
    const isPet = cOrOpt.k === 'pet' || !!cOrOpt.petId;
    const pid = cOrOpt.petId || cOrOpt.id;
    const key = isPet ? ('pet:' + pid) : ('card:' + (cOrOpt.el || 'fire') + ':' + cOrOpt.k);
    if (ART.imgUrls[key]) return ART.imgUrls[key];
    if (cardArtCache[key]) return cardArtCache[key];

    const renderFrame = useBuiltin => {
      const W = 72, H = 90, cv2 = document.createElement('canvas'); cv2.width = W; cv2.height = H;
      const g = cv2.getContext('2d');
      const pDef = isPet ? PETM[pid] : null;
      const elId = pDef ? pDef.el : (cOrOpt.el || 'fire');
      const el = EL[elId] || EL.fire;

      const bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, el.c); bg.addColorStop(0.5, el.dk); bg.addColorStop(1, el.c);
      rrect(g, 2, 2, W - 4, H - 4, 8); g.fillStyle = bg; g.fill();
      g.save(); rrect(g, 2, 2, W - 4, H - 4, 8); g.clip();
      const rad = g.createRadialGradient(36, 44, 2, 36, 44, 42);
      rad.addColorStop(0, el.c2); rad.addColorStop(0.55, rgba(el.c, 0.5)); rad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rad; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,.16)';
      for (let i = 0; i < 10; i++) {
        const a0 = i * TAU / 10, a1 = a0 + 0.16;
        g.beginPath(); g.moveTo(36, 45); g.lineTo(36 + Math.cos(a0) * 60, 45 + Math.sin(a0) * 60); g.lineTo(36 + Math.cos(a1) * 60, 45 + Math.sin(a1) * 60); g.closePath(); g.fill();
      }
      if (elId === 'water') {
        g.strokeStyle = 'rgba(255,255,255,.32)'; g.lineWidth = 2;
        for (let y = 14; y < H; y += 16) { g.beginPath(); g.moveTo(4, y); g.quadraticCurveTo(36, y + 6, W - 4, y); g.stroke(); }
      } else if (elId === 'wind') {
        g.strokeStyle = 'rgba(220,255,235,.32)'; g.lineWidth = 2;
        g.beginPath(); g.arc(36, 45, 28, 0.3, 4.4); g.stroke();
      }
      g.restore();

      g.strokeStyle = 'rgba(255,255,255,.72)'; g.lineWidth = 2; rrect(g, 3, 3, W - 6, H - 6, 7); g.stroke();
      g.strokeStyle = '#140c24'; g.lineWidth = 1.6; rrect(g, 1.5, 1.5, W - 3, H - 3, 8); g.stroke();
      g.fillStyle = '#fff';
      circ(g, 10, 10, 1.8); circ(g, W - 10, 10, 1.8); circ(g, 10, H - 10, 1.8); circ(g, W - 10, H - 10, 1.8);

      const bImg = useBuiltin ? (isPet ? BUILTIN.pets[pid] : BUILTIN.cards[cOrOpt.k]) : null;
      if (bImg && bImg.naturalWidth > 0) {
        const sc = Math.min(54 / bImg.naturalWidth, 56 / bImg.naturalHeight);
        const dw = bImg.naturalWidth * sc, dh = bImg.naturalHeight * sc;
        g.drawImage(bImg, (W - dw) / 2, (H - dh) / 2 + 2, dw, dh);
        return safeDataURL(cv2, 'image/png');
      }

      g.save(); g.translate(36, 46);
      g.strokeStyle = '#140a22'; g.lineWidth = 2.4; g.lineJoin = 'round';
      if (pDef) {
        g.scale(2.15, 2.15);
        drawPetShape(g, pDef, 0);
      } else {
        g.scale(1.18, 1.18);
        switch (cOrOpt.k) {
          case 'axe':
            g.rotate(-0.65); g.fillStyle = '#844e24'; rrect(g, -3, -20, 6, 40, 2); g.fill(); g.stroke();
            g.fillStyle = mix('#e4eeff', el.c, 0.25);
            g.beginPath(); g.moveTo(-2, -16); g.quadraticCurveTo(-20, -18, -18, 0); g.quadraticCurveTo(-18, -2, -2, -5); g.closePath(); g.fill(); g.stroke();
            g.beginPath(); g.moveTo(2, -16); g.quadraticCurveTo(20, -18, 18, 0); g.quadraticCurveTo(18, -2, 2, -5); g.closePath(); g.fill(); g.stroke();
            g.fillStyle = el.c2; circ(g, 0, -10, 3.4); break;
          case 'sword':
            g.rotate(-0.7); g.fillStyle = '#683c20'; rrect(g, -2.5, 8, 5, 13, 2); g.fill(); g.stroke();
            g.fillStyle = '#ffd845'; rrect(g, -11, 5, 22, 4.5, 2); g.fill(); g.stroke();
            g.fillStyle = '#f4f8ff'; g.beginPath(); g.moveTo(-4, 5); g.lineTo(-4, -18); g.lineTo(0, -24); g.lineTo(4, -18); g.lineTo(4, 5); g.closePath(); g.fill(); g.stroke();
            g.fillStyle = el.c; g.fillRect(-1.2, -15, 2.4, 17); break;
          case 'wand':
            g.rotate(-0.6); g.fillStyle = '#825632'; rrect(g, -2.2, -6, 4.4, 28, 2); g.fill(); g.stroke();
            g.fillStyle = el.c2; drawStar(g, 0, -11, 10.5, '#ffe852');
            g.strokeStyle = '#140a22'; g.lineWidth = 1.4; drawStar(g, 0, -11, 5, el.c); break;
          case 'bow':
            g.strokeStyle = '#ffe24a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-5, -18); g.lineTo(-5, 18); g.stroke();
            g.strokeStyle = el.c; g.lineWidth = 5; g.beginPath(); g.arc(-8, 0, 20, -1.1, 1.1); g.stroke();
            g.strokeStyle = '#fff'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(-10, 0); g.lineTo(18, 0); g.stroke();
            g.fillStyle = el.c2; g.beginPath(); g.moveTo(20, 0); g.lineTo(13, -5); g.lineTo(13, 5); g.closePath(); g.fill(); break;
          case 'shield':
            g.fillStyle = el.dk; g.beginPath(); g.moveTo(-15, -16); g.lineTo(15, -16); g.lineTo(15, 2); g.quadraticCurveTo(13, 15, 0, 21); g.quadraticCurveTo(-13, 15, -15, 2); g.closePath(); g.fill(); g.stroke();
            g.fillStyle = el.c; g.beginPath(); g.moveTo(-10, -11); g.lineTo(0, -11); g.lineTo(0, 15); g.quadraticCurveTo(-9, 10, -10, 1); g.closePath(); g.fill();
            g.fillStyle = '#ffe04a'; circ(g, 0, -1, 5); g.stroke(); break;
          case 'pendant':
            g.strokeStyle = '#ffe04a'; g.lineWidth = 2.4; g.beginPath(); g.ellipse(0, -8, 12, 11, 0, Math.PI * 0.9, Math.PI * 2.1); g.stroke();
            g.strokeStyle = '#140a22'; g.lineWidth = 2; g.fillStyle = '#ffe04a'; circ(g, 0, 6, 12); g.stroke();
            g.fillStyle = el.c; g.beginPath(); g.moveTo(0, -2); g.lineTo(7, 6); g.lineTo(0, 14); g.lineTo(-7, 6); g.closePath(); g.fill();
            g.fillStyle = '#fff'; circ(g, -2, 3, 2); break;
          case 'armor':
            g.fillStyle = el.c; g.beginPath(); g.moveTo(-15, -14); g.lineTo(-7, -17); g.lineTo(0, -12); g.lineTo(7, -17); g.lineTo(15, -14); g.lineTo(18, -3); g.lineTo(12, 1); g.lineTo(11, 17); g.lineTo(-11, 17); g.lineTo(-12, 1); g.lineTo(-18, -3); g.closePath(); g.fill(); g.stroke();
            g.fillStyle = '#ffe04a'; rrect(g, -11, 6, 22, 4, 1.5); g.fill(); g.fillStyle = el.c2; circ(g, 0, -3, 4.5); break;
          case 'boots':
            g.fillStyle = el.c; g.beginPath(); g.moveTo(-10, -17); g.lineTo(3, -17); g.lineTo(3, 5); g.lineTo(16, 8); g.lineTo(16, 16); g.lineTo(-11, 16); g.closePath(); g.fill(); g.stroke();
            g.fillStyle = '#ffe04a'; g.fillRect(-10, -15, 13, 4); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(-10, -6); g.lineTo(-20, -13); g.lineTo(-15, -3); g.closePath(); g.fill(); break;
          default:
            g.fillStyle = el.c; circ(g, 0, 0, 14); g.stroke(); g.fillStyle = '#ffffff'; drawStar(g, 0, 0, 9.5, '#fff');
            g.fillStyle = el.c2; for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4; circ(g, Math.cos(a) * 18, Math.sin(a) * 18, 3); } break;
        }
      }
      g.restore();
      return safeDataURL(cv2, 'image/png');
    };
    return (cardArtCache[key] = renderFrame(true) || renderFrame(false));
  };

  /* ---------- 33 階級寶石徽章（40×40 快取） ---------- */
  const RANK_COLORS = {
    stone:   ['#8a92a6', '#4c5266', '#cfd6e6'],
    emerald: ['#28d97c', '#106e40', '#a8ffd0'],
    topaz:   ['#f5b52e', '#8c5a0c', '#fff0a8'],
    opal:    ['#68dcff', '#287ea6', '#ffffff'],
    gold:    ['#ffd34d', '#9e6208', '#fff8c8'],
    star:    ['#4aa8ff', '#164596', '#d6ecff'],
    moon:    ['#b37aff', '#4c2094', '#f2e0ff'],
    sun:     ['#ff6d38', '#8a1e0c', '#ffe49e'],
    soul:    ['#ff64c8', '#78146a', '#ffe8f8'],
  };
  EB.renderRankIcon = function renderRankIcon(idx = 0) {
    const i = clamp(idx | 0, 0, RANKS.length - 1);
    const k = 'rank:' + i;
    if (ART.imgUrls[k]) return ART.imgUrls[k];
    if (rankIconCache[k]) return rankIconCache[k];

    const r = RANKS[i], pal = RANK_COLORS[r.tier] || RANK_COLORS.stone;
    const cv2 = document.createElement('canvas'); cv2.width = 40; cv2.height = 40;
    const g = cv2.getContext('2d');
    g.save(); g.translate(20, 21);

    // 徽章外盾
    const gr = g.createLinearGradient(0, -15, 0, 15);
    gr.addColorStop(0, pal[2]); gr.addColorStop(0.5, pal[0]); gr.addColorStop(1, pal[1]);
    g.fillStyle = gr;
    g.strokeStyle = r.king ? '#ffe880' : '#140e24';
    g.lineWidth = r.king ? 2.2 : 1.8;
    g.beginPath();
    g.moveTo(0, -15); g.lineTo(13, -8); g.lineTo(11, 7); g.lineTo(0, 15); g.lineTo(-11, 7); g.lineTo(-13, -8);
    g.closePath(); g.fill(); g.stroke();

    // 內核切面寶石
    g.fillStyle = pal[1];
    g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 0); g.lineTo(0, 9); g.lineTo(-7, 0); g.closePath(); g.fill();
    g.fillStyle = pal[2];
    g.beginPath(); g.moveTo(0, -9); g.lineTo(4, -2); g.lineTo(-4, -2); g.closePath(); g.fill();

    // 王冠（每個階級組第 4 級王位）或星星數量
    if (r.king) {
      g.fillStyle = '#ffd34d'; g.strokeStyle = '#6a3800'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-9, -11); g.lineTo(-11, -19); g.lineTo(-4, -14); g.lineTo(0, -20); g.lineTo(4, -14); g.lineTo(11, -19); g.lineTo(9, -11); g.closePath(); g.fill(); g.stroke();
    } else if (r.sub > 0) {
      g.fillStyle = '#fff7c2';
      for (let s = 0; s < r.sub; s++) {
        const sx = (s - (r.sub - 1) / 2) * 5.2;
        circ(g, sx, 13.5, 1.8);
      }
    }
    g.restore();
    return (rankIconCache[k] = cv2.toDataURL('image/png'));
  };

  EB.renderCardBackArt = function renderCardBackArt() {
    if (BUILTIN.cardBack && BUILTIN.cardBack.naturalWidth > 0) return BUILTIN.url('cards/card_back.webp');
    if (cardBackCache) return cardBackCache;
    const W = 72, H = 90, cv2 = document.createElement('canvas'); cv2.width = W; cv2.height = H;
    const g = cv2.getContext('2d');
    const bg = g.createRadialGradient(W * 0.5, H * 0.45, 4, W * 0.5, H * 0.5, W * 0.72);
    bg.addColorStop(0, '#1e305a'); bg.addColorStop(0.55, '#0c152c'); bg.addColorStop(1, '#040814');
    g.fillStyle = bg; rrect(g, 0, 0, W, H, 7); g.fill();
    g.strokeStyle = '#a88438'; g.lineWidth = 2; rrect(g, 3, 3, W - 6, H - 6, 5); g.stroke();
    g.strokeStyle = '#624d1e'; g.lineWidth = 1; rrect(g, 6.5, 6.5, W - 13, H - 13, 3); g.stroke();
    g.save(); g.translate(W / 2, H * 0.44);
    g.strokeStyle = 'rgba(210,175,92,.48)'; g.lineWidth = 1.2;
    circ_stroke(g, 0, 0, 18); circ_stroke(g, 0, 0, 13);
    for (const rot of [0, Math.PI / 3]) {
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = rot + i * TAU / 3 - Math.PI / 2;
        const px = Math.cos(a) * 14, py = Math.sin(a) * 14;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.stroke();
    }
    g.restore();
    g.fillStyle = 'rgba(210,175,92,.35)';
    for (let i = 0; i < 4; i++) g.fillRect(14, 65 + i * 4.5, W - 28, 1.5);
    return (cardBackCache = safeDataURL(cv2, 'image/png'));
  };
  function circ_stroke(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); }

  /* ---------- 製作房間五大分類插畫卡（優先使用 art/ui/cat_*.webp） ---------- */
  EB.renderCategoryArt = function renderCategoryArt(catKey) {
    if (BUILTIN.cats[catKey] && BUILTIN.cats[catKey].naturalWidth > 0) return BUILTIN.url(`ui/cat_${catKey}.webp`);
    if (catArtCache[catKey]) return catArtCache[catKey];
    const W = 240, H = 130, cv2 = document.createElement('canvas'); cv2.width = W; cv2.height = H;
    const g = cv2.getContext('2d');
    const PALS = {
      bigmatch: ['#7c20c8', '#3e0c6e', '#d678ff', '#ff64e2'],
      quest:    ['#2a8420', '#123e10', '#86f04a', '#ffd24a'],
      enjoy:    ['#e8b814', '#8c5604', '#fff068', '#ffffff'],
      battle:   ['#d83214', '#5c0e06', '#ff9836', '#ffe458'],
      train:    ['#1e8ef0', '#0b4494', '#7ce8ff', '#b2ff58'],
    };
    const p = PALS[catKey] || PALS.battle;
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, p[0]); gr.addColorStop(1, p[1]);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 漫畫速度線／放射光芒
    g.save(); g.translate(W * 0.56, H * 0.54);
    g.fillStyle = 'rgba(255,255,255,.14)';
    for (let i = 0; i < 14; i++) {
      const a = i * TAU / 14;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 180, Math.sin(a) * 180); g.lineTo(Math.cos(a + 0.14) * 180, Math.sin(a + 0.14) * 180); g.closePath(); g.fill();
    }
    g.restore();

    g.strokeStyle = '#180c20'; g.lineWidth = 3;
    if (catKey === 'bigmatch') {
      const orbs = [[154, 46, '#ff5a36'], [196, 46, '#2f8cff'], [152, 92, '#22c47e'], [198, 92, '#e2a246']];
      for (const [ox, oy, oc] of orbs) {
        glow(g, ox, oy, 46, oc, 0.75);
        g.fillStyle = oc; circ(g, ox, oy, 15); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.55)'; circ(g, ox - 5, oy - 5, 4);
      }
      drawStar(g, 175, 68, 16, '#fff49c');
    } else if (catKey === 'quest') {
      g.fillStyle = '#4a3628'; g.beginPath(); g.ellipse(176, 114, 54, 24, 0, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = '#3b2452';
      g.beginPath(); g.moveTo(150, 96); g.lineTo(140, 44); g.lineTo(164, 62); g.lineTo(188, 62); g.lineTo(212, 44); g.lineTo(202, 96); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#ff4a4a'; circ(g, 166, 78, 4.5); circ(g, 186, 78, 4.5);
      drawStar(g, 136, 98, 13, '#ffe44a');
    } else if (catKey === 'enjoy') {
      g.fillStyle = '#38aa2c'; g.fillRect(0, 92, W, 38); g.strokeStyle = '#1c5c16'; g.lineWidth = 2; g.strokeRect(0, 92, W, 38);
      g.strokeStyle = '#180c20'; g.lineWidth = 3;
      g.fillStyle = '#ffffff'; circ(g, 178, 68, 26); g.stroke();
      g.fillStyle = '#202636';
      g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; const px = 178 + Math.cos(a) * 11, py = 68 + Math.sin(a) * 11; if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); } g.closePath(); g.fill();
      g.fillStyle = '#ffdf4a'; drawStar(g, 136, 52, 10, '#fff');
    } else if (catKey === 'battle') {
      g.save(); g.translate(178, 66);
      for (const rot of [-0.55, 0.55]) {
        g.save(); g.rotate(rot);
        g.fillStyle = '#ffffff'; rrect(g, -6, -42, 12, 54, 4); g.fill(); g.stroke();
        g.fillStyle = '#ffd026'; rrect(g, -13, 8, 26, 6, 2); g.fill(); g.stroke();
        g.fillStyle = '#703a18'; rrect(g, -4, 14, 8, 16, 2); g.fill(); g.stroke();
        g.restore();
      }
      drawStar(g, 0, -6, 15, '#ffe868');
      g.restore();
    } else {
      g.fillStyle = '#52c23c'; g.beginPath(); g.moveTo(90, 105); g.lineTo(175, 74); g.lineTo(234, 102); g.lineTo(175, 126); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#58d8ff'; g.beginPath(); g.moveTo(175, 36); g.lineTo(192, 66); g.lineTo(175, 92); g.lineTo(158, 66); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#ffffff'; circ(g, 170, 56, 4);
    }
    return (catArtCache[catKey] = cv2.toDataURL('image/png'));
  };

  /* ---------- 房間等距浮空島 3D 立體舞台（1.5x HiDPI＋實景瓷磚＋不重疊站位） ---------- */
  EB._roomPadHits = [];
  EB.renderRoomDiorama = function renderRoomDiorama(cv2, mapDef, room, t = EB.NOW) {
    if (!cv2 || !mapDef) return;
    if (cv2.width !== 1350 || cv2.height !== 840) { cv2.width = 1350; cv2.height = 840; }
    const g = cv2.getContext('2d'), W = 900, H = 560;
    const T = MAP_PALETTES[mapDef.theme] || MAP_PALETTES.arena;
    g.setTransform(1.5, 0, 0, 1.5, 0, 0);
    g.clearRect(0, 0, W, H);

    const cx = W * 0.5, cy = H * 0.45, rx = W * 0.35, ry = H * 0.25, cliff = H * 0.16;
    const topP = [cx, cy - ry], rightP = [cx + rx, cy], botP = [cx, cy + ry], leftP = [cx - rx, cy];
    const iso = (nx, ny) => [cx + (nx - ny) * rx * 0.88, cy + (nx + ny) * ry * 0.88];

    g.fillStyle = 'rgba(2,10,36,.36)'; ell(g, cx, cy + ry + cliff + 14, rx * 0.82, ry * 0.28);

    const cliffL = mapDef.theme === 'ice_cave' || mapDef.theme === 'rink' ? '#4f8dc4' : mapDef.theme === 'pirate_ship' ? '#784820' : mapDef.theme === 'lava_canyon' ? '#5e2818' : '#704824';
    const cliffR = mapDef.theme === 'ice_cave' || mapDef.theme === 'rink' ? '#2c5a8a' : mapDef.theme === 'pirate_ship' ? '#4a2810' : mapDef.theme === 'lava_canyon' ? '#38140c' : '#422610';
    g.fillStyle = cliffL;
    g.beginPath(); g.moveTo(...leftP); g.lineTo(...botP); g.lineTo(botP[0], botP[1] + cliff);
    g.lineTo(cx - rx * 0.52, cy + ry * 0.5 + cliff * 0.82); g.lineTo(leftP[0] + 18, leftP[1] + cliff * 0.58); g.closePath(); g.fill();
    g.fillStyle = cliffR;
    g.beginPath(); g.moveTo(...botP); g.lineTo(...rightP); g.lineTo(rightP[0] - 18, rightP[1] + cliff * 0.58);
    g.lineTo(cx + rx * 0.52, cy + ry * 0.5 + cliff * 0.82); g.lineTo(botP[0], botP[1] + cliff); g.closePath(); g.fill();

    g.strokeStyle = '#180e0c'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(...leftP); g.lineTo(leftP[0] + 18, leftP[1] + cliff * 0.58);
    g.lineTo(cx - rx * 0.52, cy + ry * 0.5 + cliff * 0.82); g.lineTo(botP[0], botP[1] + cliff);
    g.lineTo(cx + rx * 0.52, cy + ry * 0.5 + cliff * 0.82); g.lineTo(rightP[0] - 18, rightP[1] + cliff * 0.58); g.lineTo(...rightP); g.stroke();
    g.beginPath(); g.moveTo(botP[0], botP[1]); g.lineTo(botP[0], botP[1] + cliff); g.stroke();

    // 菱形島嶼頂面（將地形貼圖以等距透視投影鋪滿）
    g.save();
    g.beginPath(); g.moveTo(...topP); g.lineTo(...rightP); g.lineTo(...botP); g.lineTo(...leftP); g.closePath();
    g.fillStyle = T.base; g.fill();
    g.clip();

    const tImg = BUILTIN.tiles[tileKeyOf(mapDef.theme)];
    if (tImg && tImg.naturalWidth > 0 && mapDef.theme !== 'pitch' && mapDef.theme !== 'rink' && mapDef.theme !== 'track') {
      g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.rotate(Math.PI / 4); g.scale(0.32, 0.32);
      const pat = g.createPattern(tImg, 'repeat');
      if (pat) { g.fillStyle = pat; g.fillRect(-1600, -1600, 3200, 3200); }
      g.restore();
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
    }

    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.4;
    for (let u = -0.5; u <= 0.5; u += 0.167) {
      const a = iso(-0.5, u), b = iso(0.5, u), c1 = iso(u, -0.5), d1 = iso(u, 0.5);
      g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
      g.beginPath(); g.moveTo(...c1); g.lineTo(...d1); g.stroke();
    }
    const drawCourt = (nx0, ny0, nx1, ny1, col) => {
      const p0 = iso(nx0, ny0), p1 = iso(nx1, ny0), p2 = iso(nx1, ny1), p3 = iso(nx0, ny1);
      g.fillStyle = rgba(col, 0.28); g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.lineTo(...p2); g.lineTo(...p3); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.5; g.stroke();
    };
    drawCourt(-0.28, -0.14, -0.04, 0.34, '#3ba2ff');
    drawCourt(0.04, -0.34, 0.28, 0.14, '#ff5a36');

    g.fillStyle = rgba(T.plat || '#d8ceb2', 0.42); ell(g, cx, cy, rx * 0.28, ry * 0.28);

    const pulse = Math.sin(t * 3) * 0.15 + 0.85;
    const corners = [
      [iso(-0.44, -0.44), EL.fire.c, EL.fire.c2],
      [iso(0.44, -0.44), EL.water.c, EL.water.c2],
      [iso(0.44, 0.44), EL.wind.c, EL.wind.c2],
      [iso(-0.44, 0.44), EL.earth.c, EL.earth.c2],
    ];
    for (const [pt, c1, c2] of corners) {
      glow(g, pt[0], pt[1] - 8, 28 * pulse, c1, 0.55);
      g.fillStyle = c1; g.strokeStyle = '#180c20'; g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(pt[0], pt[1] - 18); g.lineTo(pt[0] + 6, pt[1] - 6);
      g.lineTo(pt[0], pt[1] + 1); g.lineTo(pt[0] - 6, pt[1] - 6);
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = c2;
      g.beginPath();
      g.moveTo(pt[0], pt[1] - 16); g.lineTo(pt[0] - 2.5, pt[1] - 7); g.lineTo(pt[0], pt[1] - 4);
      g.closePath(); g.fill();
    }
    g.restore();

    g.strokeStyle = T.wtop || '#7ee64a'; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(...topP); g.lineTo(...rightP); g.lineTo(...botP); g.lineTo(...leftP); g.closePath(); g.stroke();
    g.strokeStyle = '#180e0c'; g.lineWidth = 2; g.stroke();

    // 站位計算（拉開玩家同電腦橫向距離，避免姓名牌重疊）
    const mdef = (EB.MODES && EB.MODES[room.mode]) || { maxSlots: 6, teamMode: false };
    const maxSlots = clamp(mdef.maxSlots || 6, 2, 8);
    const blueSlots = [iso(-0.36, 0.32), iso(-0.38, -0.02), iso(-0.06, 0.38), iso(-0.14, 0.04)];
    const redSlots = [iso(0.36, -0.32), iso(0.38, 0.02), iso(0.06, -0.38), iso(0.14, -0.04)];
    const ffaSlots = [
      iso(-0.36, 0.34), iso(0.36, -0.34), iso(-0.28, -0.28), iso(0.28, 0.28),
      iso(-0.04, 0.38), iso(0.04, -0.38), iso(-0.38, -0.02), iso(0.38, 0.02),
    ];

    const S = EB.S || { ch: 'blaze', palettes: {} };
    const pch = CHM[S.ch] || CH[0];
    const bots = Array.isArray(room.bots) ? room.bots : [];
    const members = [{ kind: 'player', ch: pch, pal: (S.palettes && S.palettes[pch.id]) || 0, team: mdef.teamMode ? (room.playerTeam || 0) : 0, idx: 0 }];
    bots.forEach((b, i) => {
      const bc = CHM[b.ch] || CH[0];
      members.push({ kind: 'bot', bot: b, ch: bc, pal: 0, team: mdef.teamMode ? (b.team ? 1 : 0) : 1, idx: i });
    });

    const hits = [];
    const padCoords = [];
    if (mdef.teamMode) {
      let bi = room.playerTeam ? 0 : 1, ri = room.playerTeam ? 1 : 0;
      padCoords.push((room.playerTeam ? redSlots : blueSlots)[0]);
      for (let i = 0; i < bots.length; i++) {
        const tm = bots[i].team ? 1 : 0;
        const arr = tm ? redSlots : blueSlots;
        const k = tm ? ri++ : bi++;
        padCoords.push(arr[k % arr.length]);
      }
      for (let i = members.length; i < maxSlots; i++) {
        const tm = (i % 2);
        const arr = tm ? redSlots : blueSlots;
        const k = tm ? ri++ : bi++;
        padCoords.push(arr[k % arr.length]);
      }
    } else {
      for (let i = 0; i < maxSlots; i++) padCoords.push(ffaSlots[i % ffaSlots.length]);
    }

    for (let i = members.length; i < maxSlots; i++) {
      const [px, py] = padCoords[i];
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.setLineDash([4, 4]);
      g.beginPath(); g.ellipse(px, py + 4, 24, 11, 0, 0, TAU); g.stroke(); g.setLineDash([]);
      outlineText(g, '＋ 空位', px, py + 2, 11, '#d6f2ff');
      hits.push({ x: px, y: py, r: 30, kind: 'empty', idx: i - 1 });
    }

    const drawOrder = members.map((m, idx) => ({ m, pos: padCoords[idx] })).sort((a, b) => a.pos[1] - b.pos[1]);
    for (const { m, pos } of drawOrder) {
      const [px, py] = pos;
      const tc = mdef.teamMode ? (m.team ? '#ff5a76' : '#3ea4ff') : (m.kind === 'player' ? '#ffe44a' : '#82d8ff');
      g.fillStyle = rgba(tc, 0.34); ell(g, px, py + 4, 25, 11);
      g.strokeStyle = tc; g.lineWidth = 1.6; g.beginPath(); g.ellipse(px, py + 4, 25, 11, 0, 0, TAU); g.stroke();

      const phase = m.kind === 'player' ? 0 : (m.idx + 1) * 1.7;
      const f = EB.fakeFighter(m.ch, m.pal, m.kind === 'player' && S.cosmetics ? S.cosmetics.equip : null);
      f.id = 10 + m.idx;
      f.face = (m.kind === 'player' ? Math.PI * 0.18 : Math.PI * 0.72) + Math.sin(t * 1.1 + phase) * 0.16;
      f.aim = f.face;
      g.save();
      g.translate(px, py + 2 + Math.sin(t * 2.8 + phase) * 1.6);
      g.scale(1.18, 1.18);
      EB.drawChar(g, f, 1);
      g.restore();

      if (m.kind === 'player') {
        const ky = py - 56 + Math.sin(t * 4) * 3;
        g.fillStyle = '#ffe44a'; g.strokeStyle = '#180c20'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(px - 8, ky); g.lineTo(px + 8, ky); g.lineTo(px + 8, ky + 7); g.lineTo(px, ky + 14); g.lineTo(px - 8, ky + 7); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#101830'; g.fillRect(px - 22, py + 11, 44, 9);
        g.fillStyle = '#74e812'; g.fillRect(px - 21, py + 12, 42, 2.5);
        g.fillStyle = '#38a6ff'; g.fillRect(px - 21, py + 15, 42, 2);
        g.fillStyle = '#ff68c2'; g.fillRect(px - 21, py + 17.5, 42, 2);
        outlineText(g, `你 (${chName(m.ch)})`, px, py + 31, 12.5, '#ffe84d');
        hits.push({ x: px, y: py - 14, r: 34, kind: 'player', idx: 0 });
      } else {
        outlineText(g, chName(m.ch), px, py + 22, 11.5, '#ffffff');
        hits.push({ x: px, y: py - 14, r: 32, kind: 'bot', idx: m.idx });
      }
    }
    EB._roomPadHits = hits;
  };
})();