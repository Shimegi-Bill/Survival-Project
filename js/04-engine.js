/* ============================================================
   元素亂鬥 — 即時對戰物理引擎、16 模式規則、AI、寵物協助與重播錄影
   ============================================================ */
(function () {
  'use strict';
  const EB = window.EB = window.EB || {};
  const {
    TAU, clamp, lerp, rand, randi, pick, hyp, angDiff, shuffle,
    EL, EL_IDS, elemMul, CH, CHM, MON, MODES, MAPS, MAPM, DIFF,
    SKEL_BUFFS, SCROLLM, CH_MAP, melOf, shotRange, chName, petName, sfx, banner,
  } = EB;

  let G = null;
  Object.defineProperty(EB, 'G', { get: () => G, set: v => { G = v; }, configurable: true });

  /* ---------- 地圖構建與幾何碰撞（支援圓形同矩形障礙） ---------- */
  EB.buildMap = function buildMap(mode, mapId) {
    const mdef = MODES[mode] || MODES.ffa;
    const id = mapId && MAPM[mapId] ? mapId : mdef.defMap;
    const src = MAPM[id] || MAPS[0];
    const obs = (src.obs || []).map(o => Object.assign({}, o));
    // 為石頭預先產生不規則多邊形輪廓
    for (const o of obs) {
      if (o.r && !o.pts) {
        o.pts = [];
        for (let i = 0; i < 9; i++) o.pts.push(rand(0.84, 1.08));
      }
    }
    return {
      id: src.id, name: src.name, theme: src.theme, weather: src.weather || 'none',
      w: src.w, h: src.h, gh: src.gh || 0, gd: src.gd || 0, ricochet: src.ricochet || 0,
      obs, zones: (src.zones || []).map(z => Object.assign({}, z)),
      waypoints: src.waypoints ? src.waypoints.map(p => ({ x: p.x, y: p.y })) : null,
    };
  };

  function inZone(x, y, z) {
    if (z.r != null) return hyp(x - z.x, y - z.y) <= z.r;
    return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
  }

  function resolveRectCircle(f, o, pad = 0) {
    const hw = o.w / 2, hh = o.h / 2;
    const x0 = o.x - hw, x1 = o.x + hw, y0 = o.y - hh, y1 = o.y + hh;
    const r = f.r + pad;
    const qx = clamp(f.x, x0, x1), qy = clamp(f.y, y0, y1);
    const dx = f.x - qx, dy = f.y - qy, d = hyp(dx, dy);
    if (d >= r) return false;
    if (d > 0.001) {
      f.x = qx + dx / d * r;
      f.y = qy + dy / d * r;
      return true;
    }
    // 圓心跌咗入矩形內部：推向最近嘅邊
    const dl = f.x - x0, dr = x1 - f.x, dt = f.y - y0, db = y1 - f.y;
    const mn = Math.min(dl, dr, dt, db);
    if (mn === dl) f.x = x0 - r;
    else if (mn === dr) f.x = x1 + r;
    else if (mn === dt) f.y = y0 - r;
    else f.y = y1 + r;
    return true;
  }

  const resolveStatic = EB.resolveStatic = function resolveStatic(f) {
    const M = G.map; let hit = false;
    const m = f.r;
    if (f.x < m) { f.x = m; hit = true; } else if (f.x > M.w - m) { f.x = M.w - m; hit = true; }
    if (f.y < m) { f.y = m; hit = true; } else if (f.y > M.h - m) { f.y = M.h - m; hit = true; }
    if (f.def.fly) return hit;
    for (const o of M.obs) {
      if (o.low && f.def.hover) continue;
      if (o.w != null) {
        if (resolveRectCircle(f, o, 0)) hit = true;
      } else {
        const dx = f.x - o.x, dy = f.y - o.y, d = hyp(dx, dy), min = o.r + f.r;
        if (d < min) {
          if (d < 0.01) { f.x += min; hit = true; continue; }
          f.x = o.x + dx / d * min; f.y = o.y + dy / d * min; hit = true;
        }
      }
    }
    return hit;
  };

  const pointBlocked = EB.pointBlocked = function pointBlocked(x, y, r = 0) {
    const M = G.map;
    if (x < r || y < r || x > M.w - r || y > M.h - r) return true;
    for (const o of M.obs) {
      if (o.low) continue;
      if (o.w != null) {
        const qx = clamp(x, o.x - o.w / 2, o.x + o.w / 2);
        const qy = clamp(y, o.y - o.h / 2, o.y + o.h / 2);
        if (hyp(x - qx, y - qy) < r) return true;
      } else {
        if (hyp(x - o.x, y - o.y) < o.r + r) return true;
      }
    }
    return false;
  };

  const losClear = EB.losClear = function losClear(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    for (const o of G.map.obs) {
      if (o.low) continue;
      if (o.w != null) {
        const steps = Math.max(4, Math.ceil(Math.sqrt(L2) / 30));
        for (let i = 1; i < steps; i++) {
          const px = ax + dx * (i / steps), py = ay + dy * (i / steps);
          if (Math.abs(px - o.x) <= o.w / 2 + 4 && Math.abs(py - o.y) <= o.h / 2 + 4) return false;
        }
      } else {
        const t = clamp(((o.x - ax) * dx + (o.y - ay) * dy) / L2, 0, 1);
        if (hyp(ax + dx * t - o.x, ay + dy * t - o.y) < o.r + 4) return false;
      }
    }
    return true;
  };

  function moveWithWalls(f, dx, dy) {
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    const steps = Math.max(1, Math.ceil(d / 7));
    let hit = false;
    for (let i = 0; i < steps; i++) {
      f.x += dx / steps; f.y += dy / steps;
      if (resolveStatic(f)) hit = true;
    }
    return hit;
  }

  /* ---------- 開局設定 ---------- */
  function safeSpot(x, y, r = 24) {
    const p = { x: clamp(x, 60, G.map.w - 60), y: clamp(y, 60, G.map.h - 60), r, def: {} };
    resolveStatic(p);
    return { x: p.x, y: p.y };
  }

  function ffaSpawns(n = 6) {
    const M = G.map, cx = M.w / 2, cy = M.h / 2, out = [];
    const rx = M.w * 0.34, ry = M.h * 0.34;
    const off = Math.random() * TAU;
    for (let i = 0; i < n; i++) {
      const a = off + i * TAU / n;
      out.push(safeSpot(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry));
    }
    return shuffle(out);
  }

  function teamSpawn(team, i, n) {
    const M = G.map, x = team === 0 ? 170 : M.w - 170;
    const ys = n === 4 ? [0.2, 0.4, 0.6, 0.8] : n === 1 ? [0.5] : [0.28, 0.5, 0.72];
    return safeSpot(x + (i % 2 ? (team ? -55 : 55) : 0), M.h * ys[i % ys.length]);
  }

  function addFighter(def, team, x, y, o = {}) {
    const mods = o.player ? (G.pmods || EB.MODS0()) : (o.mods || EB.MODS0());
    const isMon = !!def.mon;
    const kingMul = o.isKing ? 1.8 : 1;
    const hpMax = Math.round((def.hp || 100) * mods.hp * (o.player || isMon ? 1 : G.diff.hp) * (o.hpMul || 1) * kingMul);
    const pal = o.pal != null ? o.pal : (o.player ? (EB.S.palettes[def.id] || 0) : randi(0, (def.palettes ? def.palettes.length : 1) - 1));
    const cos = o.cos || (o.player && EB.S && EB.S.cosmetics ? Object.assign({}, EB.S.cosmetics.equip) : null);
    const f = {
      id: G.uid++, def, team, x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: def.r || 18,
      face: o.face || 0, aim: o.face || 0, pal, cos, chat: null, elite: !!o.elite,
      hp: hpMax, maxHp: hpMax, sp: o.sp || 0, st: {},
      mp: 100, bp: 100, bpWait: 0, running: false, wantRun: false,
      turnTo: null, turnHold: 0, shotT: 0, shotMax: 0.33, shotPend: 0,
      magT: 0, magMax: 0.45, magPend: 0, cdG: 0, guardT: 0, guardMax: 0.25, guardRecBase: 0.06, grecT: 0, footT: 0,
      backstepT: 0, bsx: 0, bsy: 0, lastGuardTap: -99,
      hitsLeft: 0, hitGap: 0, arcSign: 1, noMpT: 0, cdM: 0, cdS: 0, cdD: 0,
      burstLeft: 0, burstT: 0, burstAim: 0,
      dashT: 0, dax: 0, day: 0, atkT: 0, boostT: 0, onIce: false,
      inv: 0, stun: 0, slow: 0, frz: 0, chill: 0, flash: 0, swing: 0, swMax: 0.24,
      mstep: 1, pendHit: 0, combo: 0, comboT: 0, z: 0, vz: 0, downT: 0,
      hs: 0, hurt: 0, hurtA: 0, recoil: 0, ghostT: 0, dieT: 0, walk: Math.random() * 6, moving: false, armor: 0,
      kills: 0, deaths: 0, dead: false, resp: 0, gone: 0, lastHit: null, lastHitT: -99,
      player: !!o.player, name: o.name || chName(def),
      wantX: 0, wantY: 0, mods, sk: null, skSpd: 1, lives: o.lives || 0, goals: 0, dmgDone: 0, slot: o.slot || 0, spawnT: 0,
      isKing: !!o.isKing, wp: 0, lap: 0, finished: false, finishT: 0,
      scrollCd: [0, 0, 0], skelBuffs: { extraShot: 0, atkSpd: 1, pow: 1, spd: 1, suck: 1, vamp: 0 },
      suctionR: G.mode === 'skel_surv' ? 115 : 0,
      pet: mods.pet ? { def: mods.pet.def, lv: mods.pet.lv, x: x - 26, y: y - 10, cd: 3.5, hunting: false } : null,
      ai: o.player ? null : {
        think: Math.random() * 0.3, target: null, strafe: Math.random() < 0.5 ? 1 : -1,
        err: 0, pref: aiPref(def), role: o.role || 'att',
        wander: Math.random() * TAU, mon: def.mon || null, atkCd: 0.5 + Math.random(),
        pat: 0, patT: 2, seen: new Set(), diff: o.diff ? (DIFF[o.diff] || G.diff) : null,
      },
    };
    G.fighters.push(f);
    return f;
  }

  function aiPref(def) {
    if (def.mon) return 0;
    if (def.mel) return 36;
    return clamp(shotRange(def) * 0.58, 170, 300);
  }

  const enemy = (a, b) => b !== a && !b.dead && b.team !== a.team;
  const locked = f => f.stun > 0 || f.frz > 0 || f.z > 0 || f.downT > 0;
  const busy = f => f.guardT > 0 || f.grecT > 0 || f.shotPend > 0 || f.magPend > 0 || f.backstepT > 0;
  const turnRate = f => 3.8 + (f.def.turn || 3) * 0.6;

  EB.newMatch = function newMatch(mode, opts = {}) {
    const mdef = MODES[mode] || MODES.ffa;
    const chCfg = CH_MAP[opts.channel || (EB.S && EB.S.channel) || 'beginner'] || EB.CHANNELS[0];
    const diffKey = opts.diff || chCfg.diff || (EB.S && EB.S.diff) || 'normal';
    const diff = DIFF[diffKey] || DIFF.normal;
    const mapId = mdef.pickMap ? (opts.map || mdef.defMap) : mdef.defMap;
    G = {
      mode, mdef, opts, diff, channel: chCfg, t: 0, rt: 0, time: mdef.time || 0,
      fighters: [], projs: [], zones: [], parts: [], texts: [], pickups: [], orbs: [], crystals: [], spirits: [], footsteps: [], spiritsGot: [], feed: [], weather: [],
      score: [0, 0], rounds: [0, 0], roundNo: 1, roundT: 0,
      over: false, endT: 0, cd: opts.headless ? 0 : (mode === 'tut' ? 0.6 : 3.2),
      pickT: 6, spiritT: 10, crysT: 2.0, lightT: 4.2, suctionT: 16, shake: 0, headless: !!opts.headless, uid: 1,
      q: (EB.S && EB.S.set && EB.S.set.lite) ? 0.5 : 1,
      noPickups: !!opts.noPickups, noDebuff: !!opts.noDebuff, questLv: clamp(opts.questLv || 1, 1, 5),
      player: null, ball: null, goalT: 0, coinsGot: 0, monKills: 0,
      wave: 0, waveState: 'none', waveT: 0, spawnQ: [],
      stage: 1, floor: opts.floor || 1,
      skelLv: 1, skelXp: 0, skelNext: 30, skelPickOpen: false,
      symbols: [], meleeOnly: mode === 'assault',
      healAcc: {}, lastCount: 4, fx: [], ghosts: [], hs: 0, slowT: 0, flashT: 0, zoomP: 0, ckx: 0, cky: 0, cutin: null,
      replay: false,
    };
    G.map = EB.buildMap(mode, mapId);
    if (!G.headless && EB.renderGround) G.ground = EB.renderGround(G.map);

    const pch = CHM[opts.ch || (EB.S && EB.S.ch) || 'blaze'] || CH[0];
    G.act = (G.headless || mode === 'tut') ? [] : EB.rollEquip(pch);
    G.pmods = EB.equipMods(G.act.filter(a => a.on).map(a => a.c));
    const M = G.map;

    // 各模式佈局
    const bots = opts.bots || null; // [{ ch, team, diff, lv }]
    const pTeam = opts.playerTeam != null ? opts.playerTeam : 0;

    if (mode === 'ffa' || mode === 'lucky3') {
      const pts = ffaSpawns(6);
      const pool = shuffle(CH.filter(c => c !== pch));
      const roster = opts.roster || [pch].concat(bots ? bots.map(b => CHM[b.ch] || pick(pool)) : pool.slice(0, 5));
      while (roster.length < 6) roster.push(pick(pool));
      roster.slice(0, 6).forEach((c, i) => {
        const isP = i === 0 && !G.headless, bInfo = bots && bots[i - 1];
        addFighter(c, i, pts[i].x, pts[i].y, {
          player: isP, name: isP ? '你' : chName(c),
          face: Math.atan2(M.h / 2 - pts[i].y, M.w / 2 - pts[i].x),
          diff: bInfo ? bInfo.diff : null,
          mods: bInfo && bInfo.lv && EB.botEquipMods ? EB.botEquipMods(c, bInfo.lv) : null,
        });
      });
    } else if (mode === 'duel') {
      const b0 = bots && bots[0];
      const enemyCh = (b0 && CHM[b0.ch]) || pick(CH.filter(c => c !== pch));
      const p0 = teamSpawn(0, 0, 1), p1 = teamSpawn(1, 0, 1);
      addFighter(pch, 0, p0.x, p0.y, { player: !G.headless, name: G.headless ? chName(pch) : '你', face: 0 });
      addFighter(enemyCh, 1, p1.x, p1.y, {
        name: chName(enemyCh), face: Math.PI, diff: b0 ? b0.diff : null,
        mods: b0 && b0.lv && EB.botEquipMods ? EB.botEquipMods(enemyCh, b0.lv) : null,
      });
    } else if (['team', 'king', 'symbol', 'assault', 'snowball', 'dodgeball', 'crystal'].includes(mode)) {
      const n = opts.size || 3;
      const pool = shuffle(CH.filter(c => c !== pch));
      const tA = (opts.rosterA || [pch].concat(pool.slice(0, n - 1))).map(c => ({ def: c, b: null }));
      const tB = (opts.rosterB || shuffle(CH).slice(0, n)).map(c => ({ def: c, b: null }));
      if (bots && bots.length) {
        const customA = [{ def: pch, b: null }], customB = [];
        for (const b of bots) {
          const def = CHM[b.ch] || pick(CH);
          if (b.team === pTeam && customA.length < n) customA.push({ def, b });
          else if (customB.length < n) customB.push({ def, b });
        }
        while (customA.length < n) customA.push({ def: pick(pool), b: null });
        while (customB.length < n) customB.push({ def: pick(CH), b: null });
        tA.splice(0, tA.length, ...customA);
        tB.splice(0, tB.length, ...customB);
      }
      tA.forEach((it, i) => {
        const p = teamSpawn(pTeam, i, n), c = it.def, b = it.b;
        addFighter(c, pTeam, p.x, p.y, {
          player: i === 0 && !G.headless, name: i === 0 && !G.headless ? '你' : chName(c),
          face: pTeam === 0 ? 0 : Math.PI, isKing: mode === 'king' && i === 0,
          diff: b ? b.diff : null,
          mods: b && b.lv && EB.botEquipMods ? EB.botEquipMods(c, b.lv) : null,
        });
      });
      tB.forEach((it, i) => {
        const oTeam = 1 - pTeam, p = teamSpawn(oTeam, i, n), c = it.def, b = it.b;
        addFighter(c, oTeam, p.x, p.y, {
          name: chName(c), face: oTeam === 0 ? 0 : Math.PI, isKing: mode === 'king' && i === 0,
          diff: b ? b.diff : null,
          mods: b && b.lv && EB.botEquipMods ? EB.botEquipMods(c, b.lv) : null,
        });
      });
      if (mode === 'symbol') {
        G.symbols = [
          { x: M.w * 0.5, y: M.h * 0.22, r: 72, cap: 0, owner: -1 },
          { x: M.w * 0.5, y: M.h * 0.50, r: 78, cap: 0, owner: -1 },
          { x: M.w * 0.5, y: M.h * 0.78, r: 72, cap: 0, owner: -1 },
        ];
      }
    } else if (mode === 'soccer' || mode === 'hockey') {
      const n = 3;
      const tA = opts.rosterA || [pch].concat(shuffle(CH.filter(c => c !== pch)).slice(0, 2));
      const tB = opts.rosterB || shuffle(CH).slice(0, 3);
      const roles = ['att', 'sup', 'def'];
      tA.forEach((c, i) => addFighter(c, 0, 0, 0, { player: i === 0 && !G.headless, name: i === 0 && !G.headless ? '你' : chName(c), role: roles[i % 3], slot: i }));
      tB.forEach((c, i) => addFighter(c, 1, 0, 0, { name: chName(c), role: roles[i % 3], slot: i }));
      G.ball = { x: M.w / 2, y: M.h / 2, vx: 0, vy: 0, r: mode === 'hockey' ? 13 : 14, rot: 0, last: null, z: 0, vz: 0, puck: mode === 'hockey' };
      soccerReset(true);
    } else if (mode === 'race') {
      const w0 = M.waypoints[0], w1 = M.waypoints[1];
      const baseA = Math.atan2(w1.y - w0.y, w1.x - w0.x);
      const pool = shuffle(CH.filter(c => c !== pch));
      const racers = [pch, pool[0], pool[1], pool[2]];
      racers.forEach((c, i) => {
        const isP = i === 0 && !G.headless;
        addFighter(c, i, w0.x - 40, w0.y - 54 + i * 36, { player: isP, name: isP ? '你' : chName(c), face: baseA, slot: i });
      });
    } else if (mode === 'surv' || mode === 'quest_dungeon' || mode === 'quest_forest' || mode === 'quest_volcano') {
      const allies = opts.allies !== false;
      addFighter(pch, 0, M.w / 2, M.h / 2, { player: !G.headless, name: G.headless ? chName(pch) : '你', lives: 3 });
      if (allies) {
        const pool = shuffle(CH.filter(c => c !== pch)).slice(0, 2);
        pool.forEach((c, i) => addFighter(c, 0, M.w / 2 + (i ? 70 : -70), M.h / 2 + 50, { name: chName(c) }));
      }
      G.waveState = 'break'; G.waveT = 1.0;
    } else if (mode === 'skel_surv') {
      addFighter(pch, 0, M.w / 2, M.h / 2, { player: !G.headless, name: G.headless ? chName(pch) : '你', lives: 1 });
      G.waveState = 'fight'; G.skelSpawnT = 0.4; G.skelEliteT = 22;
    } else if (mode === 'tower') {
      addFighter(pch, 0, M.w * 0.25, M.h / 2, { player: !G.headless, name: G.headless ? chName(pch) : '你', lives: 1, face: 0 });
      G.waveState = 'break'; G.waveT = 0.8;
    } else if (mode === 'tut') {
      addFighter(pch, 0, 260, M.h / 2, { player: true, name: '你', face: 0 });
      G.tut = { step: -1, t: 0, n: 0 };
    }

    G.player = G.fighters.find(f => f.player) || null;
    if (EB.REC && !G.headless && mode !== 'tut') EB.REC.begin();
    return G;
  };

  /* ---------- 每格主更新 ---------- */
  EB.update = function update(dt) {
    if (!G || G.replay) return;
    G.rt += dt;
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);
    if (G.paused || G.skelPickOpen) return;

    if (G.cd > 0) {
      G.cd -= dt;
      const n = Math.ceil(G.cd - 0.4);
      if (G.mode !== 'tut' && n !== G.lastCount && n >= 1 && n <= 3) { G.lastCount = n; banner(String(n)); sfx('count'); }
      if (G.cd <= 0.4 && G.lastCount !== 0) { G.lastCount = 0; if (G.mode !== 'tut') { banner('開始！'); sfx('go'); } }
      updateFX(dt);
      if (G.cd > 0.4) return;
    }

    if (G.over) {
      G.endT -= dt; updateFX(dt);
      for (const f of G.fighters) { f.wantX = f.wantY = 0; updateFighter(f, dt * 0.4); }
      if (G.endT <= 0 && !G.shown) { G.shown = true; if (EB.onMatchEnd) EB.onMatchEnd(); }
      return;
    }

    // 足球 / 冰球入波後停頓：計時歸 0 先重置位置再 return（GAME-25）
    if (G.goalT > 0) {
      G.goalT -= dt;
      if (G.goalT <= 0) { soccerReset(false); return; }
      updateFX(dt); updateBall(dt);
      for (const f of G.fighters) { f.wantX = f.wantY = 0; updateFighter(f, dt); }
      return;
    }

    // 決鬥回合結束停頓：計時歸 0 先重置位置（GAME-25）
    if (G.roundT > 0) {
      G.roundT -= dt;
      if (G.roundT <= 0) { resetDuelRound(); return; }
      updateFX(dt);
      for (const f of G.fighters) { f.wantX = f.wantY = 0; updateFighter(f, dt * 0.5); }
      return;
    }

    G.t += dt;
    if (G.time) { G.time -= dt; if (G.time <= 0) { G.time = 0; endMatch('time'); return; } }

    // 輪流更新次序（GAME-27）
    G.flip = !G.flip;
    const order = G.flip ? G.fighters.slice().reverse() : G.fighters;
    for (const f of order) {
      if (f.dead) continue;
      if (f.player) controlPlayer(f, dt);
      else if (f.ai.mon) aiMonster(f, dt);
      else if (G.mode === 'soccer' || G.mode === 'hockey') aiSoccer(f, dt);
      else if (G.mode === 'race') aiRace(f, dt);
      else if (G.mode === 'symbol') aiSymbol(f, dt);
      else if (G.mode === 'crystal') aiCrystal(f, dt);
      else aiFighter(f, dt);
    }
    for (const f of order) updateFighter(f, dt);
    collideFighters();
    for (const f of G.fighters) if (!f.dead) resolveStatic(f); // 牆優先（GAME-01）

    updateProjs(dt);
    updateZones(dt);
    updateMapGimmicks(dt);
    if (G.ball) updateBall(dt);
    updatePickups(dt);
    if (G.mode === 'symbol') updateSymbols(dt);
    if (G.mode === 'crystal') updateCrystals(dt);
    if (G.mode === 'race') updateRace(dt);
    if (G.mode === 'surv') updateSurvival(dt);
    if (G.mode === 'quest_dungeon' || G.mode === 'quest_forest' || G.mode === 'quest_volcano') updateQuest(dt);
    if (G.mode === 'skel_surv') updateSkelSurv(dt);
    if (G.mode === 'tower') updateTower(dt);
    if (G.mode === 'tut') updateTutorial(dt);
    if (!G) return;

    if (G.fighters.some(f => f.def.mon && f.dead && f.gone <= 0)) {
      G.fighters = G.fighters.filter(f => !(f.def.mon && f.dead && f.gone <= 0));
    }
    updateFX(dt);
    if (EB.REC && !G.headless && G.mode !== 'tut') EB.REC.tick(dt);
  };

  function updateFighter(f, dt) {
    if (f.dead) {
      if (f.def.mon) { f.gone -= dt; return; }
      if (f.dieT > 0) f.dieT -= dt;
      if (f.resp > 0 && G.mode !== 'duel') { f.resp -= dt; if (f.resp <= 0) respawn(f); }
      return;
    }
    if (f.hs > 0) { f.hs -= dt; return; }
    f.cdM -= dt; f.cdS -= dt; f.cdD -= dt; f.inv -= dt; f.flash -= dt; f.swing -= dt;
    f.comboT -= dt; f.armor -= dt; f.atkT -= dt; f.spawnT -= dt; f.hurt -= dt; f.recoil -= dt;
    f.boostT -= dt; f.noMpT -= dt; f.turnHold -= dt;
    for (let i = 0; i < 3; i++) if (f.scrollCd[i] > 0) f.scrollCd[i] = Math.max(0, f.scrollCd[i] - dt);

    // 浮空、倒地
    if (f.z > 0 || f.vz > 0) {
      f.vz -= 1500 * dt; f.z += f.vz * dt;
      if (f.z <= 0) {
        f.z = 0;
        if (f.vz < -260) { f.vz = -f.vz * 0.28; landFx(f, 0.6); }
        else { f.vz = 0; f.downT = 0.42; landFx(f, 1); }
      }
    } else if (f.downT > 0) { f.downT -= dt; if (f.downT <= 0) f.inv = Math.max(f.inv, 0.22); }

    if (locked(f)) { f.pendHit = 0; f.shotPend = 0; f.magPend = 0; f.guardT = 0; f.backstepT = 0; f.burstLeft = 0; }
    if (f.pendHit > 0) { f.pendHit -= dt; if (f.pendHit <= 0) meleeStrike(f); }
    f.shotT -= dt; f.magT -= dt; f.cdG -= dt;
    if (f.shotPend > 0) { f.shotPend -= dt; if (f.shotPend <= 0) fireShot(f); }
    if (f.burstLeft > 0) {
      f.burstT -= dt;
      if (f.burstT <= 0) { f.burstLeft--; f.burstT = 0.085; spawnBurstBolt(f); }
    }
    if (f.magPend > 0) { f.magPend -= dt; if (f.magPend <= 0) castMagic(f); }
    if (f.guardT > 0) {
      const gm = f.guardMax || 0.25, prevT = Math.max(0, gm - f.guardT);
      f.guardT -= dt;
      const nextT = Math.min(gm, gm - Math.max(0, f.guardT));
      const p0 = 1 - Math.pow(1 - prevT / gm, 2), p1 = 1 - Math.pow(1 - nextT / gm, 2);
      const step = 12 * (p1 - p0);
      if (step > 0) moveWithWalls(f, -Math.cos(f.face) * step, -Math.sin(f.face) * step);
      if (f.guardT <= 0) f.grecT = f.guardRecBase || (0.06 * f.mods.guardRec);
    }
    else if (f.grecT > 0) f.grecT -= dt;

    // 區域地形（冰地滑行、加速陣、回復徽記）
    f.onIce = false;
    if (G.map.zones.length && !f.def.fly) {
      for (const z of G.map.zones) {
        if (!inZone(f.x, f.y, z)) continue;
        if (z.type === 'ice' && !f.def.hover) f.onIce = true;
        else if (z.type === 'boost') f.boostT = Math.max(f.boostT, 0.45);
        else if (z.type === 'healpad' && f.hp < f.maxHp) heal(f, 5.5 * dt);
      }
    }

    // MP、BP、SP 回復
    const buffSpd = f.skelBuffs.spd || 1;
    f.mp = Math.min(100, f.mp + 14 * f.mods.mpReg * buffSpd * dt);
    if (f.bpWait > 0) f.bpWait -= dt;
    else if (!f.running) f.bp = Math.min(100, f.bp + 18 * f.mods.bpReg * buffSpd * dt);

    if (!G.headless && (f.dashT > 0 || f.backstepT > 0 || (f.sk && f.sk.id === 'dash'))) {
      f.ghostT -= dt;
      if (f.ghostT <= 0) {
        f.ghostT = 0.035;
        G.ghosts.push({ o: Object.assign({}, f, { flash: 0, swing: 0, sk: null }), life: 0.22 });
      }
    }

    if (f.stun > 0) f.stun -= dt;
    if (f.slow > 0) f.slow -= dt;
    if (f.frz > 0) f.frz -= dt;
    if (f.chat && f.chat.t > 0) { f.chat.t -= dt; if (f.chat.t <= 0) f.chat = null; }
    if (!f.def.mon) f.sp = Math.min(100, f.sp + 2.5 * (G.mode === 'lucky3' ? 1.8 : 1) * dt * f.mods.sp);
    if (f.mods.regen && f.hp < f.maxHp) heal(f, f.mods.regen * dt);

    for (const k in f.st) if (f.st[k] > 0) f.st[k] -= dt;
    if (f.st.poison > 0) {
      f.poisonAcc = (f.poisonAcc || 0) + (f.poisonDps || 0) * dt;
      if (f.poisonAcc >= 2) {
        const n = Math.floor(f.poisonAcc); f.poisonAcc -= n;
        if (f.def.mon !== 'dummy') f.hp -= n;
        if (!G.headless) addText(f.x + rand(-6, 6), f.y - 40, String(n), '#9be36b', 0.8, 0.6);
        if (f.hp <= 0) { ko(f, f.poisonSrc); return; }
      }
    }
    if (f.sk) skillTick(f, dt);

    // 寵物跟隨與主動協助
    if (f.pet) updatePet(f, dt);

    const spd = (f.def.spd || 0) * f.mods.spd * buffSpd * (f.slow > 0 ? 0.6 : 1) * (f.st.haste > 0 ? 1.35 : 1) * (f.boostT > 0 ? 1.42 : 1);
    let tvx = 0, tvy = 0;
    const lockMove = locked(f) || (f.sk && f.sk.lockMove) || f.st.root > 0 || f.guardT > 0 || f.grecT > 0;
    const isTank = !f.def.mon && (f.player ? (!EB.S || EB.S.set.ctrlMode !== 'type1') : true);
    f.running = false;

    if (f.backstepT > 0) {
      f.backstepT -= dt;
      tvx = f.bsx * 380;
      tvy = f.bsy * 380;
    } else if (!lockMove) {
      if (f.dashT > 0) {
        f.dashT -= dt;
        tvx = f.dax * spd * 3.1; tvy = f.day * spd * 3.1;
      } else {
        let mx = f.wantX, my = f.wantY;
        if (f.st.reverse > 0) { mx = -mx; my = -my; }
        if (f.st.confuse > 0) { const a = f.id * 1.7 + Math.floor(G.t * 2.5) * 2.3; mx = Math.cos(a); my = Math.sin(a); }
        let m = hyp(mx, my);
        if (m > 1) { mx /= m; my /= m; m = 1; }

        if (isTank) {
          // 型別 2：經典轉身前進（鍵盤倒退用 f.wantBack）
          const hd = f.turnHold > 0 && f.turnTo !== null ? f.turnTo : (!f.wantBack && m > 0.15 ? Math.atan2(my, mx) : null);
          if (hd !== null && f.swing <= 0 && !busy(f) && !(f.st && f.st.noTurn > 0)) {
            const r = turnRate(f) * dt;
            f.face += clamp(angDiff(f.face, hd), -r, r);
          }
          if (f.wantBack) {
            const sp = (spd / 1.65) * 0.55;
            tvx = -Math.cos(f.face) * sp; tvy = -Math.sin(f.face) * sp;
          } else {
            const k = m > 0.05 ? Math.max(0, Math.cos(angDiff(f.face, Math.atan2(my, mx)))) : 0;
            f.running = f.wantRun && f.bp > 1 && k > 0.6 && !(f.st.noDash > 0) && !f.sk;
            if (f.running) { f.bp = Math.max(0, f.bp - 22 * f.mods.bpCost * dt); f.bpWait = 0.4; }
            const sp = (f.running ? spd : spd / 1.65) * f.skSpd * m * k;
            tvx = Math.cos(f.face) * sp; tvy = Math.sin(f.face) * sp;
          }
        } else if (!f.def.mon) {
          // 型別 1：八方向直接移動
          if (m > 0.15 && f.swing <= 0 && !busy(f) && !(f.st && f.st.noTurn > 0)) {
            const hd = Math.atan2(my, mx);
            const r = turnRate(f) * 3.2 * dt;
            f.face += clamp(angDiff(f.face, hd), -r, r);
          }
          f.running = f.wantRun && f.bp > 1 && m > 0.12 && !(f.st.noDash > 0) && !f.sk;
          if (f.running) { f.bp = Math.max(0, f.bp - 22 * f.mods.bpCost * dt); f.bpWait = 0.4; }
          const sp = (f.running ? spd : spd / 1.55) * f.skSpd * m;
          tvx = mx * sp; tvy = my * sp;
        } else {
          tvx = mx * spd * f.skSpd; tvy = my * spd * f.skSpd;
        }
      }
    }

    const iceMul = f.onIce ? 0.22 : 1;
    const acc = (f.dashT > 0 || f.backstepT > 0) ? 1 : 1 - Math.exp(-dt * (f.def.mon ? 14 : (7 + (f.def.acc || 3) * 2) * f.mods.accel) * iceMul);
    f.vx += (tvx - f.vx) * acc;
    f.vy += (tvy - f.vy) * acc;
    const kd = Math.exp(-dt * (f.z > 0 ? 3.6 : 6.5));
    f.kx *= kd; f.ky *= kd;
    moveWithWalls(f, (f.vx + f.kx) * dt, (f.vy + f.ky) * dt);

    const sp2 = f.vx * f.vx + f.vy * f.vy;
    f.moving = sp2 > 450;
    if (f.moving) f.walk += dt * Math.sqrt(sp2) * 0.055;
    if (!G.headless && !f.def.mon && !f.def.hover && (f.running || (f.mods.hasBoots && f.moving)) && f.z <= 0) {
      f.footT -= dt;
      if (f.footT <= 0) {
        f.footT = 0.11;
        G.footsteps.push({ x: f.x, y: f.y + 4, a: f.face, el: f.def.el || 'fire', t: 0.38, max: 0.38 });
        if (G.footsteps.length > 40) G.footsteps.shift();
      }
    }
    if (f.def.mon && f.atkT <= 0 && f.moving && f.dashT <= 0 && !lockMove) f.face = Math.atan2(f.vy, f.vx);
  }

  EB.sayEmote = function sayEmote(idx, f) {
    if (!G) return false;
    const t = f || G.player || G.fighters[0];
    const e = EB.EMOTES && EB.EMOTES[idx | 0];
    if (!t || t.dead || !e) return false;
    t.chat = { ic: e.ic, txt: e.txt, t: 2.8, max: 2.8 };
    if (!G.headless) sfx('click');
    return true;
  };

  function updateMapGimmicks(dt) {
    const zones = G.map && G.map.zones;
    if (!zones || !zones.length || G.over || G.cd > 0) return;
    let didLight = false;
    for (const z of zones) {
      if (z.type === 'gust') {
        for (const f of G.fighters) {
          if (f.dead || f.x < z.x || f.x > z.x + z.w || f.y < z.y || f.y > z.y + z.h) continue;
          const gm = (f.def.heavy ? 0.55 : 1) * dt * 2.6;
          f.kx += (z.fx || 0) * gm; f.ky += (z.fy || 0) * gm;
        }
        for (const p of G.projs) {
          if (p.prof === 'mine' || p.x < z.x || p.x > z.x + z.w || p.y < z.y || p.y > z.y + z.h) continue;
          p.vx += (z.fx || 0) * dt * 0.6; p.vy += (z.fy || 0) * dt * 0.6;
        }
        if (G.ball && G.ball.x >= z.x && G.ball.x <= z.x + z.w && G.ball.y >= z.y && G.ball.y <= z.y + z.h) {
          G.ball.vx += (z.fx || 0) * dt * 0.9; G.ball.vy += (z.fy || 0) * dt * 0.9;
        }
      } else if (z.type === 'lightning') {
        if (!didLight) { G.lightT -= dt; didLight = true; }
        if (G.lightT <= 0) {
          const ins = G.fighters.filter(f => !f.dead && f.def.mon !== 'dummy' && hyp(f.x - z.x, f.y - z.y) < z.r);
          let lx = z.x, ly = z.y;
          if (ins.length) {
            const tg = pick(ins);
            lx = tg.x + rand(-24, 24); ly = tg.y + rand(-24, 24);
          } else {
            const a = rand(0, TAU), rr = rand(0, z.r * 0.78);
            lx = z.x + Math.cos(a) * rr; ly = z.y + Math.sin(a) * rr;
          }
          addZone({ k: 'lightning_warn', x: lx, y: ly, r: 58, delay: 1.05, max: 1.05, dmg: 22 });
        }
      }
    }
    if (didLight && G.lightT <= 0) {
      const lz = zones.find(z => z.type === 'lightning');
      G.lightT = (lz && lz.cd) || 6.5;
    }
  }

  function dropCrystal(x, y, val = 1, gold = false) {
    G.crystals.push({ x: clamp(x, 40, G.map.w - 40), y: clamp(y, 40, G.map.h - 40), val, gold, el: gold ? 'fire' : pick(EL_IDS), t: 0, life: 22 });
  }

  function updateCrystals(dt) {
    if (G.over || G.cd > 0) return;
    G.crysT -= dt;
    if (G.crysT <= 0) {
      G.crysT = 2.4;
      if (G.crystals.length < 7) {
        let cx = G.map.w / 2, cy = G.map.h / 2;
        for (let i = 0; i < 20; i++) {
          cx = rand(90, G.map.w - 90); cy = rand(90, G.map.h - 90);
          if (!pointBlocked(cx, cy, 34)) break;
        }
        const gold = Math.random() < 0.22;
        dropCrystal(cx, cy, gold ? 3 : 1, gold);
      }
    }
    for (const c of G.crystals) {
      c.t += dt; c.life -= dt;
      if (c.life <= 0) continue;
      for (const f of G.fighters) {
        if (f.dead || f.def.mon) continue;
        if (hyp(f.x - c.x, f.y - c.y) < f.r + 22) {
          c.life = 0;
          G.score[f.team] = (G.score[f.team] || 0) + c.val;
          f.sp = Math.min(100, f.sp + c.val * 8);
          if (!G.headless) { sfx('pick'); addText(f.x, f.y - 54, `+${c.val} 水晶`, c.gold ? '#ffd34d' : EL[c.el || 'water'].c2, 1.05, 0.85); }
          if (G.score[f.team] >= (G.mdef.goal || 30)) { endMatch('goal'); return; }
          break;
        }
      }
    }
    G.crystals = G.crystals.filter(c => c.life > 0);
  }

  function aiCrystal(f, dt) {
    const ai = f.ai, D = ai.diff || G.diff;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = D.react * rand(0.6, 1.3);
      ai.target = nearestEnemy(f, 260);
      let best = null, bd = 1e9;
      for (const c of G.crystals) {
        const d = hyp(c.x - f.x, c.y - f.y) - (c.gold ? 180 : 0);
        if (d < bd) { bd = d; best = c; }
      }
      ai.cry = best;
    }
    const tg = ai.target;
    if (tg && !tg.dead && (!ai.cry || hyp(tg.x - f.x, tg.y - f.y) < 200)) {
      aiFighter(f, dt); return;
    }
    const cx = ai.cry ? ai.cry.x : G.map.w / 2, cy = ai.cry ? ai.cry.y : G.map.h / 2;
    const dx = cx - f.x, dy = cy - f.y, d = hyp(dx, dy) || 1;
    let [mx, my] = steerAvoid(f, dx / d, dy / d);
    const m = hyp(mx, my); if (m > 1) { mx /= m; my /= m; }
    f.wantX = mx; f.wantY = my; f.wantRun = f.bp > 22 && d > 130;
    if (tg && !tg.dead) {
      f.aim = Math.atan2(tg.y - f.y, tg.x - f.x);
      if (d > 80 && f.cdS <= 0 && losClear(f.x, f.y, tg.x, tg.y) && Math.random() < dt * D.fire) tryShoot(f);
    }
    aiDodge(f, dt);
  }

  function collectSpirit(f, s) {
    if (!s || s.life <= 0) return;
    s.life = 0;
    f.mp = Math.min(100, f.mp + 15);
    f.bp = Math.min(100, f.bp + 15);
    const mul = (f.pet && f.pet.def.spiritMul) ? f.pet.def.spiritMul : 1;
    if (f.player && G.spiritsGot) for (let k = 0; k < mul; k++) G.spiritsGot.push(s.el);
    if (!G.headless) {
      sfx('pick');
      addText(f.x, f.y - 58, `+${mul} ${EL[s.el].name}精靈`, EL[s.el].c2, 0.95, 0.85);
      for (let i = 0; i < 8 * G.q; i++) {
        const a = rand(0, TAU);
        part(s.x, s.y, 14, Math.cos(a) * 110, Math.sin(a) * 110, rand(60, 140), 0.4, 5, EL[s.el].c2, true);
      }
    }
  }

  function updatePet(f, dt) {
    const P = f.pet;
    let hunt = null;
    if (P.def.autoPickup && G.spirits && G.spirits.length) {
      let bd = 260;
      for (const s of G.spirits) {
        if (s.life <= 0) continue;
        const d = hyp(s.x - f.x, s.y - f.y);
        if (d < bd) { bd = d; hunt = s; }
      }
    }
    if (hunt) {
      P.hunting = true;
      const dx = hunt.x - P.x, dy = hunt.y - P.y, d = hyp(dx, dy);
      if (d < 26) collectSpirit(f, hunt);
      else if (d > 0.1) { P.x += dx / d * 300 * dt; P.y += dy / d * 300 * dt; }
    } else {
      P.hunting = false;
      const tx = f.x - Math.cos(f.face) * 26 + Math.cos(G.t * 2.2 + f.id) * 8;
      const ty = f.y - Math.sin(f.face) * 18 - 10 + Math.sin(G.t * 2.5 + f.id) * 6;
      P.x += (tx - P.x) * Math.min(1, dt * 8);
      P.y += (ty - P.y) * Math.min(1, dt * 8);
    }
    P.cd -= dt;
    if (P.cd > 0 || G.mode === 'tut') return;
    const ast = P.def.assist;
    const sc = (P.lv + 3) / 12;
    if (ast.type === 'heal') {
      if (f.hp < f.maxHp * 0.92) {
        P.cd = ast.cd;
        heal(f, Math.round(ast.amt * sc), true);
        if (!G.headless) sfx('pet');
      } else P.cd = 1.0;
    } else if (ast.type === 'tri_heal') {
      if (f.hp < f.maxHp * 0.94 || f.mp < 85 || f.bp < 85) {
        P.cd = ast.cd;
        heal(f, Math.round(ast.hp * sc), true);
        f.mp = Math.min(100, f.mp + ast.mp * sc);
        f.bp = Math.min(100, f.bp + ast.bp * sc);
        if (!G.headless) { addText(f.x, f.y - 72, petName(P.def) + '治癒', '#9be0ff', 0.85, 0.7); sfx('pet'); }
      } else P.cd = 1.0;
    } else if (ast.type === 'cloak') {
      if (f.bp >= (ast.bpCost || 10)) {
        f.bp -= (ast.bpCost || 10); P.cd = ast.cd;
        f.st.cloak = Math.max(f.st.cloak || 0, ast.dur * sc);
        if (!G.headless) { addText(f.x, f.y - 72, petName(P.def) + '隱身', '#c8f0ff', 0.85, 0.7); sfx('pet'); }
      } else P.cd = 1.0;
    } else if (ast.type === 'shield') {
      P.cd = ast.cd;
      f.armor = Math.max(f.armor, ast.dur * sc);
      if (!G.headless) { addText(f.x, f.y - 72, petName(P.def) + '護盾', '#ffd34d', 0.85, 0.7); sfx('pet'); }
    } else if (ast.type === 'haste') {
      if (ast.bpCost && f.bp < ast.bpCost) { P.cd = 1.0; return; }
      if (ast.bpCost) f.bp -= ast.bpCost;
      P.cd = ast.cd;
      f.st.haste = Math.max(f.st.haste || 0, ast.dur * sc);
      if (!G.headless) { addText(f.x, f.y - 72, petName(P.def) + '疾風', '#9be0ff', 0.85, 0.7); sfx('pet'); }
    } else {
      const tg = nearestEnemy(f, ast.type === 'silence' ? 260 : 360);
      if (!tg) { P.cd = 0.8; return; }
      P.cd = ast.cd;
      const a = Math.atan2(tg.y - P.y, tg.x - P.x);
      if (ast.type === 'silence') {
        applyStatus(tg, 'noSkill', ast.dur * 2 * sc, f);
        addZone({ k: 'ring', x: tg.x, y: tg.y, r: 80, t: 0.35, max: 0.35, col: '#ffd34d' });
      } else if (ast.type === 'boom') {
        for (const t of G.fighters) if (enemy(f, t) && hyp(t.x - f.x, t.y - f.y) < 120) {
          damage(t, ast.dmg * sc, f, P.def.el, { kb: 190, ka: Math.atan2(t.y - f.y, t.x - f.x), stun: ast.stun || 0 });
        }
        addZone({ k: 'ring', x: f.x, y: f.y, r: 120, t: 0.4, max: 0.4, col: EL[P.def.el].c2 });
      } else {
        const q = spawnProj(f, { k: ast.k || 'pet', dmg: Math.max(3, ast.dmg * sc), spd: 560, r: 8, life: 0.7, kb: ast.kb || 80, slow: ast.slow || 0 }, a, { el: P.def.el });
        q.x = P.x; q.y = P.y;
      }
      if (!G.headless) sfx('pet');
    }
  }

  function collideFighters() {
    const F = G.fighters, n = F.length;
    for (let i = 0; i < n; i++) {
      const a = F[i]; if (a.dead) continue;
      for (let j = i + 1; j < n; j++) {
        const b = F[j]; if (b.dead) continue;
        if (a.def.fly !== b.def.fly) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy), min = a.r + b.r;
        if (d < min && d > 0.001) {
          const ov = min - d, nx = dx / d, ny = dy / d;
          const ma = a.def.heavy ? 4 : 1, mb = b.def.heavy ? 4 : 1, ta = mb / (ma + mb), tb = ma / (ma + mb);
          a.x -= nx * ov * ta; a.y -= ny * ov * ta;
          b.x += nx * ov * tb; b.y += ny * ov * tb;
        }
      }
    }
  }

  /* ---------- 玩家操控輸入 ---------- */
  const IN = EB.IN = {
    jx: 0, jy: 0, atk: false, atkTap: false, shot: false, shotTap: false,
    guard: false, guardTap: false, skillQ: false, magicQ: false, scrollQ: -1,
    kTurn: 0, kFwd: 0, kBack: false, kMX: 0, kMY: 0,
    kRun: false, kAtk: false, kShot: false, kGuard: false,
    atkBuf: 0, shotBuf: 0,
  };

  function controlPlayer(f, dt) {
    const type1 = EB.S && EB.S.set.ctrlMode === 'type1';
    const autoAtk = EB.S && EB.S.set.autoAtk;
    let mx = IN.jx, my = IN.jy;
    const jm = hyp(mx, my);
    if (jm > 1) { mx /= jm; my /= jm; }

    f.wantBack = false;
    if (type1) {
      if (IN.kMX || IN.kMY) { mx = IN.kMX; my = IN.kMY; }
    } else {
      if (IN.kTurn || IN.kFwd || IN.kBack) {
        if (!busy(f) && f.swing <= 0 && !locked(f) && !(f.st && f.st.noTurn > 0)) f.face += IN.kTurn * turnRate(f) * dt;
        if (IN.kBack && !IN.kFwd) f.wantBack = true;
        else { mx = Math.cos(f.face) * IN.kFwd; my = Math.sin(f.face) * IN.kFwd; }
      }
    }

    const m = hyp(mx, my);
    f.wantX = m > 0.12 ? mx : 0;
    f.wantY = m > 0.12 ? my : 0;
    f.wantRun = IN.kRun || jm > 0.85;

    const nearBall = G.ball && hyp(G.ball.x - f.x, G.ball.y - f.y) < melOf(f.def).range + 40;
    f.aim = (EB.S && EB.S.set.assist && !nearBall) ? assistAim(f, f.face, 0.38) : f.face;

    // 防禦同後撤（按住防禦同時按後退／連按兩下防禦）
    if (IN.guardTap) {
      IN.guardTap = false;
      if (IN.kBack || (f.lastGuardTap > 0 && G.t - f.lastGuardTap < 0.3)) {
        tryBackstep(f);
        f.lastGuardTap = -99;
      } else {
        f.lastGuardTap = G.t;
        tryGuard(f);
      }
    } else if ((IN.guard || IN.kGuard) && IN.kBack && f.guardT > 0) {
      tryBackstep(f);
    } else if (IN.guard || IN.kGuard) {
      tryGuard(f);
    }

    if (IN.atkTap) { IN.atkBuf = 0.14; IN.atkTap = false; }
    if (IN.shotTap) { IN.shotBuf = 0.14; IN.shotTap = false; }
    if (IN.atkBuf > 0) IN.atkBuf -= dt;
    if (IN.shotBuf > 0) IN.shotBuf -= dt;

    if (autoAtk ? (IN.atk || IN.kAtk || IN.atkBuf > 0) : (IN.atkBuf > 0 || IN.atk)) {
      if (autoAtk || IN.atkBuf > 0 || IN.atk) {
        if (tryMelee(f)) IN.atkBuf = 0;
      }
    }
    if (autoAtk ? (IN.shot || IN.kShot || IN.shotBuf > 0) : (IN.shotBuf > 0 || IN.shot)) {
      if (tryShoot(f)) IN.shotBuf = 0;
    }

    if (IN.skillQ) { IN.skillQ = false; trySkill(f); }
    if (IN.magicQ) { IN.magicQ = false; tryMagic(f); }
    if (IN.scrollQ >= 0) { const idx = IN.scrollQ; IN.scrollQ = -1; EB.tryScroll(f, idx); }
  }

  function aligned(f) {
    if (f.player || f.def.mon) return true;
    if (Math.abs(angDiff(f.face, f.aim)) <= 0.35) return true;
    f.turnTo = f.aim; f.turnHold = 0.35;
    return false;
  }

  function assistAim(f, base, maxA = 0.75) {
    let best = null, bs = 1e9;
    for (const t of G.fighters) {
      if (!enemy(f, t)) continue;
      const dx = t.x - f.x, dy = t.y - f.y, d = hyp(dx, dy);
      if (d > 560) continue;
      const ad = Math.abs(angDiff(base, Math.atan2(dy, dx)));
      if (ad > maxA || (!(f.st && f.st.evilEye > 0) && t.st && t.st.cloak > 0)) continue;
      const sc = ad * 320 + d * 0.45;
      if (sc < bs) { bs = sc; best = t; }
    }
    if (!best) return base;
    const d = hyp(best.x - f.x, best.y - f.y), lt = f.def.shot ? d / f.def.shot.spd * 0.5 : 0;
    return Math.atan2(best.y + best.vy * lt - f.y, best.x + best.vx * lt - f.x);
  }

  /* ---------- 攻擊、防禦、後撤、魔法、卷軸 ---------- */
  const tryMelee = EB.tryMelee = function tryMelee(f) {
    if (f.cdM > 0 || locked(f) || (f.sk && f.sk.noAtk) || f.dashT > 0 || f.pendHit > 0 || f.swing > 0 || busy(f) || f.st.noMelee > 0) return false;
    if (!aligned(f)) return false;
    const m = melOf(f.def), T = 0.574 * f.mods.melTime * (f.skelBuffs.atkSpd || 1) * (f.st.slowAtk > 0 ? 1.5 : 1);
    f.mstep = f.mstep === 1 ? 2 : 1;
    f.swMax = T; f.swing = T; f.atkT = T + 0.1; if (!(f.st && f.st.noTurn > 0)) f.face = f.aim;
    f.hitsLeft = m.hits || 1; f.pendHit = T * 3 / 7; f.hitGap = T * 2 / 7;
    f.cdM = T + 0.12 * f.mods.melDelay * (f.skelBuffs.atkSpd || 1);
    sfx('swing');
    return true;
  };

  function meleeStrike(f) {
    const m = melOf(f.def);
    const mv = 1 + 0.2 * Math.min(1, hyp(f.vx, f.vy) / Math.max(1, (f.def.spd || 1) * f.mods.spd));
    let hit = 0;
    for (const t of G.fighters) {
      if (!enemy(f, t)) continue;
      const dx = t.x - f.x, dy = t.y - f.y, d = hyp(dx, dy);
      if (d > m.range + t.r + 6) continue;
      if (d > 10 && Math.abs(angDiff(f.aim, Math.atan2(dy, dx))) > m.arc / 2 + 0.1) continue;
      damage(t, m.dmg * mv, f, f.def.el, { kb: m.kb, ka: Math.atan2(dy, dx), melee: true });
      hit++;
    }
    if (G.ball) kickBall(f, m);
    if (G.mode === 'dodgeball') {
      for (const p of G.projs) {
        if (p.life <= 0 || p.team === f.team || p.k !== 'dodgeball') continue;
        const dx = p.x - f.x, dy = p.y - f.y, d = hyp(dx, dy);
        if (d > m.range + p.r + 14) continue;
        if (d > 8 && Math.abs(angDiff(f.aim, Math.atan2(dy, dx))) > m.arc / 2 + 0.35) continue;
        const spd = Math.min(920, hyp(p.vx, p.vy) * 1.15);
        p.vx = Math.cos(f.aim) * spd; p.vy = Math.sin(f.aim) * spd;
        p.dir = f.aim; p.ang = f.aim; p.team = f.team; p.owner = f; p.el = f.def.el;
        p.dmg = Math.round(p.dmg * 1.15); p.hit = []; p.life = Math.max(p.life, 1.3);
        if (!G.headless) { addText(p.x, p.y - 30, '反彈！', '#ffe670', 1.0, 0.7); sfx('block'); }
        hit++;
      }
    }
    if (!G.headless && !hit) {
      for (let i = 0; i < 5 * G.q; i++) {
        const a = f.aim + rand(-m.arc / 2, m.arc / 2), rr = m.range * rand(0.6, 1);
        part(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 16, Math.cos(a) * 60, Math.sin(a) * 60, 30, 0.25, 7, EL[f.def.el].c2, true);
      }
    }
    if (--f.hitsLeft > 0) f.pendHit = f.hitGap;
  }

  function landFx(f, k) {
    if (G.headless) return;
    for (let i = 0; i < 10 * k * G.q; i++) {
      const a = rand(0, TAU);
      part(f.x + Math.cos(a) * 10, f.y + Math.sin(a) * 5, 2, Math.cos(a) * rand(60, 160), Math.sin(a) * rand(30, 80), rand(30, 90), rand(0.3, 0.55), rand(5, 9), pick(['#c9b8a0', '#a89880', '#e8dcc8']), false, 0.6);
    }
    sfx('land');
    if (f.player) G.shake = Math.max(G.shake, 5 * k);
  }

  function addFx(k, x, y, z, a, size, col, life) {
    if (!G || G.headless || G.fx.length > 60) return;
    const rays = [];
    for (let i = 0; i < 8; i++) rays.push([i * TAU / 8 + rand(-0.25, 0.25), rand(0.6, 1.15)]);
    G.fx.push({ k, x, y, z, a, size, col, life, max: life, rays });
  }

  function noMp(f) {
    if (f.player && f.noMpT <= 0) {
      f.noMpT = 1; sfx('click');
      if (!G.headless) addText(f.x, f.y - 74, 'MP 唔夠', '#7fb2ff', 0.9, 0.8);
    }
  }

  const tryShoot = EB.tryShoot = function tryShoot(f) {
    if (G.meleeOnly) return false;
    if (f.cdS > 0 || locked(f) || (f.sk && f.sk.noAtk) || f.dashT > 0 || !f.def.shot || f.swing > 0 || busy(f) || f.st.noShot > 0) return false;
    if (!aligned(f)) return false;
    const isSnow = G.mode === 'snowball', isDodge = G.mode === 'dodgeball';
    const cost = (isSnow || isDodge) ? 0 : (f.def.shot.mp || 10) * f.mods.mpCost;
    if (f.mp < cost) { noMp(f); return false; }
    f.mp -= cost;
    const T = 0.33 * f.mods.shotTime * (f.skelBuffs.atkSpd || 1) * (f.st.slowAtk > 0 ? 1.5 : 1);
    f.shotT = T; f.shotMax = T; f.shotPend = T * (f.def.relFrac || 0.5); f.atkT = T + 0.1; if (!(f.st && f.st.noTurn > 0)) f.face = f.aim;
    const baseCd = isSnow ? 0.35 : isDodge ? 0.42 : f.def.shot.cd;
    f.cdS = T + baseCd * 0.6 * f.mods.shotDelay * (f.skelBuffs.atkSpd || 1);
    return true;
  };

  function spawnBurstBolt(f) {
    const s = f.def.shot; if (!s) return;
    const q = spawnProj(f, s, f.burstAim + rand(-0.04, 0.04));
    q.spdMul = f.mods.shotSpd;
    sfx('shoot', s.k);
  }

  function fireShot(f) {
    const isSnow = G.mode === 'snowball', isDodge = G.mode === 'dodgeball';
    let s = isSnow
      ? { k: 'snowball', dmg: 8, spd: 620, r: 10, life: 0.85, kb: 160, chill: 1 }
      : isDodge
      ? { k: 'dodgeball', dmg: 18, spd: 640, r: 14, life: 1.55, kb: 260, bounce: 2 }
      : f.def.shot;
    if (f.mods.shotSpd !== 1) s = Object.assign({}, s, { spd: s.spd * f.mods.shotSpd });
    f.recoil = 0.1;
    let shots = s.spread ? s.spread.map(o => f.aim + o) : [f.aim];
    if (f.skelBuffs.extraShot > 0) {
      for (let i = 1; i <= f.skelBuffs.extraShot; i++) {
        const off = i * 0.16;
        shots.push(f.aim - off, f.aim + off);
      }
    }
    let ghost = false;
    for (const e of f.mods.fx) {
      if (e.src !== 'wpn' || e.type !== 'rng' || Math.random() * 100 >= e.ch / 2) continue;
      if (e.id === 'ghost') ghost = true;
      if (e.id === 'triple') {
        shots.push(f.aim - 0.2, f.aim + 0.2);
        if (!G.headless) addText(f.x, f.y - 70, '三連射', '#fff6c8', 0.9, 0.7);
      }
    }
    if (s.burst && s.burst > 1 && !isSnow && !isDodge) {
      f.burstLeft = s.burst - 1;
      f.burstT = 0.085;
      f.burstAim = f.aim;
    }

    let td = null;
    if (s.prof === 'mine' || s.prof === 'arc') {
      const tg = f.ai ? f.ai.target : assistTarget(f, f.aim, 520);
      if (tg && !tg.dead) td = hyp(tg.x + tg.vx * 0.3 - f.x, tg.y + tg.vy * 0.3 - f.y);
    }
    for (const a of shots) {
      const q = spawnProj(f, s, a, isSnow ? { el: 'water' } : {});
      q.ghost = ghost;
      if (s.prof === 'mine') {
        const r = td ? clamp(td, 70, s.range) : s.range;
        q.x = f.x + Math.cos(a) * r; q.y = f.y + Math.sin(a) * r; q.vx = q.vy = 0; q.h = 4; clampToMap(q);
      }
      if (s.prof === 'arc') {
        q.arc = s.arc * f.arcSign;
        if (td) { q.range = clamp(td, 120, q.range); q.life = q.max = q.range / s.spd; }
      }
    }
    f.arcSign = -f.arcSign;
    addFx('muzzle', f.x + Math.cos(f.aim) * (f.r + 4), f.y + Math.sin(f.aim) * (f.r + 4), 18, f.aim, 22 + Math.min(s.r, 12) * 1.6, EL[f.def.el].c2, 0.1);
    sfx('shoot', s.k);
  }

  function clampToMap(q) { q.x = clamp(q.x, 20, G.map.w - 20); q.y = clamp(q.y, 20, G.map.h - 20); }

  const tryGuard = EB.tryGuard = function tryGuard(f) {
    if (f.guardT > 0 || f.grecT > 0 || f.backstepT > 0 || locked(f) || f.sk || f.swing > 0 || f.shotPend > 0 || f.magPend > 0 || f.bp < 6) return false;
    f.bp -= 6; f.bpWait = 0.4;
    const [gd, gr] = f.def.guard || [250, 60];
    f.guardT = (gd / 1000) * f.mods.guardDur;
    f.guardMax = Math.max(0.05, f.guardT);
    f.guardRecBase = (gr / 1000) * f.mods.guardRec;
    sfx('guard');
    if (G.mode === 'tut') EB.tutEvent('guard');
    return true;
  };

  function tryBackstep(f) {
    if (f.backstepT > 0 || f.cdD > 0 || locked(f) || f.sk || f.bp < 10) return false;
    f.bp -= 10; f.bpWait = 0.45;
    f.guardT = 0; f.grecT = 0;
    f.backstepT = 0.18; f.cdD = 0.55;
    f.bsx = -Math.cos(f.face); f.bsy = -Math.sin(f.face);
    f.inv = Math.max(f.inv, 0.14);
    sfx('backstep');
    if (!G.headless) addText(f.x, f.y - 62, '後撤', '#b8e8ff', 0.85, 0.55);
    return true;
  }

  const tryMagic = EB.tryMagic = function tryMagic(f) {
    if (G.meleeOnly) return false;
    const mg = f.mods.magic;
    if (!mg) {
      if (f.player && !G.headless && f.noMpT <= 0) { f.noMpT = 1; addText(f.x, f.y - 74, '冇魔法卡', '#c39bff', 0.9, 0.8); }
      return false;
    }
    if (f.cdG > 0 || locked(f) || f.sk || f.swing > 0 || busy(f) || f.st.noSkill > 0) return false;
    const cost = 40 * f.mods.mpCost;
    if (f.mp < cost) { noMp(f); return false; }
    f.mp -= cost * (f.mods.magRefund ? 0.5 : 1);
    const T = 0.45 * f.mods.magTime;
    f.magT = T; f.magMax = T; f.magPend = T * 0.55; f.atkT = T + 0.1; if (!(f.st && f.st.noTurn > 0)) f.face = f.aim;
    f.cdG = T + 2.2 * f.mods.magWait * f.mods.magDelay;
    sfx('skill');
    return true;
  };

  function castMagic(f) {
    const mg = f.mods.magic; if (!mg) return;
    const el = mg.el, a = f.aim, dmg = 23 * f.mods.mag;
    if (!G.headless) addText(f.x, f.y - 76, EL[el].name + '魔法', EL[el].c2, 1, 0.8);
    if (el === 'fire') { const q = spawnProj(f, { k: 'fireball', dmg, spd: 480, r: 15, life: 0.9, kb: 200 }, a, { el }); q.magic = true; q.boom = 70; }
    else if (el === 'water') { for (const o of [-0.25, 0, 0.25]) { const q = spawnProj(f, { k: 'bubble', dmg: dmg * 0.55, spd: 470, r: 13, life: 0.9, slow: 1.6 }, a + o, { el }); q.magic = true; } }
    else if (el === 'wind') { const q = spawnProj(f, { k: 'blade', dmg: dmg * 0.85, spd: 900, r: 14, life: 0.7, pierce: true, kb: 160 }, a, { el }); q.magic = true; }
    else {
      for (const t of G.fighters) if (enemy(f, t) && hyp(t.x - f.x, t.y - f.y) < 130 + t.r) damage(t, dmg, f, 'earth', { kb: 260, ka: Math.atan2(t.y - f.y, t.x - f.x), stun: 0.6, magic: true });
      addZone({ k: 'ring', x: f.x, y: f.y, r: 140, t: 0.45, max: 0.45, col: EL.earth.c2 });
      if (!G.headless) { sfx('boom'); G.shake = Math.max(G.shake, 6); }
    }
  }

  EB.tryScroll = function tryScroll(f, slotIdx) {
    if (!f || !f.player || f.dead || G.replay || G.mode === 'tut') return false;
    if (slotIdx < 0 || slotIdx > 2 || f.scrollCd[slotIdx] > 0) return false;
    const sid = EB.S.scrollEquip[slotIdx];
    const sc = SCROLLM[sid];
    if (!sc || !(EB.S.scrolls[sid] > 0)) {
      if (!G.headless) addText(f.x, f.y - 72, '冇卷軸', '#ffd34d', 0.85, 0.7);
      return false;
    }
    EB.S.scrolls[sid]--;
    EB.save();
    f.scrollCd[slotIdx] = sc.cd;
    sfx('scroll');
    if (!G.headless) addText(f.x, f.y - 78, sc.icon + sc.name, '#ffe38a', 1.05, 0.9);
    switch (sid) {
      case 'hp': heal(f, f.maxHp * 0.45, true); break;
      case 'mp': f.mp = Math.min(100, f.mp + 60); break;
      case 'shield': f.armor = Math.max(f.armor, 3.0); addZone({ k: 'ring', x: f.x, y: f.y, r: 65, t: 0.4, max: 0.4, col: '#9be0ff' }); break;
      case 'bp': f.bp = 100; f.st.haste = Math.max(f.st.haste || 0, 4.0); break;
      case 'rage': f.st.rage = Math.max(f.st.rage || 0, 5.0); addZone({ k: 'ring', x: f.x, y: f.y, r: 75, t: 0.4, max: 0.4, col: '#ff5a36' }); break;
      case 'cleanse': f.stun = f.frz = f.slow = 0; f.st.poison = f.st.reverse = f.st.confuse = f.st.root = f.st.noMelee = f.st.noShot = f.st.noSkill = f.st.defDn = f.st.noTurn = f.st.noArmor = f.st.sealWpn = f.st.slowAtk = f.st.noHeal = f.st.noDash = 0; heal(f, f.maxHp * 0.2, true); break;
      case 'blink': {
        const a = f.face;
        moveWithWalls(f, Math.cos(a) * 180, Math.sin(a) * 180);
        f.inv = Math.max(f.inv, 0.4);
        addZone({ k: 'ring', x: f.x, y: f.y, r: 60, t: 0.35, max: 0.35, col: '#b8ffd8' });
        break;
      }
      case 'bomb': {
        for (const t of G.fighters) if (enemy(f, t) && hyp(t.x - f.x, t.y - f.y) < 165 + t.r) {
          damage(t, 22, f, f.def.el, { kb: 320, ka: Math.atan2(t.y - f.y, t.x - f.x), stun: 1.0, skill: true });
        }
        addZone({ k: 'boom', x: f.x, y: f.y, r: 155, t: 0.45, max: 0.45, col: '#ffc04a' });
        if (!G.headless) sfx('boom');
        break;
      }
    }
    return true;
  };

  function spawnProj(f, s, ang, o = {}) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const p = {
      x: f.x + ca * (f.r + 4), y: f.y + sa * (f.r + 4),
      vx: ca * s.spd, vy: sa * s.spd, r: s.r, dmg: s.dmg, k: s.k,
      life: s.life, max: s.life, skill: !!s.skill,
      prof: s.prof || '', dir: ang, dist: 0, range: s.spd * s.life, arc: 0,
      steer: s.steer || 0, arm: s.arm || 0, ox: 0, oy: 0,
      owner: f, team: f.team, el: o.el !== undefined ? o.el : f.def.el,
      slow: s.slow || 0, frz: s.frz || 0, chill: s.chill || 0, stun: s.stun || 0,
      kb: s.kb || 90, pierce: !!s.pierce, bounce: s.bounce || G.map.ricochet || 0, hit: [], ang, spin: 0, h: s.h || 18,
    };
    p.ox = p.x; p.oy = p.y;
    G.projs.push(p);
    return p;
  }

  /* ---------- 傷害、防禦、KO ---------- */
  function damage(t, amt, src, el, o = {}) {
    if (t.dead || t.inv > 0 || t.downT > 0) return 0;
    const em = elemMul(el, t.def.el);
    let d = amt * em, critRoll = false;
    if (src) {
      d *= o.melee ? src.mods.mel : o.skill ? src.mods.skill : o.magic ? 1 : src.mods.shot;
      if ((o.melee || o.shot) && src.st && src.st.sealWpn > 0) d *= 0.75;
      d *= (src.skelBuffs.pow || 1);
      if (src.st && src.st.rage > 0) d *= 1.35;
      if (o.melee && !o.reflect) {
        for (const e of src.mods.fx) if (e.src === 'wpn' && (e.id === 'ignoreDef' || e.id === 'knock') && Math.random() * 100 < e.ch / 2) o[e.id] = true;
      }
      const critCh = (src.mods.critCh || 0) + (G.mode === 'lucky3' ? 0.25 : 0);
      if ((o.melee || o.shot) && critCh > 0 && Math.random() < critCh) critRoll = true;
      if (critRoll) d *= 1.35;
      if ((critRoll || o.ignoreDef) && src.mods.critFlat > 0) d += src.mods.critFlat * 0.25;
      if (!src.player && !src.def.mon) d *= (src.ai && src.ai.diff ? src.ai.diff.dmg : G.diff.dmg);
      if (src.def.mon && src.def.mon !== 'dummy') d *= G.monDmg || 1;
    }

    if (t.guardT > 0 && (o.melee || o.shot || o.magic) && !o.ignoreDef) {
      const ka0 = o.ka !== undefined ? o.ka : (src ? Math.atan2(t.y - src.y, t.x - src.x) : 0);
      if (Math.abs(angDiff(t.face, ka0 + Math.PI)) < 1.21) {
        t.kx += Math.cos(ka0) * 70 * t.mods.guardKb; t.ky += Math.sin(ka0) * 70 * t.mods.guardKb;
        if (!G.headless) {
          addText(t.x, t.y - 60, '防禦', '#9be0ff', 1, 0.7);
          addFx('guard', t.x + Math.cos(t.face) * 16, t.y + Math.sin(t.face) * 10, 24, t.face, 46, '#9be0ff', 0.22);
          sfx('block');
        }
        if (src && o.melee) src.hs = Math.max(src.hs, 0.08);
        return 0;
      }
    }

    const armSealed = t.st && t.st.noArmor > 0;
    if (!o.ignoreDef && !armSealed) d *= o.melee ? t.mods.takenMel : t.mods.takenRng;
    if (t.guardT > 0 || t.grecT > 0) d *= t.mods.guardDmg;
    if (t.st.defDn > 0) d *= 1.5;
    const crit = !!o.ignoreDef || critRoll;
    if (t.armor > 0 && !o.ignoreDef && !armSealed) d *= 0.55;
    if (G.mode === 'soccer' || G.mode === 'hockey') d *= 0.55;
    d = Math.max(1, Math.round(d));
    t.hp -= d; t.flash = 0.12;

    if (src && src !== t) {
      t.lastHit = src; t.lastHitT = G.t;
      src.sp = Math.min(100, src.sp + d * 0.55 * (G.mode === 'lucky3' ? 1.5 : 1) * src.mods.sp);
      src.dmgDone += d;
    }
    if (!t.def.mon) t.sp = Math.min(100, t.sp + d * 0.3 * t.mods.sp);
    if (o.kb) {
      const k = o.kb * (t.def.heavy ? 0.3 : 1) * (t.armor > 0 ? 0.4 : 1) * (src ? src.mods.kbDeal : 1) * t.mods.kbTaken * (o.knock ? 2.5 : 1);
      t.kx += Math.cos(o.ka) * k; t.ky += Math.sin(o.ka) * k;
    }
    if (o.slow) t.slow = Math.max(t.slow, o.slow);
    const tk = t.mods.ccTaken;
    if (o.stun && !t.def.boss) t.stun = Math.max(t.stun, o.stun * tk);
    if (o.frz && !t.def.boss) { if (t.frz <= 0) sfx('freeze'); t.frz = Math.max(t.frz, o.frz * tk); }
    if (o.chill && !t.def.boss) {
      t.chill = (t.chill || 0) + 1;
      if (t.chill >= 2) {
        t.chill = 0; t.frz = Math.max(t.frz, 1.5 * tk);
        t.kx += Math.cos(o.ka || 0) * 300; t.ky += Math.sin(o.ka || 0) * 300;
        sfx('freeze');
        if (!G.headless) addText(t.x, t.y - 76, '冰封！', '#bfe8ff', 1.15, 0.8);
      }
    }
    if (src && src !== t && !o.reflect) { cardProcHit(src, t, o); cardProcHurt(t, src, d); }

    const ka = o.ka !== undefined ? o.ka : (src ? Math.atan2(t.y - src.y, t.x - src.x) : 0);
    const hsT = o.melee ? (o.fin ? 0.12 : 0.065) : o.skill ? 0.035 : 0.03;
    t.hs = Math.max(t.hs, hsT); if (o.melee && src) src.hs = Math.max(src.hs, hsT);
    t.hurt = 0.24; t.hurtA = ka;
    if (o.launch && t.z <= 0 && !t.def.heavy && !t.def.fly && t.frz <= 0) {
      t.vz = o.launch; t.z = 0.01; t.pendHit = 0;
      t.sk = t.sk && t.sk.id === 'spin' ? null : t.sk;
      t.skSpd = t.sk ? t.skSpd : 1;
    }

    if (!G.headless) {
      const s = t.r / 18, hx = t.x - Math.cos(ka) * t.r * 0.5, hy = t.y - Math.sin(ka) * t.r * 0.3, hz = (24 + (t.z || 0)) * s;
      if (crit) addText(t.x, t.y - 70 * s - (t.z || 0), '破防', '#ff5a7a', 1.1, 0.7);
      if (o.knock) addText(t.x, t.y - 82 * s - (t.z || 0), '擊退', '#ffd34d', 1, 0.7);
      addText(t.x + rand(-8, 8), t.y - 46 * s - (t.z || 0), String(d) + (o.fin || crit ? '!' : ''), em > 1 ? '#ffb020' : em < 1 ? '#a9b8d8' : '#ffffff', o.fin ? 1.6 : em > 1 ? 1.35 : em < 1 ? 0.85 : 1);
      const c = el ? EL[el].c2 : '#ffffff';
      addFx('spark', hx, hy, hz, ka, o.fin ? 74 : o.melee ? 46 : 32, c, o.fin ? 0.3 : 0.2);
      if (o.melee) addFx('slash', t.x, t.y, hz, ka + Math.PI / 2 + rand(-0.5, 0.5), o.fin ? 70 : 48, c, 0.16);
      if (o.fin) addFx('ring2', t.x, t.y, 4, ka, 90, c, 0.35);
      for (let i = 0; i < (o.melee ? 9 : 5) * G.q; i++) {
        const a = ka + rand(-0.9, 0.9), v = rand(120, 320);
        part(hx, hy, hz, Math.cos(a) * v, Math.sin(a) * v * 0.7, rand(40, 200), rand(0.2, 0.45), rand(4, 8), c, true);
      }
      sfx(o.fin ? 'fin' : em > 1 ? 'crit' : o.melee ? 'hit' : 'hit2');
      const me = t.player || (src && src.player);
      if (me) {
        const k = o.fin ? 9 : o.melee ? 5 : 2.5;
        G.ckx += Math.cos(ka) * k; G.cky += Math.sin(ka) * k;
        G.shake = Math.max(G.shake, t.player ? (o.fin ? 10 : 6) : (o.fin ? 6 : 2.5));
        if (o.fin) { G.hs = Math.max(G.hs, 0.06); G.flashT = Math.max(G.flashT, 0.1); G.zoomP = Math.max(G.zoomP, 0.06); }
        if (t.player) try { if (navigator.vibrate) navigator.vibrate(o.fin ? 40 : 15); } catch (e) {}
      }
    }
    if (t.def.mon === 'dummy') { t.hp = t.maxHp; if (G.mode === 'tut') EB.tutEvent(o.melee ? 'mhit' : o.skill ? 'shit' : 'phit', t); return d; }
    if (t.hp <= 0) ko(t, src);
    return d;
  }

  function cardProcHit(src, t, o) {
    for (const e of src.mods.fx) {
      if (!EB.ATK_FX.includes(e.id)) continue;
      if (e.src === 'wpn' ? !((o.melee && e.type === 'mel') || (o.shot && e.type === 'rng')) : e.src === 'mag' ? !o.magic : true) continue;
      if (Math.random() * 100 < e.ch / 2) applyStatus(t, e.id, e.v, src);
    }
  }
  function cardProcHurt(t, src, d) {
    for (const e of t.mods.fx) {
      const armorFx = e.src === 'arm';
      if (!armorFx && e.id !== 'reflect') continue;
      if (Math.random() * 100 >= e.ch / 2) continue;
      if (e.id === 'reflect') { if (!src.dead) damage(src, d * e.v / 100, t, null, { reflect: true }); if (!G.headless) addText(t.x, t.y - 80, '反彈', '#ffd34d', 0.9, 0.7); }
      else if (e.id === 'barrier') { t.st.barrier = e.v; t.inv = Math.max(t.inv, e.v); if (!G.headless) addText(t.x, t.y - 80, '保護膜', '#9be0ff', 0.9, 0.8); }
      else if (e.id === 'cloak' || e.id === 'haste') { t.st[e.id] = e.v; if (!G.headless) addText(t.x, t.y - 80, EB.FXD[e.id][0], '#c8f0ff', 0.9, 0.8); }
      else if (e.id === 'attract') {
        for (const foe of G.fighters) if (enemy(t, foe) && hyp(foe.x - t.x, foe.y - t.y) < 180) {
          const pa = Math.atan2(t.y - foe.y, t.x - foe.x);
          foe.kx += Math.cos(pa) * 260; foe.ky += Math.sin(pa) * 260;
        }
        addZone({ k: 'ring', x: t.x, y: t.y, r: 160, t: 0.35, max: 0.35, col: '#9be0ff' });
        if (!G.headless) addText(t.x, t.y - 80, '吸引之盾', '#9be0ff', 0.9, 0.8);
      } else if (e.id === 'evilEye') {
        t.st.evilEye = Math.max(t.st.evilEye || 0, e.v);
        for (const foe of G.fighters) if (enemy(t, foe) && foe.st && foe.st.cloak > 0) foe.st.cloak = 0;
        if (!G.headless) addText(t.x, t.y - 80, '惡魔之眼', '#ff9ae8', 0.9, 0.8);
      } else if (EB.ATK_FX.includes(e.id) && !src.dead) applyStatus(src, e.id, e.v, t);
    }
  }
  function applyStatus(t, id, v, src) {
    if (G.noDebuff || t.dead || (t.def.boss && ['root', 'reverse', 'noTurn', 'confuse', 'noMelee', 'noShot', 'noSkill', 'noArmor', 'sealWpn', 'noDash'].includes(id))) return;
    t.st[id] = Math.max(t.st[id] || 0, id === 'poison' ? 3 : v / 2);
    if (id === 'poison') { t.poisonDps = v; t.poisonSrc = src; }
    if (!G.headless) addText(t.x, t.y - 84, EB.FXD[id][0], '#e0b0ff', 0.85, 0.9);
  }
  function heal(f, amt, show) {
    if (f.dead || (f.st && f.st.noHeal > 0)) return;
    const before = f.hp;
    f.hp = Math.min(f.maxHp, f.hp + amt);
    const got = f.hp - before;
    if (G.headless || got <= 0) return;
    G.healAcc[f.id] = (G.healAcc[f.id] || 0) + got;
    if (show || G.healAcc[f.id] >= 12) { addText(f.x, f.y - 50, '+' + Math.round(G.healAcc[f.id]), '#5dff9a', 1); G.healAcc[f.id] = 0; }
  }

  function ko(t, src) {
    t.hp = 0; t.dead = true; t.deaths++; t.sk = null; t.skSpd = 1; t.dashT = 0; t.backstepT = 0;
    t.vx = t.vy = t.kx = t.ky = 0; t.stun = t.frz = t.slow = t.chill = 0;
    t.dieA = src && src !== t ? Math.atan2(t.y - src.y, t.x - src.x) : rand(0, TAU);
    t.dieX = t.x; t.dieY = t.y; t.dieZ = t.z || 0; t.dieT = 0.8;
    t.z = t.vz = t.downT = t.hs = t.pendHit = 0;

    let killer = (src && src !== t && src.team !== t.team) ? src : null;
    if (!killer && t.lastHit && G.t - t.lastHitT < 5 && t.lastHit.team !== t.team) killer = t.lastHit;
    if (killer) {
      killer.kills++; killer.sp = Math.min(100, killer.sp + 25);
      if (killer.skelBuffs && killer.skelBuffs.vamp > 0) heal(killer, killer.skelBuffs.vamp);
    }

    if (!G.headless) {
      for (let i = 0; i < 20 * G.q; i++) part(t.x, t.y, rand(10, 30), rand(-260, 260), rand(-260, 260), rand(100, 300), rand(0.4, 0.9), rand(5, 11), pick([EL[t.def.el || 'fire'].c, EL[t.def.el || 'fire'].c2, '#ffffff']), true);
      sfx('ko');
      addFx('ring2', t.x, t.y, 4, 0, t.def.boss ? 260 : 130, '#ffffff', 0.45);
      addFx('spark', t.x, t.y, 26, t.dieA, 110, EL[t.def.el || 'fire'].c2, 0.4);
      if (killer && killer.player && !t.def.mon) banner('KO！');
      if (t.player) G.shake = 12;
      if (!t.def.mon && (t.player || (killer && killer.player))) { G.slowT = Math.max(G.slowT, 0.5); G.hs = Math.max(G.hs, 0.1); G.flashT = 0.14; G.zoomP = Math.max(G.zoomP, 0.09); }
      if (t.def.boss) { G.slowT = 0.8; G.flashT = 0.2; G.shake = 14; }
    }

    if (t.def.mon) {
      t.gone = 0.5;
      G.monKills++;
      G.coinsGot += t.def.coin || 2;
      if (G.mode === 'skel_surv') {
        const xpVal = t.def.boss ? 45 : t.def.heavy ? 18 : 8;
        G.orbs.push({ x: t.x, y: t.y, v: xpVal, t: 0, life: 25 });
      }
      if (!t.def.boss && Math.random() < 0.1) addPickup('heart', t.x, t.y, 12);
      if (t.def.boss) { addPickup('heart', t.x - 30, t.y, 15); addPickup('sp', t.x + 30, t.y, 15); if (!G.headless) banner('打低首領！'); }
      return;
    }

    addFeed(killer, t);
    if ((G.mode === 'team' || G.mode === 'assault' || G.mode === 'snowball' || G.mode === 'dodgeball') && killer) {
      G.score[killer.team]++;
      if (G.score[killer.team] >= (G.mdef.goal || 12)) { endMatch('goal'); return; }
    } else if (G.mode === 'crystal') {
      dropCrystal(t.x, t.y, 2, false);
    } else if (G.mode === 'lucky3' && killer && killer.kills >= (G.mdef.goal || 3)) {
      endMatch('goal'); return;
    } else if (G.mode === 'king') {
      if (t.isKing) {
        const winTeam = 1 - t.team;
        G.score[winTeam]++;
        if (!G.headless) banner('擊倒王者！');
        t.isKing = false;
        const cand = G.fighters.find(o => o !== t && o.team === t.team && !o.dead);
        if (cand) { cand.isKing = true; cand.maxHp = Math.round(cand.def.hp * 1.8); cand.hp = Math.min(cand.maxHp, cand.hp + cand.maxHp * 0.4); }
        else t.willBeKing = true;
        if (G.score[winTeam] >= 3) { endMatch('goal'); return; }
      }
    } else if (G.mode === 'duel') {
      const winTeam = 1 - t.team;
      G.rounds[winTeam]++;
      G.score[0] = G.rounds[0]; G.score[1] = G.rounds[1];
      if (!G.headless) banner(`第 ${G.roundNo} 回合勝！`);
      if (G.rounds[winTeam] >= 2) { endMatch('goal'); return; }
      G.roundNo++;
      G.roundT = 1.7;
      return;
    }

    if (G.mode === 'surv' || G.mode.startsWith('quest_')) {
      if (t.player) {
        t.lives--;
        if (t.lives <= 0) { t.resp = 0; endMatch('dead'); return; }
        t.resp = 3.5;
      } else t.resp = 6.5;
    } else if (G.mode === 'skel_surv' || G.mode === 'tower') {
      if (t.player) { t.resp = 0; endMatch('dead'); return; }
    } else {
      t.resp = (G.mode === 'soccer' || G.mode === 'hockey') ? 2.5 : 3;
    }
  }

  function resetDuelRound() {
    G.projs.length = 0; G.zones.length = 0;
    G.fighters.forEach(f => {
      const p = teamSpawn(f.team, 0, 1);
      f.x = p.x; f.y = p.y; f.vx = f.vy = f.kx = f.ky = 0;
      f.face = f.aim = f.team === 0 ? 0 : Math.PI;
      f.dead = false; f.hp = f.maxHp; f.mp = 100; f.bp = 100; f.inv = 1.0;
      f.z = f.vz = f.downT = f.hs = f.pendHit = f.dieT = f.stun = f.frz = f.slow = f.chill = 0;
      f.st = {}; f.sk = null; f.skSpd = 1;
    });
    if (!G.headless) { G.cd = 1.6; G.lastCount = 1; banner(`第 ${G.roundNo} 回合`); }
  }

  function respawn(f) {
    let p;
    if (G.mode === 'ffa' || G.mode === 'lucky3') {
      const pts = ffaSpawns(6); let best = pts[0], bd = -1;
      for (const q of pts) {
        let md = 1e9;
        for (const o of G.fighters) if (o !== f && !o.dead) md = Math.min(md, hyp(o.x - q.x, o.y - q.y));
        if (md > bd) { bd = md; best = q; }
      }
      p = best;
    } else if (['team', 'king', 'symbol', 'assault', 'snowball', 'dodgeball', 'crystal'].includes(G.mode)) {
      p = teamSpawn(f.team, f.slot || randi(0, 2), 3);
    } else if (G.mode === 'soccer' || G.mode === 'hockey') {
      p = soccerHome(f);
    } else if (G.mode === 'race') {
      const w = G.map.waypoints[f.wp]; p = safeSpot(w.x, w.y);
    } else {
      const al = G.fighters.find(o => o !== f && !o.dead && o.team === f.team);
      p = al ? safeSpot(al.x + rand(-40, 40), al.y + rand(-40, 40)) : safeSpot(G.map.w / 2, G.map.h / 2);
    }
    f.x = p.x; f.y = p.y; resolveStatic(f);
    if (f.willBeKing) { f.isKing = true; f.willBeKing = false; f.maxHp = Math.round(f.def.hp * 1.8); }
    f.dead = false; f.hp = f.maxHp; f.inv = 1.6; f.sp *= 0.5; f.spawnT = 0.5;
    f.lastHit = null; f.z = f.vz = f.downT = f.hs = f.pendHit = f.dieT = f.chill = 0;
    f.st = {}; f.mp = f.bp = 100; f.shotPend = f.magPend = f.guardT = f.grecT = f.backstepT = 0;
    if (!G.headless) for (let i = 0; i < 14 * G.q; i++) part(f.x + rand(-16, 16), f.y + rand(-8, 8), rand(0, 10), 0, 0, rand(80, 200), rand(0.5, 0.9), rand(4, 8), EL[f.def.el].c2, true, 0);
  }

  function addFeed(k, t) {
    if (G.headless) return;
    const n = k ? `${k.name} ➜ ${t.name}` : `${t.name} 倒下`;
    G.feed.unshift({ n, t: 4, me: (k && k.player) || t.player });
    if (G.feed.length > 4) G.feed.length = 4;
    if (EB.HUD) EB.HUD.feedDirty = true;
  }

  /* ---------- 12 種角色特殊技能 ---------- */
  const trySkill = EB.trySkill = function trySkill(f) {
    if (f.sp < 100 || locked(f) || f.sk || f.dead || f.dashT > 0 || f.swing > 0 || busy(f) || f.st.noSkill > 0) return false;
    const needAim = ['lance', 'dash', 'tornado', 'spikes', 'inferno_cleave', 'gale_barrage', 'aegis_charge'];
    if (needAim.includes(f.def.sk.id) && !aligned(f)) return false;
    f.sp = 0; f.atkT = 0.45; if (!(f.st && f.st.noTurn > 0)) f.face = f.aim;
    sfx('skill');
    const id = f.def.sk.id, a = f.aim, ca = Math.cos(a), sa = Math.sin(a);
    if (f.player && !G.headless) { G.cutin = { t: 0.78, max: 0.78, f, name: f.def.sk.name }; G.slowT = Math.max(G.slowT, 0.3); }
    if (!G.headless) {
      if (!f.player) addText(f.x, f.y - 70, f.def.sk.name, EL[f.def.el].c2, 1.1, 1.2);
      for (let i = 0; i < 16 * G.q; i++) { const aa = rand(0, TAU); part(f.x + Math.cos(aa) * 26, f.y + Math.sin(aa) * 14, rand(0, 30), Math.cos(aa) * 80, Math.sin(aa) * 50, rand(60, 160), 0.6, rand(5, 9), EL[f.def.el].c2, true, 0); }
    }
    switch (id) {
      case 'spin': f.sk = { id, t: 1.5, tick: 0 }; f.skSpd = 1.15; break;
      case 'meteor': {
        let dd = 230;
        const tg = f.ai ? f.ai.target : assistTarget(f, a, 420);
        if (tg && !tg.dead) dd = clamp(hyp(tg.x - f.x, tg.y - f.y), 80, 380);
        const tx = f.x + ca * dd, ty = f.y + sa * dd;
        for (let i = 0; i < 7; i++) {
          const rr = i === 0 ? 0 : rand(30, 95), aa = rand(0, TAU);
          addZone({ k: 'meteor', x: clamp(tx + Math.cos(aa) * rr, 20, G.map.w - 20), y: clamp(ty + Math.sin(aa) * rr, 20, G.map.h - 20), r: 62, delay: 0.55 + i * 0.12, max: 0.55 + i * 0.12, owner: f, dmg: 22 });
        }
        break;
      }
      case 'inferno_cleave': f.sk = { id, t: 0.52, waves: 3, tick: 0, dir: a }; break;
      case 'heal': addZone({ k: 'heal', x: f.x, y: f.y, r: 125, t: 4.5, max: 4.5, owner: f, tick: 0 }); heal(f, 25, true); sfx('heal'); break;
      case 'lance': spawnProj(f, { k: 'lance', skill: true, dmg: 32, spd: 950, r: 16, life: 0.75, frz: 1.3, pierce: true, kb: 160 }, a); break;
      case 'cryo_nova': {
        for (const t of G.fighters) if (enemy(f, t) && hyp(t.x - f.x, t.y - f.y) < 175 + t.r) damage(t, 24, f, 'water', { kb: 220, ka: Math.atan2(t.y - f.y, t.x - f.x), frz: 1.5, skill: true });
        addZone({ k: 'ring', x: f.x, y: f.y, r: 175, t: 0.5, max: 0.5, col: '#9be0ff' });
        sfx('freeze');
        break;
      }
      case 'dash': f.sk = { id, t: 0.26, hit: [], dx: ca, dy: sa, lockMove: true, noAtk: true }; f.inv = Math.max(f.inv, 0.32); break;
      case 'tornado': addZone({ k: 'tornado', x: f.x + ca * 40, y: f.y + sa * 40, vx: ca * 150, vy: sa * 150, r: 95, t: 2.8, max: 2.8, owner: f, tick: 0 }); break;
      case 'gale_barrage': {
        f.kx -= ca * 240; f.ky -= sa * 240; f.inv = Math.max(f.inv, 0.28);
        for (let i = -3; i <= 3; i++) spawnProj(f, { k: 'blade', skill: true, dmg: 11, spd: 780, r: 10, life: 0.7, kb: 120 }, a + i * 0.16);
        break;
      }
      case 'quake': f.sk = { id, t: 0.34, lockMove: true, noAtk: true }; f.armor = 2.6; break;
      case 'spikes':
        for (let i = 1; i <= 9; i++) {
          const px = f.x + ca * i * 42, py = f.y + sa * i * 42;
          if (pointBlocked(px, py, 6)) break;
          addZone({ k: 'spike', x: px, y: py, r: 40, delay: 0.05 * i, max: 0.05 * i, owner: f, dmg: 19, launch: 430 });
        }
        break;
      case 'aegis_charge': {
        for (const al of G.fighters) if (!al.dead && al.team === f.team && hyp(al.x - f.x, al.y - f.y) < 180) al.armor = Math.max(al.armor, 3.0);
        f.sk = { id, t: 0.3, hit: [], dx: ca, dy: sa, lockMove: true, noAtk: true };
        break;
      }
    }
    if (G.mode === 'tut') EB.tutEvent('skill');
    return true;
  };

  function assistTarget(f, a, maxD) {
    let best = null, bs = 1e9;
    for (const t of G.fighters) {
      if (!enemy(f, t)) continue;
      const d = hyp(t.x - f.x, t.y - f.y); if (d > maxD) continue;
      const ad = Math.abs(angDiff(a, Math.atan2(t.y - f.y, t.x - f.x))); if (ad > 0.8) continue;
      if (ad * 300 + d < bs) { bs = ad * 300 + d; best = t; }
    }
    return best;
  }

  function skillTick(f, dt) {
    const s = f.sk; s.t -= dt;
    switch (s.id) {
      case 'spin':
        s.tick -= dt;
        if (s.tick <= 0) {
          s.tick = 0.15;
          for (const t of G.fighters) if (enemy(f, t) && hyp(t.x - f.x, t.y - f.y) < 88 + t.r) damage(t, 6, f, 'fire', { kb: 110, ka: Math.atan2(t.y - f.y, t.x - f.x), skill: true });
          if (G.ball && hyp(G.ball.x - f.x, G.ball.y - f.y) < 90) { const a = Math.atan2(G.ball.y - f.y, G.ball.x - f.x); G.ball.vx += Math.cos(a) * 160; G.ball.vy += Math.sin(a) * 160; }
        }
        if (!G.headless) for (let i = 0; i < 3 * G.q; i++) { const a = EB.NOW * 14 + i * 2.1; part(f.x + Math.cos(a) * 70, f.y + Math.sin(a) * 40, rand(8, 30), Math.cos(a + 1.6) * 120, Math.sin(a + 1.6) * 80, 40, 0.35, rand(7, 12), pick(['#ff5a36', '#ffc04a', '#ff8a3a']), true); }
        break;
      case 'inferno_cleave':
        s.tick -= dt;
        if (s.tick <= 0 && s.waves > 0) {
          s.tick = 0.16; s.waves--;
          for (const off of [-0.25, 0, 0.25]) spawnProj(f, { k: 'flame_wave', skill: true, dmg: 9, spd: 650, r: 13, life: 0.52, pierce: true, kb: 150 }, s.dir + off);
          sfx('shoot', 'flame_wave');
        }
        break;
      case 'dash':
      case 'aegis_charge': {
        const sp = s.id === 'dash' ? 1350 : 980, mvx = s.dx * sp * dt, mvy = s.dy * sp * dt;
        const ox = f.x, oy = f.y;
        const hit = moveWithWalls(f, mvx, mvy);
        const moved = hyp(f.x - ox, f.y - oy);
        f.vx = f.vy = 0; f.face = Math.atan2(s.dy, s.dx);
        for (const t of G.fighters) {
          if (!enemy(f, t) || s.hit.includes(t.id)) continue;
          if (hyp(t.x - f.x, t.y - f.y) < t.r + f.r + 26) {
            s.hit.push(t.id);
            if (s.id === 'dash') damage(t, 26, f, 'wind', { kb: 300, ka: Math.atan2(s.dy, s.dx) + (Math.random() < 0.5 ? 1.2 : -1.2), skill: true });
            else damage(t, 22, f, 'earth', { kb: 360, ka: Math.atan2(s.dy, s.dx), stun: 0.8, skill: true });
          }
        }
        if (G.ball && hyp(G.ball.x - f.x, G.ball.y - f.y) < f.r + G.ball.r + 20) { G.ball.vx = s.dx * 900; G.ball.vy = s.dy * 900; G.ball.last = f; sfx(G.ball.puck ? 'puck' : 'kick'); }
        if (!G.headless) for (let i = 0; i < 4 * G.q; i++) part(f.x + rand(-12, 12), f.y + rand(-8, 8), rand(6, 30), -s.dx * 80, -s.dy * 80, 0, 0.4, rand(6, 11), pick([EL[f.def.el].c2, EL[f.def.el].c, '#ffffff']), true, 0);
        if (hit && moved < sp * dt * 0.5) s.t = 0; // GAME-02
        break;
      }
      case 'quake':
        if (s.t <= 0) {
          for (const t of G.fighters) if (enemy(f, t) && hyp(t.x - f.x, t.y - f.y) < 160 + t.r) damage(t, 20, f, 'earth', { kb: 300, ka: Math.atan2(t.y - f.y, t.x - f.x), stun: 1.1, skill: true });
          if (G.ball && hyp(G.ball.x - f.x, G.ball.y - f.y) < 170) { const a = Math.atan2(G.ball.y - f.y, G.ball.x - f.x); G.ball.vx += Math.cos(a) * 600; G.ball.vy += Math.sin(a) * 600; }
          addZone({ k: 'ring', x: f.x, y: f.y, r: 170, t: 0.5, max: 0.5, col: '#e0a050' });
          if (!G.headless) { G.shake = Math.max(G.shake, 10); sfx('boom'); for (let i = 0; i < 26 * G.q; i++) { const a = rand(0, TAU), rr = rand(20, 160); part(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr * 0.9, 0, 0, 0, rand(120, 320), rand(0.4, 0.8), rand(5, 10), pick(['#8a5a2b', '#d0943f', '#5a3a12']), false, 1); } }
        }
        break;
    }
    if (s.t <= 0 && f.sk === s) { f.sk = null; f.skSpd = 1; }
  }

  /* ---------- 飛彈更新 ---------- */
  function updateProjs(dt) {
    const M = G.map;
    for (const p of G.projs) {
      p.life -= dt; p.spin += dt * 12;
      if (p.prof === 'steer') {
        let best = null, bd = 1e9;
        for (const t of G.fighters) {
          if (t.dead || t.team === p.team || (t.st && t.st.cloak > 0)) continue;
          const d = hyp(t.x - p.x, t.y - p.y), ad = Math.abs(angDiff(p.dir, Math.atan2(t.y - p.y, t.x - p.x)));
          if (ad < 1.4 && d < bd) { bd = d; best = t; }
        }
        if (best) {
          const w = Math.atan2(best.y - p.y, best.x - p.x), r = p.steer * dt;
          p.dir += clamp(angDiff(p.dir, w), -r, r);
          const v = hyp(p.vx, p.vy); p.vx = Math.cos(p.dir) * v; p.vy = Math.sin(p.dir) * v;
        }
      }
      if (p.prof === 'mine' && p.max - p.life < p.arm) continue;
      const sp = p.prof === 'mine' ? 0 : hyp(p.vx, p.vy);
      const steps = Math.max(1, Math.ceil(sp * dt / Math.max(6, p.r)));
      for (let s = 0; s < steps && p.life > 0; s++) {
        if (p.prof === 'arc') {
          const v = p.range / p.max; p.dist += v * dt / steps;
          const off = Math.sin(Math.PI * Math.min(1, p.dist / p.range)) * p.arc;
          const nx = p.ox + Math.cos(p.dir) * p.dist - Math.sin(p.dir) * off;
          const ny = p.oy + Math.sin(p.dir) * p.dist + Math.cos(p.dir) * off;
          p.vx = (nx - p.x) / (dt / steps); p.vy = (ny - p.y) / (dt / steps); p.x = nx; p.y = ny;
        } else if (p.prof !== 'mine') {
          p.x += p.vx * dt / steps; p.y += p.vy * dt / steps;
        }
        if (p.bounce > 0 && p.k !== 'lance' && p.prof !== 'mine' && p.prof !== 'arc') {
          let bnc = false;
          if (p.x < p.r && p.vx < 0) { p.vx = -p.vx; p.x = p.r; bnc = true; }
          else if (p.x > M.w - p.r && p.vx > 0) { p.vx = -p.vx; p.x = M.w - p.r; bnc = true; }
          if (p.y < p.r && p.vy < 0) { p.vy = -p.vy; p.y = p.r; bnc = true; }
          else if (p.y > M.h - p.r && p.vy > 0) { p.vy = -p.vy; p.y = M.h - p.r; bnc = true; }
          if (bnc) { p.bounce--; p.dir = p.ang = Math.atan2(p.vy, p.vx); }
        }
        if (p.x < -20 || p.y < -20 || p.x > M.w + 20 || p.y > M.h + 20) { p.life = 0; break; }
        if (p.k !== 'lance' && !p.ghost && p.prof !== 'mine') {
          let hitO = null;
          for (const o of M.obs) {
            if (o.low) continue;
            if (o.w != null) {
              if (Math.abs(p.x - o.x) < o.w / 2 + p.r * 0.5 && Math.abs(p.y - o.y) < o.h / 2 + p.r * 0.5) { hitO = o; break; }
            } else if (hyp(p.x - o.x, p.y - o.y) < o.r + p.r * 0.6) { hitO = o; break; }
          }
          if (hitO) {
            if (p.bounce > 0 && p.prof !== 'arc') {
              if (hitO.w != null) {
                const dx = p.x - hitO.x, dy = p.y - hitO.y;
                if (Math.abs(dx) / (hitO.w / 2 + 1) > Math.abs(dy) / (hitO.h / 2 + 1)) {
                  p.vx = -p.vx; p.x = hitO.x + Math.sign(dx || 1) * (hitO.w / 2 + p.r * 0.6);
                } else {
                  p.vy = -p.vy; p.y = hitO.y + Math.sign(dy || 1) * (hitO.h / 2 + p.r * 0.6);
                }
              } else {
                const dx = p.x - hitO.x, dy = p.y - hitO.y, d = hyp(dx, dy) || 1;
                const nx = dx / d, ny = dy / d, dot = p.vx * nx + p.vy * ny;
                if (dot < 0) { p.vx -= 2 * dot * nx; p.vy -= 2 * dot * ny; }
                p.x = hitO.x + nx * (hitO.r + p.r * 0.7); p.y = hitO.y + ny * (hitO.r + p.r * 0.7);
              }
              p.bounce--; p.dir = p.ang = Math.atan2(p.vy, p.vx);
              if (!G.headless) part(p.x, p.y, p.h, 0, 0, 40, 0.2, 4, '#ffffff', true);
            } else { p.life = 0; projPop(p); break; }
          }
        }
        for (const t of G.fighters) {
          if (t.dead || t.team === p.team || p.hit.includes(t.id)) continue;
          if (t.def.fly && p.h < 10) continue;
          if (hyp(t.x - p.x, t.y - p.y) < t.r + p.r) {
            p.hit.push(t.id);
            damage(t, p.dmg, p.owner, p.el, {
              kb: p.kb, ka: p.prof === 'mine' ? Math.atan2(t.y - p.y, t.x - p.x) : Math.atan2(p.vy, p.vx),
              slow: p.slow, frz: p.frz, chill: p.chill, stun: p.stun,
              skill: p.skill, magic: p.magic, shot: !p.skill && !p.magic,
            });
            if (!p.pierce) { p.life = 0; projPop(p); break; }
          }
        }
        if (p.life > 0 && sp > 0 && G.ball && hyp(G.ball.x - p.x, G.ball.y - p.y) < G.ball.r + p.r && !p.hit.includes('ball')) {
          p.hit.push('ball');
          const k = p.k === 'lance' ? 520 : p.k === 'rock' ? 380 : 260;
          G.ball.vx += p.vx / sp * k; G.ball.vy += p.vy / sp * k; G.ball.last = p.owner;
          if (!p.pierce) { p.life = 0; projPop(p); }
        }
      }
      if (!G.headless && p.life > 0 && Math.random() < 0.7 * G.q) {
        const c = p.el ? EL[p.el].c2 : '#c39bff';
        part(p.x, p.y, p.h, rand(-20, 20), rand(-20, 20), 0, 0.25, p.r * 0.8, c, true, 0);
      }
    }
    for (const p of G.projs) if (p.life <= 0 && p.boom && !p.boomed) projPop(p);
    G.projs = G.projs.filter(p => p.life > 0);
  }

  function projPop(p) {
    if (p.boom && !p.boomed) {
      p.boomed = true;
      for (const t of G.fighters) if (!t.dead && t.team !== p.team && !p.hit.includes(t.id) && hyp(t.x - p.x, t.y - p.y) < p.boom + t.r) damage(t, p.dmg * 0.7, p.owner, p.el, { kb: 220, ka: Math.atan2(t.y - p.y, t.x - p.x), magic: true });
      addZone({ k: 'boom', x: p.x, y: p.y, r: p.boom, t: 0.45, max: 0.45, col: '#ff7a3a' });
      if (!G.headless) { sfx('boom'); G.shake = Math.max(G.shake, 4); }
    }
    if (G.headless) return;
    const c = p.el ? EL[p.el].c2 : '#c39bff';
    for (let i = 0; i < 6 * G.q; i++) part(p.x, p.y, p.h, rand(-120, 120), rand(-120, 120), rand(20, 120), rand(0.2, 0.4), rand(3, 7), c, true);
  }

  /* ---------- 範圍效果 ---------- */
  function addZone(z) { G.zones.push(Object.assign({ t: 0, delay: 0, tick: 0 }, z)); return z; }
  function updateZones(dt) {
    for (const z of G.zones) {
      if (z.delay > 0) { z.delay -= dt; if (z.delay <= 0) zoneFire(z); continue; }
      z.t -= dt;
      const o = z.owner;
      switch (z.k) {
        case 'heal':
          z.tick -= dt;
          if (z.tick <= 0) { z.tick = 0.25; for (const f of G.fighters) if (!f.dead && o && f.team === o.team && !f.def.mon && hyp(f.x - z.x, f.y - z.y) < z.r + f.r) heal(f, 3.5); }
          if (!G.headless && Math.random() < 0.5 * G.q) { const a = rand(0, TAU), rr = rand(0, z.r); part(z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr * 0.8, 0, 0, 0, rand(40, 90), rand(0.6, 1), rand(4, 7), pick(['#9be0ff', '#5dff9a', '#ffffff']), true, -0.2); }
          break;
        case 'tornado': {
          z.x += z.vx * dt; z.y += z.vy * dt;
          if (z.x < z.r * 0.5 || z.x > G.map.w - z.r * 0.5) z.vx *= -1;
          if (z.y < z.r * 0.5 || z.y > G.map.h - z.r * 0.5) z.vy *= -1;
          z.tick -= dt;
          for (const f of G.fighters) {
            if (!o || !enemy(o, f)) continue;
            const dx = z.x - f.x, dy = z.y - f.y, d = hyp(dx, dy);
            if (d < z.r * 1.3 && d > 1) { const pull = (f.def.heavy ? 90 : 340) * dt * 6; f.kx += dx / d * pull * 0.5; f.ky += dy / d * pull * 0.5; f.kx *= 0.9; f.ky *= 0.9; }
            if (z.tick <= 0 && d < z.r + f.r) damage(f, 4, o, 'wind', { skill: true });
          }
          if (z.tick <= 0) z.tick = 0.2;
          if (G.ball) { const dx = z.x - G.ball.x, dy = z.y - G.ball.y, d = hyp(dx, dy); if (d < z.r * 1.3 && d > 1) { G.ball.vx += dx / d * 900 * dt; G.ball.vy += dy / d * 900 * dt; } }
          break;
        }
      }
    }
    G.zones = G.zones.filter(z => z.delay > 0 || z.t > 0);
  }
  function zoneFire(z) {
    const o = z.owner;
    switch (z.k) {
      case 'meteor':
        for (const f of G.fighters) if (o && enemy(o, f) && hyp(f.x - z.x, f.y - z.y) < z.r + f.r) damage(f, z.dmg, o, 'fire', { kb: 220, ka: Math.atan2(f.y - z.y, f.x - z.x), launch: 240, skill: true });
        if (G.ball && hyp(G.ball.x - z.x, G.ball.y - z.y) < z.r + 10) { const a = Math.atan2(G.ball.y - z.y, G.ball.x - z.x); G.ball.vx += Math.cos(a) * 420; G.ball.vy += Math.sin(a) * 420; }
        addZone({ k: 'boom', x: z.x, y: z.y, r: z.r, t: 0.45, max: 0.45, col: '#ff7a3a' });
        if (!G.headless) { sfx('boom'); G.shake = Math.max(G.shake, 4); for (let i = 0; i < 14 * G.q; i++) part(z.x, z.y, rand(0, 20), rand(-200, 200), rand(-160, 160), rand(80, 260), rand(0.3, 0.7), rand(6, 12), pick(['#ff5a36', '#ffc04a', '#ffe9a0', '#7a2a10']), true); }
        break;
      case 'spike':
        for (const f of G.fighters) if (o && enemy(o, f) && hyp(f.x - z.x, f.y - z.y) < z.r + f.r) damage(f, z.dmg, o, 'earth', { kb: 60, ka: Math.atan2(f.y - z.y, f.x - z.x), launch: z.launch, skill: true });
        if (G.ball && hyp(G.ball.x - z.x, G.ball.y - z.y) < z.r + 10) { G.ball.vx += rand(-300, 300); G.ball.vy += rand(-300, 300); }
        addZone({ k: 'spikefx', x: z.x, y: z.y, r: z.r, t: 0.7, max: 0.7 });
        if (!G.headless) { sfx('hit2'); for (let i = 0; i < 5 * G.q; i++) part(z.x, z.y, 0, rand(-80, 80), rand(-60, 60), rand(120, 260), rand(0.3, 0.6), rand(4, 8), pick(['#8a5a2b', '#d0943f']), false, 1); }
        break;
      case 'slam':
        for (const f of G.fighters) if (o && enemy(o, f) && hyp(f.x - z.x, f.y - z.y) < z.r + f.r) damage(f, z.dmg, o, o.def.el, { kb: 320, ka: Math.atan2(f.y - z.y, f.x - z.x), stun: 0.8 });
        addZone({ k: 'ring', x: z.x, y: z.y, r: z.r, t: 0.5, max: 0.5, col: '#c39bff' });
        if (!G.headless) { sfx('boom'); G.shake = Math.max(G.shake, 8); }
        break;
      case 'spawn': if (z.spawn) z.spawn(); break;
      case 'burst2':
        if (o && !o.dead) for (let i = 0; i < z.n; i++) spawnProj(o, { k: 'mon', dmg: 11, spd: 300, r: 10, life: 3 }, z.off + (i + 0.5) * TAU / z.n, { el: EL_IDS[(i + 1) % 4] });
        break;
      case 'lightning_warn':
        for (const f of G.fighters) if (!f.dead && f.def.mon !== 'dummy' && hyp(f.x - z.x, f.y - z.y) < z.r + f.r) {
          damage(f, z.dmg || 22, null, 'wind', { stun: 0.45, kb: 220, ka: Math.atan2(f.y - z.y, f.x - z.x) });
        }
        addZone({ k: 'lightning_hit', x: z.x, y: z.y, r: z.r, t: 0.4, max: 0.4 });
        if (!G.headless) { sfx('boom'); G.shake = Math.max(G.shake, 6); for (let i = 0; i < 10 * G.q; i++) part(z.x, z.y, rand(0, 60), rand(-140, 140), rand(-140, 140), rand(80, 220), 0.35, rand(4, 8), pick(['#ffe670', '#ffffff', '#7fd3ff']), true); }
        break;
    }
  }

  /* ---------- 補給同骷髏經驗晶石 ---------- */
  function addPickup(k, x, y, life) {
    if (x === undefined) {
      for (let i = 0; i < 30; i++) { x = rand(80, G.map.w - 80); y = rand(80, G.map.h - 80); if (!pointBlocked(x, y, 40)) break; }
    }
    G.pickups.push({ k, x, y, t: 0, life: life || 30 });
  }
  function updatePickups(dt) {
    if (!G.noPickups && ['ffa', 'team', 'king', 'symbol', 'assault', 'crystal', 'lucky3', 'dodgeball'].includes(G.mode)) {
      G.pickT -= dt;
      if (G.pickT <= 0) { G.pickT = 8; if (G.pickups.length < 3) addPickup(Math.random() < 0.6 ? 'heart' : 'sp'); }
    }
    for (const p of G.pickups) {
      p.t += dt; p.life -= dt;
      for (const f of G.fighters) {
        if (f.dead || f.def.mon) continue;
        if (hyp(f.x - p.x, f.y - p.y) < f.r + 18) {
          if (p.k === 'heart') heal(f, 40, true);
          else if (p.k === 'magnet') {
            f.armor = Math.max(f.armor, 2.0);
            for (const o of G.orbs) o.magnet = true;
            if (!G.headless) addText(f.x, f.y - 54, '🧲 吸取盾！', '#ffd34d', 1.1, 0.9);
          } else { f.sp = Math.min(100, f.sp + 50); if (!G.headless) addText(f.x, f.y - 50, '+SP', '#7fd3ff', 1); }
          p.life = 0; if (f.player) sfx('pick');
          break;
        }
      }
    }
    G.pickups = G.pickups.filter(p => p.life > 0);

    // 場地元素精靈（拾取回魔回體＋結算白卡獎勵）
    if (!G.noPickups && G.mode !== 'tut' && !G.replay) {
      G.spiritT -= dt;
      const spFast = !G.headless && EB.S && EB.S.buffs && (EB.S.buffs.superSilver > 0 || EB.S.buffs.masterCard > 0);
      if (G.spiritT <= 0) {
        G.spiritT = spFast ? 5.5 : 10.5;
        if (G.spirits.length < 3) {
          let sx = G.map.w / 2, sy = G.map.h / 2;
          for (let i = 0; i < 20; i++) {
            sx = rand(90, G.map.w - 90); sy = rand(90, G.map.h - 90);
            if (!pointBlocked(sx, sy, 36)) break;
          }
          G.spirits.push({ x: sx, y: sy, el: pick(EL_IDS), t: 0, life: 22 });
        }
      }
      for (const s of G.spirits) {
        s.t += dt; s.life -= dt;
        if (s.life <= 0) continue;
        for (const f of G.fighters) {
          if (f.dead || f.def.mon) continue;
          if (hyp(f.x - s.x, f.y - s.y) < f.r + 20) { collectSpirit(f, s); break; }
        }
      }
      G.spirits = G.spirits.filter(s => s.life > 0);
    }

    // 骷髏生存：吸晶石升級
    if (G.orbs.length) {
      const p = G.player || G.fighters.find(f => !f.def.mon && !f.dead);
      const sr = p ? p.suctionR * (p.skelBuffs.suck || 1) : 110;
      for (const o of G.orbs) {
        o.t += dt; o.life -= dt;
        if (p && !p.dead) {
          const dx = p.x - o.x, dy = p.y - o.y, d = hyp(dx, dy);
          if ((d < sr || o.magnet) && d > 1) { const spPull = o.magnet ? 620 : 360; o.x += dx / d * spPull * dt; o.y += dy / d * spPull * dt; }
          if (d < p.r + 14) {
            o.life = 0; G.skelXp += o.v;
            if (p.player) sfx('pick');
            if (G.skelXp >= G.skelNext) {
              G.skelXp -= G.skelNext;
              G.skelLv++;
              G.skelNext = Math.round(G.skelNext * 1.35 + 10);
              if (G.headless || !p.player) {
                EB.applySkelBuff(pick(SKEL_BUFFS).id);
              } else {
                sfx('levelup');
                G.skelPickOpen = true;
                if (EB.openSkelUp) EB.openSkelUp();
              }
            }
          }
        }
      }
      G.orbs = G.orbs.filter(o => o.life > 0);
    }
  }

  EB.applySkelBuff = function applySkelBuff(id) {
    const p = G.player || G.fighters[0];
    G.skelPickOpen = false;
    if (!p) return;
    if (id === 'multishot') p.skelBuffs.extraShot = Math.min(3, (p.skelBuffs.extraShot || 0) + 1);
    if (id === 'atkspeed') p.skelBuffs.atkSpd *= 0.8;
    if (id === 'power') p.skelBuffs.pow *= 1.25;
    if (id === 'haste') p.skelBuffs.spd *= 1.15;
    if (id === 'magnet') { p.skelBuffs.suck *= 1.5; heal(p, p.maxHp * 0.3, true); }
    if (id === 'lifesteal') { p.skelBuffs.vamp += 5; p.maxHp += 20; p.hp += 20; }
    if (!G.headless) addText(p.x, p.y - 78, '強化獲得！', '#ffd34d', 1.15, 1.0);
  };

  /* ---------- 電腦 AI ---------- */
  function nearestEnemy(f, maxD = 1e9) {
    let best = null, bs = 1e9;
    for (const t of G.fighters) {
      if (!enemy(f, t) || t.def.mon === 'dummy' || (!(f.st && f.st.evilEye > 0) && t.st && t.st.cloak > 0)) continue;
      const d = hyp(t.x - f.x, t.y - f.y);
      const sc = d + (t.hp / t.maxHp) * 120 + (t.player ? -25 : 0) + (t.isKing ? -60 : 0);
      if (d < maxD && sc < bs) { bs = sc; best = t; }
    }
    return best;
  }

  function steerAvoid(f, mx, my) {
    for (const o of G.map.obs) {
      if (o.low && (f.def.hover || f.def.fly)) continue;
      let cx = o.x, cy = o.y, rr = o.r || 0;
      if (o.w != null) {
        cx = clamp(f.x, o.x - o.w / 2, o.x + o.w / 2);
        cy = clamp(f.y, o.y - o.h / 2, o.y + o.h / 2);
        rr = 0;
      }
      const dx = f.x - cx, dy = f.y - cy, d = hyp(dx, dy), gap = d - rr - f.r;
      if (gap < 48 && d > 0.1) {
        const w = (1 - gap / 48) * 1.45, nx = dx / d, ny = dy / d;
        const tx = -ny, ty = nx, side = (mx * tx + my * ty) >= 0 ? 1 : -1;
        mx += nx * w + tx * side * w; my += ny * w + ty * side * w;
      }
    }
    const M = G.map, e = 70;
    if (f.x < e) mx += (e - f.x) / e * 1.5; if (f.x > M.w - e) mx -= (f.x - (M.w - e)) / e * 1.5;
    if (f.y < e) my += (e - f.y) / e * 1.5; if (f.y > M.h - e) my -= (f.y - (M.h - e)) / e * 1.5;
    return [mx, my];
  }

  function aiDodge(f, dt) {
    if (f.sk) return false;
    const D = (f.ai && f.ai.diff) || G.diff;
    for (const p of G.projs) {
      if (p.team === f.team || f.ai.seen.has(p)) continue;
      const dx = f.x - p.x, dy = f.y - p.y, d = hyp(dx, dy);
      if (d > 150) continue;
      const sp = hyp(p.vx, p.vy) || 1, ux = p.vx / sp, uy = p.vy / sp;
      const along = dx * ux + dy * uy; if (along < 0) continue;
      if (Math.abs(dx * uy - dy * ux) > f.r + p.r + 8) continue;
      f.ai.seen.add(p);
      if (Math.random() < D.dodge && Math.abs(angDiff(f.face, Math.atan2(-uy, -ux))) < 1.1) return tryGuard(f);
    }
    for (const e of G.fighters) {
      if (!enemy(f, e) || e.pendHit <= 0) continue;
      if (hyp(e.x - f.x, e.y - f.y) > melOf(e.def).range + f.r + 20) continue;
      if (Math.abs(angDiff(f.face, Math.atan2(e.y - f.y, e.x - f.x))) < 1.1 && Math.random() < dt * 8 * D.dodge) return tryGuard(f);
    }
    for (const z of G.zones) {
      if (z.delay > 0 && z.owner && z.owner.team !== f.team && hyp(f.x - z.x, f.y - z.y) < z.r + f.r) {
        if (f.ai.seen.has(z)) continue;
        f.ai.seen.add(z);
        if (Math.random() < D.dodge * 1.5) { const a = Math.atan2(f.y - z.y, f.x - z.x); f.ai.flee = { a, t: 0.7 }; }
      }
    }
    if (f.ai.seen.size > 60) f.ai.seen.clear();
    return false;
  }

  function aiSkillOK(f, tg, d) {
    if (!tg) return false;
    switch (f.def.sk.id) {
      case 'spin': return d < 95;
      case 'meteor': return d > 120 && d < 380;
      case 'inferno_cleave': return d < 280 && losClear(f.x, f.y, tg.x, tg.y);
      case 'heal': return f.hp < f.maxHp * 0.55 || G.fighters.some(o => o !== f && !o.dead && o.team === f.team && !o.def.mon && o.hp < o.maxHp * 0.5 && hyp(o.x - f.x, o.y - f.y) < 120);
      case 'lance': return d < 620 && losClear(f.x, f.y, tg.x, tg.y);
      case 'cryo_nova': return d < 160;
      case 'dash': case 'aegis_charge': return d < 300 && losClear(f.x, f.y, tg.x, tg.y);
      case 'tornado': return d < 260;
      case 'gale_barrage': return d < 320 && losClear(f.x, f.y, tg.x, tg.y);
      case 'quake': return G.fighters.filter(o => enemy(f, o) && hyp(o.x - f.x, o.y - f.y) < 150).length >= 1;
      case 'spikes': return d < 360;
    }
    return false;
  }

  function aiFighter(f, dt) {
    const ai = f.ai, D = ai.diff || G.diff;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = D.react * rand(0.6, 1.4);
      ai.target = nearestEnemy(f);
      ai.err = rand(-1, 1) * D.err;
      if (Math.random() < 0.25) ai.strafe *= -1;
      ai.goHeal = null;
      if (f.hp < f.maxHp * 0.45) {
        let bd = 520;
        for (const p of G.pickups) if (p.k === 'heart') { const d = hyp(p.x - f.x, p.y - f.y); if (d < bd) { bd = d; ai.goHeal = p; } }
      }
    }
    const tg = ai.target;
    let mx = 0, my = 0;
    if (ai.goHeal && ai.goHeal.life > 0) {
      const dx = ai.goHeal.x - f.x, dy = ai.goHeal.y - f.y, d = hyp(dx, dy) || 1; mx = dx / d; my = dy / d;
    } else if (tg && !tg.dead) {
      const dx = tg.x - f.x, dy = tg.y - f.y, d = hyp(dx, dy) || 1;
      const pref = G.meleeOnly ? 32 : (ai.pref + (f.def.mel && f.hp < f.maxHp * 0.3 ? 120 : 0));
      if (d > pref + 40) { mx = dx / d; my = dy / d; }
      else if (d < pref - 40) { mx = -dx / d * 0.8; my = -dy / d * 0.8; }
      const sw = d < pref + 120 ? 0.75 : 0.3;
      mx += -dy / d * ai.strafe * sw; my += dx / d * ai.strafe * sw;
    } else {
      ai.wander += rand(-1, 1) * dt; mx = Math.cos(ai.wander) * 0.5; my = Math.sin(ai.wander) * 0.5;
    }
    if (ai.flee && ai.flee.t > 0) { ai.flee.t -= dt; mx = Math.cos(ai.flee.a); my = Math.sin(ai.flee.a); }
    [mx, my] = steerAvoid(f, mx, my);
    const m = hyp(mx, my); if (m > 1) { mx /= m; my /= m; }
    f.wantX = mx; f.wantY = my;
    f.wantRun = !!(ai.flee && ai.flee.t > 0);
    if (!tg || tg.dead) return;
    const dx = tg.x - f.x, dy = tg.y - f.y, d = hyp(dx, dy);
    const lead = f.def.shot ? d / f.def.shot.spd * D.lead : 0;
    f.aim = Math.atan2(tg.y + tg.vy * lead - f.y, tg.x + tg.vx * lead - f.x) + ai.err;
    const mr = melOf(f.def).range + tg.r;
    const range = G.mode === 'snowball' ? 460 : G.mode === 'dodgeball' ? 680 : (f.def.shot && f.def.shot.prof === 'mine' ? f.def.shot.range + 40 : shotRange(f.def) * 0.95);
    const canShoot = !G.meleeOnly && (G.mode === 'snowball' || G.mode === 'dodgeball' || f.mp >= (f.def.shot.mp || 10) * f.mods.mpCost) && d < range && losClear(f.x, f.y, tg.x, tg.y);
    const engage = d < mr + 50 || (canShoot && (!f.def.mel || d > 160));
    if (engage) { f.turnTo = f.aim; f.turnHold = 0.15; }
    else if (d > 220 && f.bp > 25) f.wantRun = true;
    aiDodge(f, dt);
    if (f.sp >= 100 && aiSkillOK(f, tg, d) && Math.random() < dt * 2.5 * D.skill) { trySkill(f); return; }
    if (d < mr + 4) tryMelee(f);
    else if (canShoot && f.cdS <= 0 && Math.random() < dt * D.fire * (f.def.mel ? 1 : 1.5)) tryShoot(f); // GAME-26
  }

  /* ---------- 象徵物模式 ---------- */
  function updateSymbols(dt) {
    for (const s of G.symbols) {
      let c0 = 0, c1 = 0;
      for (const f of G.fighters) {
        if (f.dead || f.def.mon) continue;
        if (hyp(f.x - s.x, f.y - s.y) <= s.r + f.r) { if (f.team === 0) c0++; else c1++; }
      }
      if (c0 > c1) s.cap = Math.min(100, s.cap + (c0 - c1) * 24 * dt);
      else if (c1 > c0) s.cap = Math.max(-100, s.cap - (c1 - c0) * 24 * dt);
      const prev = s.owner;
      if (s.cap >= 100) s.owner = 0;
      else if (s.cap <= -100) s.owner = 1;
      else if (Math.abs(s.cap) < 25) s.owner = -1;
      if (prev !== s.owner && s.owner >= 0 && !G.headless) { sfx('capture'); banner(s.owner === (G.player ? G.player.team : 0) ? '奪得象徵物！' : '象徵物被佔領'); }
      if (s.owner === 0) G.score[0] = Math.min(100, G.score[0] + 2.4 * dt);
      else if (s.owner === 1) G.score[1] = Math.min(100, G.score[1] + 2.4 * dt);
    }
    if (G.score[0] >= 100 || G.score[1] >= 100) endMatch('goal');
  }

  function aiSymbol(f, dt) {
    const ai = f.ai, D = ai.diff || G.diff;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = D.react * rand(0.6, 1.3);
      ai.target = nearestEnemy(f, 280);
      const wantSym = G.symbols.find(s => s.owner !== f.team) || pick(G.symbols);
      ai.sym = wantSym;
    }
    const tg = ai.target;
    if (tg && !tg.dead && hyp(tg.x - f.x, tg.y - f.y) < 260) {
      aiFighter(f, dt); return;
    }
    const sym = ai.sym || G.symbols[1];
    let mx = sym.x - f.x, my = sym.y - f.y;
    const d = hyp(mx, my) || 1;
    if (d > 25) { mx /= d; my /= d; } else { mx = my = 0; }
    [mx, my] = steerAvoid(f, mx, my);
    const m = hyp(mx, my); if (m > 1) { mx /= m; my /= m; }
    f.wantX = mx; f.wantY = my; f.wantRun = d > 220;
    if (tg && !tg.dead) {
      f.aim = Math.atan2(tg.y - f.y, tg.x - f.x);
      if (f.cdS <= 0 && Math.random() < dt * D.fire) tryShoot(f);
    }
  }

  /* ---------- 賽跑模式 ---------- */
  function updateRace(dt) {
    const wps = G.map.waypoints; if (!wps) return;
    const n = wps.length;
    for (const f of G.fighters) {
      if (f.dead || f.finished) continue;
      const wp = wps[f.wp];
      if (hyp(f.x - wp.x, f.y - wp.y) < 115) {
        f.wp++;
        if (f.wp >= n) {
          f.wp = 0; f.lap++;
          if (f.player && !G.headless) { sfx('lap'); banner(f.lap >= 3 ? '衝過終點！' : `第 ${f.lap + 1} 圈`); }
          if (f.lap >= 3) { f.finished = true; f.finishT = G.t; endMatch('goal'); return; }
        }
      }
    }
  }
  function aiRace(f, dt) {
    const wps = G.map.waypoints;
    const wp = wps[f.wp];
    let mx = wp.x - f.x, my = wp.y - f.y;
    const d = hyp(mx, my) || 1; mx /= d; my /= d;
    [mx, my] = steerAvoid(f, mx, my);
    const m = hyp(mx, my); if (m > 1) { mx /= m; my /= m; }
    f.wantX = mx; f.wantY = my; f.wantRun = f.bp > 15;
    const en = nearestEnemy(f, 340);
    if (en && Math.abs(angDiff(f.face, Math.atan2(en.y - f.y, en.x - f.x))) < 0.7 && f.cdS <= 0 && Math.random() < dt * 1.4) {
      f.aim = Math.atan2(en.y - f.y, en.x - f.x);
      tryShoot(f);
    }
  }

  /* ---------- 足球與冰球 ---------- */
  function soccerHome(f) {
    const M = G.map, s = f.slot || 0;
    const pos = [[0.36, 0.5], [0.24, 0.28], [0.14, 0.7], [0.24, 0.5]][s % 4];
    return { x: f.team === 0 ? M.w * pos[0] : M.w * (1 - pos[0]), y: M.h * pos[1] };
  }
  function soccerReset(first) {
    const M = G.map, b = G.ball;
    b.x = M.w / 2; b.y = M.h / 2; b.vx = b.vy = 0; b.z = 0; b.vz = 0;
    for (const f of G.fighters) {
      const p = soccerHome(f); f.x = p.x; f.y = p.y; f.vx = f.vy = f.kx = f.ky = 0; f.face = f.aim = f.team === 0 ? 0 : Math.PI;
      if (f.dead) { f.dead = false; f.hp = f.maxHp; f.resp = 0; }
      f.inv = 1; f.sk = null; f.skSpd = 1; f.stun = f.frz = 0; f.z = f.vz = f.downT = f.hs = f.pendHit = f.dieT = 0;
    }
    G.projs.length = 0; G.zones.length = 0;
    if (!first && !G.headless) { G.cd = 1.4; G.lastCount = 1; }
  }
  function kickBall(f, m) {
    const b = G.ball, dx = b.x - f.x, dy = b.y - f.y, d = hyp(dx, dy);
    if (d > m.range + b.r + 8) return;
    if (d > 12 && Math.abs(angDiff(f.aim, Math.atan2(dy, dx))) > 1.2) return;
    const pow = (b.puck ? 960 : (f.def.el === 'earth' ? 820 : 740)) * (f.fin ? 1.25 : 1);
    b.vx = Math.cos(f.aim) * pow + f.vx * 0.25; b.vy = Math.sin(f.aim) * pow + f.vy * 0.25; b.vz = b.puck ? 0 : (f.fin ? 220 : 90); b.last = f;
    sfx(b.puck ? 'puck' : 'kick');
    if (!G.headless) for (let i = 0; i < 6; i++) part(b.x, b.y, 6, rand(-80, 80), rand(-80, 80), rand(40, 120), 0.3, 5, b.puck ? '#bfe8ff' : '#ffffff', false, 1);
  }
  function updateBall(dt) {
    const b = G.ball, M = G.map, gy0 = M.h / 2 - M.gh, gy1 = M.h / 2 + M.gh;
    const sp = hyp(b.vx, b.vy), steps = Math.max(1, Math.ceil(sp * dt / 8));
    const bounce = b.puck ? 0.92 : 0.75;
    for (let s = 0; s < steps; s++) {
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      const inMouth = b.y > gy0 + 4 && b.y < gy1 - 4;
      if (b.x < b.r && !inMouth && b.x > -b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * bounce; }
      if (b.x > M.w - b.r && !inMouth && b.x < M.w + b.r) { b.x = M.w - b.r; b.vx = -Math.abs(b.vx) * bounce; }
      if (b.x < 0 || b.x > M.w) {
        if (b.y < gy0 + b.r) { b.y = gy0 + b.r; b.vy = Math.abs(b.vy) * 0.5; }
        if (b.y > gy1 - b.r) { b.y = gy1 - b.r; b.vy = -Math.abs(b.vy) * 0.5; }
        if (b.x < -M.gd + b.r) { b.x = -M.gd + b.r; b.vx = Math.abs(b.vx) * 0.3; }
        if (b.x > M.w + M.gd - b.r) { b.x = M.w + M.gd - b.r; b.vx = -Math.abs(b.vx) * 0.3; }
      }
      if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy) * bounce; }
      if (b.y > M.h - b.r) { b.y = M.h - b.r; b.vy = -Math.abs(b.vy) * bounce; }
      for (const px of [0, M.w]) for (const py of [gy0, gy1]) {
        const dx = b.x - px, dy = b.y - py, d = hyp(dx, dy), min = b.r + 7;
        if (d < min && d > 0.01) {
          const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
          b.x = px + nx * min; b.y = py + ny * min;
          if (vn < 0) { b.vx -= 1.7 * vn * nx; b.vy -= 1.7 * vn * ny; }
        }
      }
    }
    const fr = Math.exp(-(b.puck ? 0.28 : 0.95) * dt); b.vx *= fr; b.vy *= fr;
    b.vz -= 900 * dt; b.z += b.vz * dt; if (b.z < 0) { b.z = 0; b.vz = Math.abs(b.vz) > 80 ? -b.vz * 0.4 : 0; }
    b.rot += sp * dt / b.r;
    for (const f of (G.flip ? G.fighters.slice().reverse() : G.fighters)) {
      if (f.dead) continue;
      const dx = b.x - f.x, dy = b.y - f.y, d = hyp(dx, dy), min = f.r + b.r;
      if (d < min && d > 0.01) {
        const nx = dx / d, ny = dy / d; b.x = f.x + nx * min; b.y = f.y + ny * min;
        const rel = (f.vx - b.vx) * nx + (f.vy - b.vy) * ny;
        if (rel > 0) { b.vx += nx * rel * 1.05; b.vy += ny * rel * 1.05; }
        b.last = f;
      }
    }
    if (G.goalT > 0 || G.over) return;
    if (b.x < -b.r * 0.5 && b.y > gy0 && b.y < gy1) scoreGoal(1);
    else if (b.x > M.w + b.r * 0.5 && b.y > gy0 && b.y < gy1) scoreGoal(0);
  }
  function scoreGoal(team) {
    G.score[team]++;
    const sc = G.ball.last;
    if (sc && sc.team === team) sc.goals++;
    G.goalT = 2.4;
    if (!G.headless) {
      banner(team === (G.player ? G.player.team : 0) ? '入波！' : '失波…');
      sfx('goal');
      const gx = team === 1 ? 0 : G.map.w;
      for (let i = 0; i < 50 * G.q; i++) part(gx, G.map.h / 2 + rand(-100, 100), rand(0, 40), rand(-260, 260), rand(-260, 260), rand(200, 500), rand(0.8, 1.6), rand(5, 9), pick(['#ffd34d', '#ff5a36', '#2f8cff', '#22c47e', '#ffffff']), false, 1);
    }
  }
  function aiSoccer(f, dt) {
    const ai = f.ai, b = G.ball, M = G.map, D = ai.diff || G.diff;
    ai.think -= dt;
    if (ai.think <= 0) { ai.think = D.react * rand(0.5, 1.3); ai.err = rand(-1, 1) * D.err * 1.4; ai.jit = Math.random(); }
    const tgx = f.team === 0 ? M.w + 30 : -30, tgy = M.h / 2 + ((ai.jit || 0.5) - 0.5) * M.gh * 1.2;
    const owx = f.team === 0 ? 0 : M.w;
    const bx = b.x + b.vx * 0.18, by = b.y + b.vy * 0.18;
    let gx = tgx - bx, gy = tgy - by; const gd = hyp(gx, gy) || 1; gx /= gd; gy /= gd;
    const dB = hyp(b.x - f.x, b.y - f.y);
    const mates = G.fighters.filter(o => o.team === f.team && !o.dead);
    let closest = f, cd = 1e9;
    for (const o of mates) { const d = hyp(o.x - b.x, o.y - b.y) - (o.player ? 25 : 0); if (d < cd) { cd = d; closest = o; } }
    let goal;
    const mr = melOf(f.def).range;
    if (closest === f || (ai.role === 'def' && hyp(b.x - owx, b.y - M.h / 2) < 320 && dB < 260)) {
      const side = (f.x - bx) * gx + (f.y - by) * gy;
      if (side > -8) {
        const px = -gy, py = gx, sg = ((f.x - bx) * px + (f.y - by) * py) > 0 ? 1 : -1;
        goal = { x: bx - gx * 38 + px * sg * 44, y: by - gy * 38 + py * sg * 44 };
      } else goal = { x: bx - gx * 6, y: by - gy * 6 };
      if (dB < mr + b.r + 30) { f.turnTo = Math.atan2(tgy - b.y, tgx - b.x); f.turnHold = 0.15; }
      if (dB < mr + b.r + 2 && side < 4) { f.aim = Math.atan2(tgy - b.y, tgx - b.x) + ai.err; tryMelee(f); }
      f.wantRun = dB > 200;
    } else if (ai.role === 'def') {
      goal = { x: lerp(owx, bx, 0.3), y: lerp(M.h / 2, by, 0.5) };
    } else {
      goal = { x: clamp(bx + gx * 200, 60, M.w - 60), y: clamp(by + (f.slot % 2 ? 170 : -170), 80, M.h - 80) };
    }
    let mx = goal.x - f.x, my = goal.y - f.y; const gl = hyp(mx, my);
    if (gl < 8) { mx = my = 0; } else { const k = Math.min(1, gl / 40); mx = mx / gl * k; my = my / gl * k; }
    [mx, my] = steerAvoid(f, mx, my);
    f.wantX = mx; f.wantY = my;
    const en = nearestEnemy(f, 340);
    if (en) {
      const d = hyp(en.x - f.x, en.y - f.y);
      if (f.sp >= 100 && d < 170 && Math.random() < dt * 1.5 * D.skill && f.def.sk.id !== 'heal') { f.aim = Math.atan2(en.y - f.y, en.x - f.x); trySkill(f); }
      else if (d < mr + en.r && dB > mr + 30 && Math.random() < dt * 3) { f.aim = Math.atan2(en.y - f.y, en.x - f.x); tryMelee(f); }
      else if (Math.random() < dt * D.fire * 0.35 && dB > 120) { f.aim = Math.atan2(en.y - f.y, en.x - f.x) + ai.err; tryShoot(f); }
    }
    if (f.def.sk.id === 'heal' && f.sp >= 100 && aiSkillOK(f, en, 0)) trySkill(f);
    aiDodge(f, dt);
  }

  /* ---------- PvE：無盡生存 / 任務副本 / 骷髏生存 / 極限爬塔 ---------- */
  function spawnMonsterTele(k, mulHp = 1, elite = false) {
    const M = G.map; let x = M.w / 2, y = M.h / 2;
    for (let i = 0; i < 20; i++) {
      const side = randi(0, 3);
      x = side === 0 ? 55 : side === 1 ? M.w - 55 : rand(65, M.w - 65);
      y = side === 2 ? 55 : side === 3 ? M.h - 55 : rand(65, M.h - 65);
      if (!pointBlocked(x, y, 30) && !G.fighters.some(f => !f.def.mon && !f.dead && hyp(f.x - x, f.y - y) < 200)) break;
    }
    const el = pick(EL_IDS);
    addZone({
      k: 'spawn', x, y, r: MON[k].boss ? 60 : 26, delay: 0.85, max: 0.85,
      spawn: () => {
        const md = MON[k];
        const def = Object.assign({}, md, { mon: k, el: md.boss ? null : el, spd: md.spd * rand(0.9, 1.1) * (elite ? 1.08 : 1) });
        const hpMul = (G.monHp || 1) * mulHp * (elite ? 1.5 : 1);
        const f = addFighter(def, 1, x, y, { hpMul, elite, name: (elite ? '⭐精英 ' : '') + md.name });
        f.ai.atkCd = 0.8;
        sfx('spawn');
      },
    });
  }

  function updateSurvival(dt) {
    if (G.over) return;
    if (G.waveState === 'break') { G.waveT -= dt; if (G.waveT <= 0) startWave(G.wave + 1); return; }
    for (const q of G.spawnQ) q.t -= dt;
    const ready = G.spawnQ.filter(q => q.t <= 0);
    if (ready.length) { G.spawnQ = G.spawnQ.filter(q => q.t > 0); ready.forEach(q => spawnMonsterTele(q.k, q.mul || 1)); }
    const alive = G.fighters.some(f => f.def.mon && !f.dead) || G.zones.some(z => z.k === 'spawn');
    if (!alive && !G.spawnQ.length) {
      G.waveState = 'break'; G.waveT = 3.0;
      G.coinsGot += G.wave * 4;
      for (const f of G.fighters) if (!f.def.mon && !f.dead) heal(f, f.maxHp * 0.3, true);
      if (!G.headless) { banner(`第 ${G.wave} 波 過關！`); sfx('win'); }
      if (EB.S && G.wave > EB.S.st.best && !G.headless) EB.S.st.best = G.wave;
    }
  }
  function startWave(n) {
    G.wave = n; G.waveState = 'fight';
    if (!G.headless) { banner(n % 5 === 0 ? `第 ${n} 波　魔王！` : `第 ${n} 波`); sfx('wave'); }
    const list = [], boss = n % 5 === 0, cnt = Math.min(26, (boss ? 2 : 4) + n * 2);
    for (let i = 0; i < cnt; i++) {
      const r = Math.random(); let k = 'slime';
      if (n >= 2 && r < 0.3) k = 'bat';
      if (n >= 3 && r > 0.7) k = 'shroom';
      if (n >= 4 && r > 0.9) k = 'golem';
      list.push({ k, t: 0.3 + i * Math.max(0.25, 0.9 - n * 0.04), mul: 1 });
    }
    if (boss) list.push({ k: 'boss', t: 1, mul: 1 + Math.floor(n / 5 - 1) * 0.6 });
    G.spawnQ = list;
    G.monHp = 1 + (n - 1) * 0.13; G.monDmg = 1 + (n - 1) * 0.06;
  }

  function updateQuest(dt) {
    if (G.over) return;
    if (G.waveState === 'break') {
      G.waveT -= dt;
      if (G.waveT <= 0) {
        G.wave = G.stage; G.waveState = 'fight';
        const mdef = G.mdef, ql = G.questLv || 1;
        G.monHp = (1 + (G.stage - 1) * 0.25) * (1 + (ql - 1) * 0.28);
        G.monDmg = (1 + (G.stage - 1) * 0.15) * (1 + (ql - 1) * 0.16);
        const extra = Math.floor((ql - 1) * 1.5);
        if (G.stage <= 2) {
          if (!G.headless) { banner(`Lv.${ql} 第 ${G.stage}/3 階段`); sfx('wave'); }
          const pool = mdef.waves[G.stage - 1];
          const cnt = 5 + G.stage * 3 + extra;
          G.spawnQ = Array.from({ length: cnt }, (_, i) => ({
            k: pool[i % pool.length], t: 0.25 + i * 0.42,
            elite: ql >= 2 && G.stage === 2 && i === cnt - 1,
          }));
        } else {
          if (!G.headless) { banner(`Lv.${ql} 最終首領戰！`); sfx('wave'); }
          const pool = mdef.waves[1];
          G.spawnQ = [
            { k: pool[0], t: 0.4, elite: ql >= 3 },
            { k: pool[1], t: 0.8, elite: ql >= 4 },
            { k: mdef.boss, t: 1.2 },
          ];
        }
      }
      return;
    }
    for (const q of G.spawnQ) q.t -= dt;
    const ready = G.spawnQ.filter(q => q.t <= 0);
    if (ready.length) { G.spawnQ = G.spawnQ.filter(q => q.t > 0); ready.forEach(q => spawnMonsterTele(q.k, 1, !!q.elite)); }
    const alive = G.fighters.some(f => f.def.mon && !f.dead) || G.zones.some(z => z.k === 'spawn');
    if (!alive && !G.spawnQ.length) {
      if (G.stage >= 3) {
        G.questWon = true;
        endMatch('goal');
      } else {
        G.stage++; G.waveState = 'break'; G.waveT = 2.2;
        for (const f of G.fighters) if (!f.def.mon && !f.dead) heal(f, f.maxHp * 0.35, true);
        if (!G.headless) { banner('階段突破！'); sfx('win'); }
      }
    }
  }

  function updateSkelSurv(dt) {
    if (G.over) return;
    G.skelSpawnT -= dt; G.skelEliteT -= dt; G.suctionT -= dt;
    const mons = G.fighters.filter(f => f.def.mon && !f.dead).length;
    G.monHp = 1 + G.t * 0.015; G.monDmg = 1 + G.t * 0.008;
    if (G.skelSpawnT <= 0 && mons < 24) {
      G.skelSpawnT = Math.max(0.55, 1.8 - G.t * 0.012);
      const batch = Math.min(4, 1 + Math.floor(G.t / 25));
      for (let i = 0; i < batch; i++) {
        const k = (G.t > 20 && Math.random() < 0.28) ? 'skel_archer' : 'skel';
        spawnMonsterTele(k, 1);
      }
    }
    if (G.skelEliteT <= 0) {
      G.skelEliteT = 22;
      spawnMonsterTele(G.t > 65 ? 'gargoyle' : 'skel_knight', 1.2);
      if (!G.headless) banner('精英來襲！');
    }
    if (G.suctionT <= 0) {
      G.suctionT = 18;
      if (!G.pickups.some(p => p.k === 'magnet')) {
        addPickup('magnet', undefined, undefined, 22);
        if (!G.headless) banner('🧲 吸取盾出現！');
      }
    }
  }

  function updateTower(dt) {
    if (G.over) return;
    if (G.waveState === 'break') {
      G.waveT -= dt;
      if (G.waveT <= 0) {
        G.wave = G.floor; G.waveState = 'fight';
        const fl = G.floor;
        G.monHp = 0.85 + fl * 0.1; G.monDmg = 0.85 + fl * 0.05;
        if (!G.headless) { banner(`第 ${fl} 層`); sfx('wave'); }
        if (fl % 5 === 0) {
          const bKind = fl % 15 === 0 ? 'dragon' : fl % 10 === 0 ? 'treant' : 'boss';
          G.spawnQ = [{ k: 'skel', t: 0.2 }, { k: bKind, t: 0.8 }];
        } else {
          const pool = ['slime', 'bat', 'shroom', 'skel', 'skel_archer', 'golem', 'skel_knight'];
          const cnt = Math.min(8, 2 + Math.floor(fl / 2));
          G.spawnQ = Array.from({ length: cnt }, (_, i) => ({ k: pool[(fl + i) % pool.length], t: 0.2 + i * 0.35 }));
        }
      }
      return;
    }
    for (const q of G.spawnQ) q.t -= dt;
    const ready = G.spawnQ.filter(q => q.t <= 0);
    if (ready.length) { G.spawnQ = G.spawnQ.filter(q => q.t > 0); ready.forEach(q => spawnMonsterTele(q.k, 1)); }
    const alive = G.fighters.some(f => f.def.mon && !f.dead) || G.zones.some(z => z.k === 'spawn');
    if (!alive && !G.spawnQ.length) {
      G.coinsGot += 12 + G.floor * 2;
      if (EB.S && G.floor > EB.S.towerBest && !G.headless) EB.S.towerBest = G.floor;
      if (G.floor >= 50) { G.towerWon = true; endMatch('goal'); return; }
      G.floor++;
      G.waveState = 'break'; G.waveT = 2.0;
      for (const f of G.fighters) if (!f.def.mon && !f.dead) heal(f, f.maxHp * 0.35, true);
      if (!G.headless) { banner(`過關！前往第 ${G.floor} 層`); sfx('win'); }
    }
  }

  function aiMonster(f, dt) {
    const ai = f.ai, def = f.def;
    if (ai.mon === 'dummy') { f.wantX = f.wantY = 0; return; }
    ai.think -= dt; ai.atkCd -= dt;
    if (ai.think <= 0 || !ai.target || ai.target.dead) { ai.think = rand(0.4, 0.8); ai.target = nearestEnemy(f); }
    const tg = ai.target;
    if (!tg) { f.wantX = f.wantY = 0; return; }
    const dx = tg.x - f.x, dy = tg.y - f.y, d = hyp(dx, dy) || 1;
    f.aim = Math.atan2(dy, dx);
    let mx = dx / d, my = dy / d;
    if (def.boss) { aiBoss(f, dt, tg, d); return; }
    if (ai.mon === 'slime') { const hop = Math.max(0, Math.sin(G.t * 6 + f.id)); mx *= 0.4 + hop; my *= 0.4 + hop; }
    if (ai.mon === 'bat') { const w = Math.sin(G.t * 5 + f.id) * 0.9; mx += -dy / d * w; my += dx / d * w; }
    if (def.ranged) {
      if (d < 220) { mx = -mx; my = -my; } else if (d < 320) { mx = -dy / d * 0.6; my = dx / d * 0.6; }
      if (ai.atkCd <= 0 && d < 520 && losClear(f.x, f.y, tg.x, tg.y)) {
        ai.atkCd = def.ranged.cd * rand(0.8, 1.2); f.atkT = 0.3;
        spawnProj(f, { k: 'mon', dmg: def.dmg, spd: def.ranged.spd, r: def.ranged.r, life: 1.8 }, f.aim + rand(-0.12, 0.12));
        sfx('shoot', 'mon');
      }
    }
    if (!def.fly) [mx, my] = steerAvoid(f, mx, my);
    f.wantX = mx; f.wantY = my;
    if (!def.ranged && ai.atkCd <= 0 && d < f.r + tg.r + 10) {
      ai.atkCd = def.heavy ? 1.3 : 0.9; f.swing = 0.25; f.atkT = 0.3;
      damage(tg, def.dmg, f, def.el, { kb: def.heavy ? 380 : 200, ka: f.aim, melee: true });
    }
  }
  function aiBoss(f, dt, tg, d) {
    const ai = f.ai, def = f.def;
    ai.patT -= dt;
    if (ai.charge > 0) {
      ai.charge -= dt;
      f.wantX = Math.cos(ai.ca) * 3.2; f.wantY = Math.sin(ai.ca) * 3.2; f.skSpd = 2.2;
      for (const t of G.fighters) if (enemy(f, t) && !ai.hitC.includes(t.id) && hyp(t.x - f.x, t.y - f.y) < f.r + t.r + 6) { ai.hitC.push(t.id); damage(t, 25, f, null, { kb: 450, ka: ai.ca }); }
      if (ai.charge <= 0) f.skSpd = 1;
      return;
    }
    if (ai.wind > 0) { ai.wind -= dt; f.wantX = f.wantY = 0; if (ai.wind <= 0) { ai.charge = 0.65; ai.hitC = []; if (!G.headless) sfx('dash'); } return; }
    const mx = (tg.x - f.x) / d, my = (tg.y - f.y) / d;
    f.wantX = mx * 0.7; f.wantY = my * 0.7;
    if (ai.atkCd <= 0 && d < f.r + tg.r + 10) { ai.atkCd = 1; f.swing = 0.25; damage(tg, def.dmg, f, null, { kb: 400, ka: f.aim, melee: true }); }
    if (ai.patT > 0) return;
    const pat = ['burst', 'charge', 'summon', 'slam'][ai.pat++ % 4];
    ai.patT = rand(2.2, 3.2);
    if (pat === 'burst') {
      const n = 14, off = rand(0, TAU);
      for (let i = 0; i < n; i++) spawnProj(f, { k: 'mon', dmg: 11, spd: 300, r: 10, life: 3 }, off + i * TAU / n, { el: EL_IDS[i % 4] });
      addZone({ k: 'burst2', x: f.x, y: f.y, r: 0, delay: 0.45, max: 0.45, owner: f, off, n });
      sfx('shoot', 'mon');
    } else if (pat === 'charge') {
      ai.ca = Math.atan2(tg.y - f.y, tg.x - f.x); ai.wind = 0.75;
      addZone({ k: 'line', x: f.x, y: f.y, a: ai.ca, len: 520, t: 0.75, max: 0.75 });
    } else if (pat === 'summon') {
      for (let i = 0; i < 3; i++) G.spawnQ.push({ k: G.mode === 'skel_surv' ? 'skel' : 'slime', t: 0.1 + i * 0.2 });
    } else {
      addZone({ k: 'slam', x: tg.x, y: tg.y, r: 140, delay: 0.9, max: 0.9, owner: f, dmg: 22 });
    }
  }

  /* ---------- 新手教學 ---------- */
  const TUT_STEPS = ['move', 'melee', 'shot', 'guard', 'skill', 'elem'];
  const tutHide = EB.tutHide = function tutHide() {
    const fg = EB.$('#tFinger'), rg = EB.$('#tRing'), el = EB.$('#tElem'), sk = EB.$('#bSkip');
    if (fg) fg.className = '';
    if (rg) rg.classList.remove('on');
    if (el) el.classList.remove('on');
    if (sk) sk.classList.remove('on');
  };
  function tutClearDummies() { G.fighters = G.fighters.filter(f => f.def.mon !== 'dummy'); }
  function tutDummy(x, y) {
    const def = Object.assign({}, MON.dummy, { mon: 'dummy', el: null });
    x = clamp(x, 60, G.map.w - 60); y = clamp(y, 80, G.map.h - 60);
    return addFighter(def, 9, x, y, { name: '' });
  }
  function tutOpenDir(p, d) {
    for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (!pointBlocked(x, y, 40) && x > 80 && x < G.map.w - 80 && y > 100 && y < G.map.h - 80) return a;
    }
    return 0;
  }
  function tutNext() {
    const T = G.tut, p = G.player;
    T.step++; T.n = 0; T.wait = 0; T.used = false;
    tutClearDummies();
    const st = TUT_STEPS[T.step];
    if (!st) { tutFinish(); return; }
    if (st === 'move') { const a = tutOpenDir(p, 380); T.tx = p.x + Math.cos(a) * 380; T.ty = p.y + Math.sin(a) * 380; }
    if (st === 'melee') { const a = tutOpenDir(p, 120); T.targets = [tutDummy(p.x + Math.cos(a) * 95, p.y + Math.sin(a) * 95)]; }
    if (st === 'shot') { const a = tutOpenDir(p, 340); T.targets = [tutDummy(p.x + Math.cos(a) * 320, p.y + Math.sin(a) * 320)]; }
    if (st === 'skill') { p.sp = 100; const a = tutOpenDir(p, 160); T.targets = [-0.5, 0, 0.5].map(o => tutDummy(p.x + Math.cos(a + o) * 110, p.y + Math.sin(a + o) * 110)); }
    if (st === 'guard') T.targets = [];
    if (st === 'elem') { T.targets = []; const te = EB.$('#tElem'); if (te) { te.innerHTML = EB.elemCycleSVG ? EB.elemCycleSVG(260) : ''; te.classList.add('on'); } T.wait = 4.2; T.last = true; }
    tutPoint(st);
  }
  function tutPoint(st) {
    const fg = EB.$('#tFinger'), rg = EB.$('#tRing');
    if (!fg || !rg) return;
    fg.className = ''; rg.classList.remove('on');
    const on = sel => {
      const btn = EB.$(sel); if (!btn) return;
      const r = btn.getBoundingClientRect();
      fg.style.left = (r.left + r.width / 2 - 20) + 'px'; fg.style.top = (r.top + r.height / 2 - 6) + 'px';
      fg.className = 'tap';
      rg.style.left = (r.left - 8) + 'px'; rg.style.top = (r.top - 8) + 'px'; rg.style.width = (r.width + 16) + 'px'; rg.style.height = (r.height + 16) + 'px';
      rg.classList.add('on');
    };
    if (st === 'move') {
      const jh = EB.$('#joyHint'); if (!jh) return;
      const r = jh.getBoundingClientRect();
      const T = G.tut, p = G.player, a = Math.atan2(T.ty - p.y, T.tx - p.x);
      fg.style.left = (r.left + r.width / 2 - 20) + 'px'; fg.style.top = (r.top + r.height / 2 - 6) + 'px';
      fg.style.setProperty('--dx', Math.round(Math.cos(a) * 60) + 'px'); fg.style.setProperty('--dy', Math.round(Math.sin(a) * 60) + 'px');
      fg.className = 'drag';
    }
    if (st === 'melee') on('#bAtk');
    if (st === 'shot') on('#bShot');
    if (st === 'guard') on('#bGuard');
    if (st === 'skill') on('#bSkill');
  }
  function tutDone() {
    const T = G.tut; if (T.wait > 0) return;
    T.wait = 1.2;
    const fg = EB.$('#tFinger'), rg = EB.$('#tRing'), c = EB.$('#tCheck');
    if (fg) fg.className = '';
    if (rg) rg.classList.remove('on');
    if (c) { c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }
    sfx('coin');
    const p = G.player;
    for (let i = 0; i < 24; i++) part(p.x, p.y, 30, rand(-200, 200), rand(-200, 200), rand(150, 350), rand(0.6, 1.1), rand(5, 9), pick(['#ffd34d', '#5dff9a', '#ffffff']), true);
  }
  function updateTutorial(dt) {
    const T = G.tut; if (!T) return;
    if (T.step < 0) { tutNext(); return; }
    if (T.wait > 0) { T.wait -= dt; if (T.wait <= 0) { if (T.last) tutFinish(); else tutNext(); } return; }
    const st = TUT_STEPS[T.step], p = G.player;
    if (st === 'move' && hyp(p.x - T.tx, p.y - T.ty) < 50) tutDone();
    if (st === 'skill' && T.used) { T.usedT = (T.usedT || 0) + dt; if (T.usedT > 1.3) { T.usedT = 0; tutDone(); } }
    if (st === 'skill' && !T.used && p.sp < 100) p.sp = 100;
  }
  EB.tutEvent = function tutEvent(kind) {
    const T = G && G.tut; if (!T || T.wait > 0) return;
    const st = TUT_STEPS[T.step];
    if (st === 'melee' && kind === 'mhit' && ++T.n >= 3) tutDone();
    if (st === 'shot' && kind === 'phit' && ++T.n >= 3) tutDone();
    if (st === 'guard' && kind === 'guard' && ++T.n >= 2) tutDone();
    if (st === 'skill' && kind === 'skill') T.used = true;
  };
  const tutFinish = EB.tutFinish = function tutFinish() {
    const first = EB.S && !EB.S.tut;
    if (EB.S) { EB.S.tut = true; if (first) EB.S.coins += 100; EB.save(); }
    tutHide();
    if (EB.goLobby) EB.goLobby();
    if (first) { sfx('win'); EB.toast('💰 +100'); }
  };

  /* ---------- 完場、結算、段位分 ---------- */
  const rankFFA = EB.rankFFA = () => G.fighters.filter(f => !f.def.mon).slice().sort((a, b) => (b.kills - a.kills) || (a.deaths - b.deaths) || (b.dmgDone - a.dmgDone));

  const playerWon = EB.playerWon = function playerWon() {
    if (!G) return false;
    const p = G.player; if (!p) return false;
    if (G.mode === 'ffa' || G.mode === 'lucky3') return rankFFA()[0] === p;
    if (G.mode === 'duel') return G.rounds[p.team] > G.rounds[1 - p.team];
    if (['team', 'soccer', 'hockey', 'king', 'symbol', 'assault', 'snowball', 'dodgeball', 'crystal'].includes(G.mode)) return G.score[p.team] > G.score[1 - p.team];
    if (G.mode === 'race') return p.finished && G.fighters.every(o => o === p || !o.finished || p.finishT <= o.finishT);
    if (G.mode === 'surv') return G.wave >= 5;
    if (G.mode === 'skel_surv') return G.t >= 60;
    if (G.mode.startsWith('quest_')) return !!G.questWon;
    if (G.mode === 'tower') return !!G.towerWon || G.floor > (G.opts.floor || 1);
    return true;
  };

  function computeReward() {
    const S = EB.S, p = G.player;
    let coins = 0, rp = 0, win = playerWon(), rank = 0;
    if (G.mode === 'ffa' || G.mode === 'lucky3') {
      rank = rankFFA().indexOf(p) + 1;
      coins = [0, 110, 75, 55, 42, 35, 30][rank] + p.kills * 5;
      rp = [0, 45, 25, 10, 0, -5, -10][rank];
    } else if (G.mode === 'duel') {
      coins = (win ? 115 : 45) + G.rounds[p.team] * 20;
      rp = win ? 40 : 5;
    } else if (['team', 'king', 'symbol', 'assault', 'snowball', 'dodgeball', 'crystal'].includes(G.mode)) {
      const my = G.score[p.team], th = G.score[1 - p.team];
      coins = (win ? 100 : my === th ? 65 : 45) + p.kills * 5;
      rp = win ? 35 : 6;
    } else if (G.mode === 'soccer' || G.mode === 'hockey') {
      const my = G.score[p.team], th = G.score[1 - p.team];
      coins = (win ? 100 : my === th ? 65 : 45) + p.goals * 15;
      rp = win ? 35 : 6;
    } else if (G.mode === 'race') {
      const order = G.fighters.slice().sort((a, b) => (b.lap - a.lap) || (b.wp - a.wp));
      rank = order.indexOf(p) + 1;
      coins = [0, 110, 75, 55, 40][rank];
      rp = [0, 40, 20, 8, 0][rank];
    } else if (G.mode === 'surv') {
      const w = Math.max(0, G.wave - (G.waveState === 'fight' ? 1 : 0));
      coins = w * 15 + G.coinsGot; rp = w * 5;
    } else if (G.mode === 'skel_surv') {
      coins = Math.round(G.t * 0.7) + G.monKills * 2;
      rp = Math.round(G.t * 0.35);
    } else if (G.mode.startsWith('quest_')) {
      const ql = 1 + ((G.questLv || 1) - 1) * 0.45;
      coins = Math.round(((win ? 150 : 40) + G.coinsGot) * ql);
      rp = Math.round((win ? 50 : 10) * ql);
    } else if (G.mode === 'tower') {
      coins = G.coinsGot + (G.towerWon ? 200 : 0);
      rp = (G.floor - (G.opts.floor || 1)) * 12;
    }

    const chMul = (G.channel && G.channel.mul) || 1;
    const dbl = S && S.buffs && S.buffs.doubleMatch > 0 ? 2 : 1;
    const superS = S && S.buffs && S.buffs.superSilver > 0 ? 3 : 1;
    const masterC = S && S.buffs && S.buffs.masterCard > 0 ? 1.5 : 1;
    const isPvE = G.mode === 'surv' || G.mode === 'tower' || G.mode === 'skel_surv' || G.mode.startsWith('quest_');
    const qMul = (isPvE && p && p.mods.questMul > 1) ? p.mods.questMul : 1;
    const totMul = chMul * dbl * (superS > 1 ? superS : masterC) * qMul;
    coins = Math.round(coins * totMul);
    rp = Math.max(0, Math.round(rp * totMul));

    let nw = 1 + (win ? 1 : 0);
    if (G.mode === 'surv') nw = 1 + Math.floor(Math.max(0, G.wave - 1) / 3);
    const white = [];
    for (let i = 0; i < nw; i++) white.push(pick(EL_IDS));
    for (const el of (G.spiritsGot || [])) white.push(el);
    let card = null;
    if (Math.random() < (win ? 0.24 : 0.1)) {
      card = Math.random() < 0.22 ? EB.newPetCard() : EB.newCard();
    }
    return { coins, rp, win, rank, white, card, chMul, dbl, superS, masterC, qMul, spiritCount: (G.spiritsGot || []).length };
  }

  const endMatch = EB.endMatch = function endMatch(why) {
    if (G.over) return;
    G.over = true; G.endT = G.headless ? 0 : 1.5; G.why = why;
    if (!G.headless) { banner(G.mode.startsWith('quest_') && playerWon() ? 'SUCCESS!!' : '完場！'); sfx(playerWon() ? 'win' : 'lose'); }
    if (G.headless) { G.shown = true; return; }
    const S = EB.S;
    const prevRank = EB.rankOf(S.rp);
    const R = G.reward = computeReward();
    S.coins += R.coins;
    S.rp = Math.max(0, (S.rp || 0) + R.rp);
    const newRank = EB.rankOf(S.rp);
    R.rankUp = newRank.minRp > prevRank.minRp ? newRank : null;
    if (R.rankUp) sfx('rankup');
    if (S.buffs.doubleMatch > 0) S.buffs.doubleMatch--;
    if (S.buffs.superSilver > 0) S.buffs.superSilver--;
    if (S.buffs.masterCard > 0) S.buffs.masterCard--;
    for (const e of R.white) EB.addWhite(e, 1);
    if (R.card) S.cards.push(R.card);

    R.expired = [];
    for (const c of EB.equipped()) if (c && c.gold) { c.gold--; if (c.gold <= 0) { c.gold = 0; R.expired.push(c); } }
    S.st.m++; if (R.win) S.st.w++;
    if (G.player) S.st.ko += G.player.kills;
    if (G.mode === 'surv') S.st.best = Math.max(S.st.best, G.wave - (G.waveState === 'fight' ? 1 : 0));
    if (G.mode === 'skel_surv') S.skelBest = Math.max(S.skelBest || 0, Math.floor(G.t));
    if (G.mode.startsWith('quest_') && R.win) S.questCleared[G.mode] = true;
    EB.save();
    if (EB.REC) EB.REC.finish(R.win);
  };

  /* ---------- 粒子、飄字工具 ---------- */
  function part(x, y, z, vx, vy, vz, life, size, color, glow, grav = 1) {
    if (!G || G.headless || G.parts.length > 700 * G.q) return;
    G.parts.push({ x, y, z, vx, vy, vz, life, max: life, size, color, glow, grav });
  }
  function addText(x, y, txt, col, sc = 1, life = 0.8) {
    if (!G || G.headless) return;
    G.texts.push({ x, y, txt, col, sc, life, max: life });
    if (G.texts.length > 40) G.texts.shift();
  }
  EB.part = part; EB.addText = addText;

  function updateFX(dt) {
    for (const p of G.parts) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 900 * p.grav * dt;
      if (p.z < 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.6; p.vy *= 0.6; }
      const d = Math.exp(-dt * 2.5); p.vx *= d; p.vy *= d;
    }
    G.parts = G.parts.filter(p => p.life > 0);
    for (const t of G.texts) t.life -= dt;
    G.texts = G.texts.filter(t => t.life > 0);
    for (const e of G.fx) e.life -= dt;
    if (G.fx.length) G.fx = G.fx.filter(e => e.life > 0);
    for (const g of G.ghosts) g.life -= dt;
    if (G.ghosts.length) G.ghosts = G.ghosts.filter(g => g.life > 0);
    if (G.footsteps && G.footsteps.length) {
      for (const s of G.footsteps) s.t -= dt;
      G.footsteps = G.footsteps.filter(s => s.t > 0);
    }
    for (const f of G.feed) f.t -= dt;
    if (G.feed.length && G.feed[G.feed.length - 1].t <= 0) {
      G.feed = G.feed.filter(f => f.t > 0);
      if (EB.HUD) EB.HUD.feedDirty = true;
    }
  }

  /* ---------- 本機對戰重播錄影與播放器 ---------- */
  EB.REC = {
    frames: [], acc: 0, active: false, meta: null,
    begin() {
      this.frames = []; this.acc = 0; this.active = true;
      this.meta = { id: Date.now(), mode: G.mode, map: G.map.id, chId: G.channel.id, title: `${G.mdef.name} · ${G.map.name}`, at: Date.now() };
    },
    tick(dt) {
      if (!this.active || !G) return;
      this.acc += dt;
      if (this.acc < 1 / 15) return;
      this.acc = 0;
      if (this.frames.length >= 2700) return;
      this.frames.push({
        t: Math.round(G.t * 100) / 100,
        time: Math.round(G.time * 10) / 10,
        sc: [Math.round(G.score[0]), Math.round(G.score[1])],
        f: G.fighters.filter(f => !f.dead).map(f => [
          f.id, Math.round(f.x), Math.round(f.y), Math.round(f.z || 0),
          Math.round(f.face * 100) / 100, Math.round(f.hp), f.maxHp,
          f.swing > 0 ? 1 : f.moving ? 2 : 0, f.team, f.def.mon ? 'm:' + f.def.mon : f.def.id,
          f.pal || 0, f.isKing ? 1 : 0, f.player ? 1 : 0, f.name, f.def.el || 'fire',
        ]),
        pr: G.projs.map(p => [Math.round(p.x), Math.round(p.y), Math.round(p.h || 18), p.k, p.el || '', p.r, Math.round(p.vx), Math.round(p.vy)]),
        b: G.ball ? [Math.round(G.ball.x), Math.round(G.ball.y), Math.round(G.ball.z || 0), G.ball.puck ? 1 : 0] : null,
      });
    },
    finish(win) {
      if (!this.active || this.frames.length < 15) { this.active = false; return; }
      this.active = false;
      const rec = Object.assign({}, this.meta, { dur: Math.round(G.t), win: !!win, frames: this.frames });
      EB.REPLAY_DB.save(rec);
      EB.lastReplayId = rec.id;
    },
  };

  EB.PLAY = {
    rec: null, idx: 0, paused: false, spd: 1, acc: 0, camIdx: 0,
    start(rec) {
      if (!rec || !rec.frames || !rec.frames.length) return false;
      this.rec = rec; this.idx = 0; this.paused = false; this.spd = 1; this.acc = 0; this.camIdx = 0;
      const mdef = MODES[rec.mode] || MODES.ffa;
      G = {
        mode: rec.mode, mdef, replay: true, t: 0, time: 0,
        fighters: [], projs: [], zones: [], parts: [], texts: [], pickups: [], orbs: [], spirits: [], footsteps: [], feed: [], weather: [],
        score: [0, 0], over: false, shake: 0, q: 1, player: null, ball: null, symbols: [],
        hs: 0, slowT: 0, flashT: 0, zoomP: 0, ckx: 0, cky: 0, cutin: null,
        map: EB.buildMap(rec.mode, rec.map),
      };
      if (EB.renderGround) G.ground = EB.renderGround(G.map);
      this.applyFrame(0);
      return true;
    },
    applyFrame(i) {
      const fr = this.rec.frames[clamp(i, 0, this.rec.frames.length - 1)];
      G.t = fr.t; G.time = fr.time; G.score[0] = fr.sc[0]; G.score[1] = fr.sc[1];
      G.fighters = fr.f.map(a => {
        const isMon = String(a[9]).startsWith('m:');
        const def = isMon ? Object.assign({}, MON[a[9].slice(2)], { mon: a[9].slice(2), el: a[14] }) : (CHM[a[9]] || CH[0]);
        return {
          id: a[0], def, x: a[1], y: a[2], z: a[3], face: a[4], aim: a[4], hp: a[5], maxHp: a[6],
          swing: a[7] === 1 ? 0.2 : 0, swMax: 0.4, moving: a[7] === 2, walk: fr.t * 10,
          team: a[8], pal: a[10], isKing: !!a[11], player: !!a[12], name: a[13], r: def.r || 18,
          dead: false, st: {}, mods: EB.MODS0(), sk: null,
        };
      });
      G.projs = fr.pr.map(p => ({ x: p[0], y: p[1], h: p[2], k: p[3], el: p[4], r: p[5], vx: p[6], vy: p[7], spin: fr.t * 8, prof: '' }));
      G.ball = fr.b ? { x: fr.b[0], y: fr.b[1], z: fr.b[2], r: 14, rot: fr.t * 6, puck: !!fr.b[3] } : null;
      const cams = G.fighters.filter(f => !f.def.mon);
      G.player = cams[this.camIdx % Math.max(1, cams.length)] || G.fighters[0] || null;
    },
    step(dt) {
      if (!this.rec || this.paused) return;
      this.acc += dt * this.spd;
      while (this.acc >= 1 / 15) {
        this.acc -= 1 / 15;
        this.idx++;
        if (this.idx >= this.rec.frames.length) { this.idx = this.rec.frames.length - 1; this.paused = true; break; }
      }
      this.applyFrame(this.idx);
    },
  };
})();
