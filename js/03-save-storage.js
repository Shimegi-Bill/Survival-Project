/* ============================================================
   元素亂鬥 — 存檔管理、舊存檔遷移、卡片計算、IndexedDB 重播庫
   ============================================================ */
(function () {
  'use strict';
  const EB = window.EB = window.EB || {};
  const { pick, randi, clamp, todayKey, EL_IDS, EL, KIND, KINDS, CARD_DB, STAT_N, lvScale, PASS, PASS_OF, FXD, FX_OF, ATK_FX, PETS, PETM, ACT_BASE, CHM, KEY_PRESETS } = EB;

  const SAVE_KEY = EB.SAVE_KEY = 'eb_save_v1';

  const DEF_SAVE = EB.DEF_SAVE = () => ({
    coins: 260,
    unlocked: ['blaze', 'bubble', 'gale', 'rock'],
    ch: 'blaze',
    palettes: {},
    cards: [],
    equip: [null, null, null, null], // [武器, 防具, 魔法, 寵物]
    white: { fire: 0, water: 0, wind: 0, earth: 0 },
    cardVer: 6,
    invPages: 1, // 1..4 頁（每頁 21 格，最多 84 格）
    daily: '',
    onboarded: false,
    channel: 'beginner',
    rp: 0,
    scrolls: { hp: 3, mp: 2, shield: 2, bp: 1, rage: 0, cleanse: 0, blink: 0, bomb: 0 },
    scrollEquip: ['hp', 'mp', 'shield'],
    synthCards: { free_all: 1, free_s1: 1, free_s2: 1, reroll_s1_val: 0, reroll_s2_val: 0, reroll_s2_rate: 0 },
    buffs: { doubleMatch: 0, synthProtect: 0, superSilver: 0, masterCard: 0 },
    customNames: { ch: {}, pet: {}, rank: {} },
    cosmetics: { owned: [], equip: { hat: null, cape: null, aura: null } },
    towerBest: 0,
    skelBest: 0,
    questCleared: {},
    set: {
      sfx: true, bgm: true, sfxVol: 80, bgmVol: 70, showFps: false, assist: true, lite: false,
      ctrlMode: 'type2', // 預設型別 2：經典轉身前進
      autoAtk: false,
      keyPreset: 'classic',
      customKeys: Object.assign({}, KEY_PRESETS.classic),
    },
    tut: false,
    diff: 'normal',
    st: { m: 0, w: 0, best: 0, goals: 0, ko: 0 },
    cid: 1,
  });

  EB.S = DEF_SAVE();

  /* ---------- 卡片與數值計算 ---------- */
  EB.passGroup = k => KIND[k] && KIND[k].cat === 'wpn' ? 'wpn' : k;
  EB.fxGroup = k => KIND[k] && KIND[k].cat === 'wpn' ? KIND[k].type : k;

  const rollSkill = EB.rollSkill = function rollSkill(c, slot, notId) {
    if (c.k === 'pet') return null;
    if (slot === 1 && c.k !== 'magic') {
      const list = (PASS_OF[EB.passGroup(c.k)] || []).filter(x => x !== notId);
      if (!list.length) return null;
      const id = pick(list);
      return { id, v: pick(PASS[id][1]) };
    }
    const list = (FX_OF[EB.fxGroup(c.k)] || []).filter(x => x !== notId);
    if (!list.length) return null;
    const id = pick(list);
    return { id, v: pick(FXD[id][1]), ch: randi(2, Math.max(2, c.lv * 4)) };
  };

  EB.newCard = function newCard(o = {}) {
    if (o.k === 'pet' || o.petId) return EB.newPetCard(o);
    const k = o.k || pick(KINDS);
    const c = { id: EB.S.cid++, k, el: o.el || pick(EL_IDS), lv: o.lv || 1, gold: o.gold || 0 };
    c.s1 = rollSkill(c, 1);
    c.s2 = rollSkill(c, 2);
    return c;
  };

  EB.newPetCard = function newPetCard(o = {}) {
    const p = o.petId ? PETM[o.petId] : pick(o.el ? PETS.filter(x => x.el === o.el) : PETS);
    return { id: EB.S.cid++, k: 'pet', petId: p.id, el: p.el, lv: o.lv || 1, gold: o.gold || 0, s1: null, s2: null };
  };

  EB.cardName = c => c.k === 'pet' ? (PETM[c.petId] ? EB.petName(PETM[c.petId]) : '寵物') : `${EL[c.el].name} ${KIND[c.k].name}`;
  EB.cardIcon = c => c.k === 'pet' ? (PETM[c.petId] ? PETM[c.petId].icon : '🐾') : (KIND[c.k] ? KIND[c.k].icon : '🃏');
  EB.isPass = sk => sk && PASS[sk.id];

  EB.skillText = function skillText(sk, c) {
    if (!sk) return '（冇）';
    if (PASS[sk.id]) {
      if (PASS[sk.id][2]) return `${PASS[sk.id][0]} +${sk.v}`;
      return `${PASS[sk.id][0]} ${Math.round(sk.v * c.lv * 10) / 10}%`;
    }
    const [n] = FXD[sk.id], ch = `（觸發 ${Math.round(sk.ch / 2 * 10) / 10}%）`;
    if (sk.id === 'poison') return `${n} 每秒 ${sk.v}${ch}`;
    if (sk.id === 'reflect') return `${n} ${sk.v}%${ch}`;
    if (!sk.v) return n + ch;
    const sec = ['barrier', 'cloak', 'haste', 'attract', 'evilEye'].includes(sk.id) ? sk.v : sk.v / 2;
    return `${n} ${sec} 秒${ch}`;
  };

  EB.rerollSkillVal = function rerollSkillVal(c, slot) {
    const sk = c && c['s' + slot];
    if (!sk) return false;
    const def = PASS[sk.id] || FXD[sk.id];
    if (!def || !def[1] || !def[1].length) return false;
    const vals = def[1], diff = vals.filter(x => x !== sk.v);
    sk.v = diff.length ? pick(diff) : pick(vals);
    return true;
  };

  EB.rerollSkillRate = function rerollSkillRate(c, slot) {
    const sk = c && c['s' + slot];
    if (!sk || !FXD[sk.id]) return false;
    const hi = Math.max(2, c.lv * 4), old = sk.ch;
    let next = randi(2, hi);
    if (hi > 2 && next === old) next = old >= hi ? hi - 1 : old + 1;
    sk.ch = next;
    return true;
  };

  EB.cardStats = function cardStats(c) {
    if (c.k === 'pet') {
      const p = PETM[c.petId];
      if (!p) return [];
      const mult = lvScale(1, c.lv);
      return [`被動隨等級提升（×${mult.toFixed(2)}）：${p.desc}`];
    }
    const st = CARD_DB[c.el + ':' + c.k] || {};
    return Object.entries(st).map(([k, v]) => {
      const x = lvScale(v, c.lv);
      return `${STAT_N[k][x < 0 ? 1 : 0]} ${Math.abs(x)}%`;
    });
  };

  EB.equipped = () => EB.CATS.map((cat, i) => EB.S.cards.find(c => c.id === EB.S.equip[i]) || null);

  EB.actRate = function actRate(c, ch, eq) {
    let r = (ACT_BASE[KIND[c.k].cat] || 70) + (c.gold ? 10 : 0) + (c.el === ch.el ? 10 : 0);
    const core = eq ? eq.slice(0, 3) : null;
    if (core && core.every(Boolean)) {
      if (core.every(x => x.el === core[0].el)) r += 10;
      if (core.every(x => x.gold)) r += 10;
    }
    const petC = eq && eq[3];
    if (petC && c.k !== 'pet') {
      if (petC.el === ch.el) r += 5;
      const pDef = PETM[petC.petId];
      if (pDef && pDef.pass && pDef.pass.magRate && c.k === 'magic') r += pDef.pass.magRate;
    }
    return Math.min(100, r);
  };

  EB.fuseCost = c => ({ white: c.lv, coins: 40 * c.lv });
  EB.fuseRate = c => Math.min(100, (100 - 10 * c.lv) * (c.gold ? 2 : 1));
  EB.SKILL_COST = { white: 2, coins: 60 };
  EB.invCapacity = () => (EB.S.invPages || 1) * 21;

  EB.MODS0 = () => ({
    mel: 1, shot: 1, skill: 1, mag: 1,
    melTime: 1, shotTime: 1, magTime: 1,
    melDelay: 1, shotDelay: 1, magDelay: 1, magWait: 1,
    shotSpd: 1, mpCost: 1, mpReg: 1, bpCost: 1, bpReg: 1,
    regen: 0, takenMel: 1, takenRng: 1, kbDeal: 1, kbTaken: 1, ccTaken: 1,
    spd: 1, accel: 1, guardDur: 1, guardRec: 1, guardKb: 1, guardDmg: 1,
    hp: 1, sp: 1, critFlat: 0, critCh: 0, magRefund: false, questMul: 1, hasBoots: false,
    fx: [], magic: null, pet: null,
  });

  function cardStatMods(m, c) {
    if (c.k === 'pet') {
      const p = PETM[c.petId]; if (!p) return;
      const sc = (c.lv + 3) / 12;
      if (p.pass.dmg) { m.mel *= 1 + p.pass.dmg * sc; m.shot *= 1 + p.pass.dmg * sc; }
      if (p.pass.mel) m.mel *= 1 + p.pass.mel * sc;
      if (p.pass.kbDeal) m.kbDeal *= 1 + p.pass.kbDeal * sc;
      if (p.pass.spd) m.spd *= 1 + p.pass.spd * sc;
      if (p.pass.regen) m.regen += p.pass.regen * sc;
      if (p.pass.mpReg) m.mpReg *= 1 + p.pass.mpReg * sc;
      if (p.pass.bpReg) m.bpReg *= 1 + p.pass.bpReg * sc;
      if (p.pass.takenDn) { m.takenMel *= 1 - p.pass.takenDn * sc; m.takenRng *= 1 - p.pass.takenDn * sc; }
      if (p.pass.atkSpd) { m.melTime *= 1 - p.pass.atkSpd * sc; m.shotTime *= 1 - p.pass.atkSpd * sc; }
      if (p.pass.shotSpd) m.shotSpd *= 1 + p.pass.shotSpd * sc;
      if (p.pass.hp) m.hp *= 1 + p.pass.hp * sc;
      if (p.pass.guardDur) m.guardDur *= 1 + p.pass.guardDur * sc;
      if (p.pass.ccTakenDn) m.ccTaken *= 1 - p.pass.ccTakenDn * sc;
      if (p.pass.critCh) m.critCh += p.pass.critCh * sc;
      if (p.pass.magRefund) m.magRefund = true;
      if (p.pass.questMul) m.questMul = Math.max(m.questMul, p.pass.questMul);
      if (p.pass.sp) m.sp *= 1 + p.pass.sp * sc;
      m.pet = { def: p, lv: c.lv };
      return;
    }
    const st = CARD_DB[c.el + ':' + c.k] || {}, K = KIND[c.k], cat = K.cat;
    if (c.k === 'boots') m.hasBoots = true;
    const typeDmg = f => { if (K.type === 'mel') m.mel *= f; else m.shot *= f; };
    const typeTime = f => { if (K.type === 'mel') m.melTime *= f; else m.shotTime *= f; };
    const typeDelay = f => { if (K.type === 'mel') m.melDelay *= f; else m.shotDelay *= f; };
    for (const key in st) {
      const v = lvScale(st[key], c.lv) / 100;
      switch (key) {
        case 'ad': if (cat === 'wpn') typeDmg(1 + v); else if (cat === 'arm') { if (v > 0) { m.mel *= 1 + v; m.shot *= 1 + v; } } else m.mag *= 1 + v; break;
        case 'at': if (cat === 'wpn') typeTime(1 + v); else if (cat === 'mag') m.magTime *= 1 + v; break;
        case 'as': if (cat === 'mag') m.magTime /= 1 + v; else { m.melTime /= 1 + v; m.shotTime /= 1 + v; } break;
        case 'dl': if (cat === 'wpn') typeDelay(1 + v); else if (cat === 'arm') { m.melDelay *= 1 + v; m.shotDelay *= 1 + v; } else m.magDelay *= 1 + v; break;
        case 'aw': m.magWait *= 1 + v; break;
        case 'ws': if (K.type === 'rng') m.shotSpd *= 1 + v; break;
        case 'mc': m.mpCost *= 1 + v; break;
        case 'ms': m.spd *= 1 + v / 3; break;
        case 'ac': m.accel *= 1 + v; break;
        case 'bc': m.bpCost *= 1 + v; break;
        case 'br': m.bpReg *= 1 + v; break;
        case 'hr': m.regen += v * 100 / 60; break;
        case 'mr': m.mpReg *= 1 + v; break;
        case 'dt': m.guardDur *= 1 + v; break;
        case 'et': m.guardRec *= 1 - v; break;
        case 'vr': m.kbTaken *= 1 + v / 2; break;
      }
    }
    const sk = c.s1;
    if (EB.isPass(sk)) {
      const x = sk.v * c.lv / 100;
      switch (sk.id) {
        case 'dmgUp': typeDmg(1 + x); break;
        case 'dmgDn': typeDmg(1 - x); break;
        case 'timeDn': typeTime(1 - x); break;
        case 'kbUp': m.kbDeal *= 1 + x; break;
        case 'mcDn': m.mpCost *= 1 - x; break;
        case 'critFlat': m.critFlat += sk.v; break;
        case 'takenDn': m.takenMel *= 1 - x; m.takenRng *= 1 - x; break;
        case 'takenUp': m.takenMel *= 1 + x; m.takenRng *= 1 + x; break;
        case 'kbTakenDn': m.kbTaken *= 1 - x; break;
        case 'hurtDn': m.ccTaken *= 1 - x; break;
        case 'guardRecDn': m.guardRec *= 1 - x; break;
        case 'guardDurUp': m.guardDur *= 1 + x; break;
        case 'guardKbDn': m.guardKb *= 1 - x; break;
        case 'guardDmgDn': m.guardDmg *= 1 - x; break;
        case 'hurtKbDn': m.ccTaken *= 1 - x; m.kbTaken *= 1 - x; break;
        case 'hpReg': m.regen += sk.v * c.lv / 30; break;
        case 'hpRegDn': m.regen -= sk.v * c.lv / 30; break;
        case 'mpReg': m.mpReg *= 1 + x; break;
        case 'bpReg': m.bpReg *= 1 + x; break;
        case 'allReg': m.regen += sk.v * c.lv / 30; m.mpReg *= 1 + x; m.bpReg *= 1 + x; break;
        case 'accel': m.accel *= 1 + x; break;
        case 'maxSpd': m.spd *= 1 + x / 3; break;
        case 'maxSpdDn': m.spd *= 1 - x / 3; break;
        case 'bpDn': m.bpCost *= 1 - x; break;
        case 'accBp': m.accel *= 1 + x; m.bpCost *= 1 - x; break;
      }
    }
    if (c.k === 'magic') m.magic = { el: c.el, lv: c.lv };
    for (const s of [c.s1, c.s2]) if (s && FXD[s.id]) m.fx.push({ id: s.id, v: s.v, ch: s.ch, src: cat, type: K.type || c.k });
  }

  EB.equipMods = function equipMods(cards) {
    const m = EB.MODS0();
    for (const c of cards) if (c) cardStatMods(m, c);
    for (const k of ['melTime', 'shotTime', 'magTime', 'melDelay', 'shotDelay', 'magDelay', 'magWait']) m[k] = clamp(m[k], 0.4, 2.5);
    m.mpCost = clamp(m.mpCost, 0.3, 2); m.bpCost = clamp(m.bpCost, 0.3, 2);
    m.mpReg = clamp(m.mpReg, 0.4, 3); m.bpReg = clamp(m.bpReg, 0.4, 3);
    m.kbTaken = clamp(m.kbTaken, 0.15, 2); m.ccTaken = clamp(m.ccTaken, 0.3, 1.5);
    m.guardDur = clamp(m.guardDur, 0.5, 3); m.guardRec = clamp(m.guardRec, 0.5, 2.5);
    m.guardKb = clamp(m.guardKb, 0.25, 1.5); m.guardDmg = clamp(m.guardDmg, 0.25, 1.5);
    m.spd = clamp(m.spd, 0.7, 1.6); m.accel = clamp(m.accel, 0.5, 2.5);
    m.takenMel = clamp(m.takenMel, 0.4, 1.5); m.takenRng = clamp(m.takenRng, 0.4, 1.5);
    m.regen = Math.max(0, m.regen); m.shotSpd = clamp(m.shotSpd, 0.6, 1.8);
    m.hp = clamp(m.hp, 0.7, 1.6); m.critCh = clamp(m.critCh, 0, 0.5); m.sp = clamp(m.sp, 0.7, 2.0);
    return m;
  };

  EB.rollEquip = function rollEquip(ch) {
    const eq = EB.equipped();
    return eq.map((c, i) => {
      if (!c) return null;
      const rate = EB.actRate(c, ch, eq);
      return { c, cat: EB.CATS[i], rate, on: Math.random() * 100 < rate };
    }).filter(Boolean);
  };

  const addWhite = EB.addWhite = function addWhite(el, n = 1) {
    EB.S.white[el] = (EB.S.white[el] || 0) + n;
  };

  EB.starterCards = function starterCards() {
    for (const k of ['sword', 'boots', 'magic']) EB.S.cards.push(EB.newCard({ k }));
    const pet = EB.newPetCard({ petId: 'pet_fox' });
    EB.S.cards.push(pet);
    EB.S.equip = EB.S.cards.slice(-4).map(c => c.id);
    EL_IDS.forEach(e => addWhite(e, 2));
  };

  /* ---------- 讀取同儲存 ---------- */
  EB.loadSave = function loadSave() {
    const base = DEF_SAVE();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        EB.S = Object.assign(base, d);
        EB.S.set = Object.assign(DEF_SAVE().set, d.set || {});
        EB.S.set.customKeys = Object.assign({}, KEY_PRESETS.classic, (d.set && d.set.customKeys) || {});
        EB.S.st = Object.assign(DEF_SAVE().st, d.st || {});
        EB.S.scrolls = Object.assign(DEF_SAVE().scrolls, d.scrolls || {});
        EB.S.synthCards = Object.assign(DEF_SAVE().synthCards, d.synthCards || {});
        EB.S.buffs = Object.assign(DEF_SAVE().buffs, d.buffs || {});
        EB.S.palettes = Object.assign({}, d.palettes || {});
        EB.S.questCleared = Object.assign({}, d.questCleared || {});
        const cn = d.customNames || {};
        EB.S.customNames = {
          ch: Object.assign({}, cn.ch || {}),
          pet: Object.assign({}, cn.pet || {}),
          rank: Object.assign({}, cn.rank || {}),
        };
        const co = d.cosmetics || {};
        EB.S.cosmetics = {
          owned: Array.isArray(co.owned) ? co.owned.slice() : [],
          equip: Object.assign({ hat: null, cape: null, aura: null }, co.equip || {}),
        };
        EB.S.set.sfxVol = clamp(EB.S.set.sfxVol == null ? 80 : +EB.S.set.sfxVol, 0, 100);
        EB.S.set.bgmVol = clamp(EB.S.set.bgmVol == null ? 70 : +EB.S.set.bgmVol, 0, 100);
      } else {
        EB.S = base;
      }
    } catch (e) {
      EB.S = DEF_SAVE();
    }

    const S = EB.S;
    if (!Array.isArray(S.cards)) S.cards = [];
    S.white = Object.assign({ fire: 0, water: 0, wind: 0, earth: 0 }, S.white || {});

    // 相容舊版存檔遷移（v1/v2/v3/v4/v5 -> v6）
    if (!S.cardVer || S.cardVer < 2) {
      for (const c of S.cards) if (c.t) addWhite(c.el || pick(EL_IDS), c.lv || 1);
      S.cards = S.cards.filter(c => c.k && KIND[c.k]);
      S.cid = Math.max(S.cid || 1, ...S.cards.map(c => (c.id || 0) + 1), 1);
      S.equip = [null, null, null, null];
      if (!S.cards.length) EB.starterCards();
      S.cardVer = 2;
    }
    if (S.cardVer === 2) {
      const MAP = { staff: 'wand', mail: 'armor', heal: 'magic', spirit: 'magic', power: 'magic' };
      for (const c of S.cards) {
        if (MAP[c.k]) c.k = MAP[c.k];
        delete c.sub;
        if (c.k !== 'pet' && !c.s1 && KIND[c.k]) { c.s1 = rollSkill(c, 1); c.s2 = rollSkill(c, 2); }
      }
      S.cardVer = 3;
    }
    if (S.cardVer === 3) {
      // v3 -> v4：擴展至 4 卡槽（寵物卡）同補發新手寵物
      S.cardVer = 4;
    }
    if (S.cardVer === 4) {
      // v4 -> v5：加入 6 款精密合成卡與自訂名稱庫
      S.cardVer = 5;
    }
    if (S.cardVer === 5) {
      // v5 -> v6：加入音量滑桿、引導狀態與原創飾品庫（舊玩家升級預設已完成引導）
      S.onboarded = true;
      S.cardVer = 6;
    }

    S.cards = S.cards.filter(c => c && c.k && KIND[c.k] && (c.k !== 'pet' || PETM[c.petId]));
    S.cid = Math.max(S.cid || 1, ...S.cards.map(c => (c.id || 0) + 1), 1);

    if (!S.cards.length) {
      EB.starterCards();
    } else if (!S.cards.some(c => c.k === 'pet')) {
      const pet = EB.newPetCard({ petId: 'pet_fox' });
      S.cards.push(pet);
      if (!Array.isArray(S.equip)) S.equip = [null, null, null, null];
      while (S.equip.length < 4) S.equip.push(null);
      if (S.equip[3] == null) S.equip[3] = pet.id;
    }

    if (!Array.isArray(S.equip)) S.equip = [null, null, null, null];
    while (S.equip.length < 4) S.equip.push(null);
    S.equip = S.equip.slice(0, 4).map((id, i) => {
      if (id == null) return null;
      const c = S.cards.find(x => x.id === id);
      return c && KIND[c.k].cat === EB.CATS[i] ? id : null;
    });

    if (!Array.isArray(S.scrollEquip) || S.scrollEquip.length !== 3) S.scrollEquip = ['hp', 'mp', 'shield'];
    S.scrollEquip = S.scrollEquip.map((sid, i) => EB.SCROLLM[sid] ? sid : ['hp', 'mp', 'shield'][i]);
    if (!Array.isArray(S.unlocked) || !S.unlocked.length) S.unlocked = ['blaze', 'bubble', 'gale', 'rock'];
    if (!CHM[S.ch] || !S.unlocked.includes(S.ch)) S.ch = 'blaze';
    if (!EB.CH_MAP[S.channel]) S.channel = 'beginner';
    S.invPages = clamp(S.invPages || 1, 1, 4);
  };

  EB.botEquipMods = function botEquipMods(chDef, lv) {
    const m = EB.MODS0();
    const n = clamp(+lv || 0, 0, 9);
    if (!n) return m;
    m.mel = 1 + n * 0.022;
    m.shot = 1 + n * 0.022;
    m.takenMel = 1 - n * 0.015;
    m.takenRng = 1 - n * 0.015;
    m.spd = 1 + n * 0.012;
    m.hp = 1 + n * 0.025;
    return m;
  };

  EB.save = function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(EB.S)); } catch (e) {}
  };

  /* ---------- IndexedDB 對戰重播（最多留最近 10 場 ＋ JSON 匯出／匯入） ---------- */
  function openRepDB() {
    return new Promise((ok, no) => {
      try {
        const r = indexedDB.open('eb_replays', 1);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('list')) db.createObjectStore('list', { keyPath: 'id' });
        };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      } catch (e) { no(e); }
    });
  }
  async function repTx(mode, fn) {
    const db = await openRepDB();
    return new Promise((ok, no) => {
      const tx = db.transaction('list', mode), st = tx.objectStore('list'), r = fn(st);
      tx.oncomplete = () => ok(r && r.result);
      tx.onerror = () => no(tx.error);
    });
  }
  EB.REPLAY_DB = {
    async list() {
      try {
        const all = await repTx('readonly', st => st.getAll());
        return (all || []).sort((a, b) => b.at - a.at).map(({ id, title, mode, map, at, dur, win, chId }) => ({ id, title, mode, map, at, dur, win, chId }));
      } catch (e) { return []; }
    },
    async get(id) {
      try { return await repTx('readonly', st => st.get(id)); } catch (e) { return null; }
    },
    async save(rec) {
      try {
        await repTx('readwrite', st => st.put(rec));
        const all = (await repTx('readonly', st => st.getAll())) || [];
        if (all.length > 10) {
          all.sort((a, b) => a.at - b.at);
          const del = all.slice(0, all.length - 10);
          await repTx('readwrite', st => { del.forEach(x => st.delete(x.id)); });
        }
        return true;
      } catch (e) { return false; }
    },
    async remove(id) {
      try { await repTx('readwrite', st => st.delete(id)); } catch (e) {}
    },
    async exportJSON(id) {
      const rec = await this.get(id);
      if (!rec) return null;
      return JSON.stringify(Object.assign({ ebReplayVer: 1 }, rec));
    },
    async importJSON(str) {
      try {
        const d = JSON.parse(str);
        if (!d || !Array.isArray(d.frames) || d.frames.length < 2 || !d.mode || !d.map) {
          return { ok: false, err: '重播檔案格式錯誤' };
        }
        const rec = Object.assign({}, d, { id: Date.now() + Math.floor(Math.random() * 1000) });
        delete rec.ebReplayVer;
        const ok = await this.save(rec);
        return ok ? { ok: true, id: rec.id } : { ok: false, err: '寫入本機重播庫失敗' };
      } catch (e) {
        return { ok: false, err: '重播 JSON 解析失敗' };
      }
    },
  };
})();
