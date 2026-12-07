/* ============================================================
   元素亂鬥 — 靜態遊戲資料庫（12 原創角色、怪物、卡片、寵物、卷軸、頻道、段位、地圖、模式）
   全部角色、美術數值、地圖與名詞均為原創設計
   ============================================================ */
(function () {
  'use strict';
  const EB = window.EB = window.EB || {};

  EB.MEL0 = { dmg: 11, range: 50, arc: 1.7, cd: 0.4, kb: 200 };

  EB.chName = d => {
    if (!d) return '';
    if (d.mon) return d.name;
    const o = EB.S && EB.S.customNames && EB.S.customNames.ch && EB.S.customNames.ch[d.id];
    return o || d.name;
  };
  EB.petName = p => {
    if (!p) return '';
    const o = EB.S && EB.S.customNames && EB.S.customNames.pet && EB.S.customNames.pet[p.id];
    return o || p.name;
  };
  EB.rankName = r => {
    const idx = typeof r === 'object' ? (r.idx || 0) : (+r || 0);
    const o = EB.S && EB.S.customNames && EB.S.customNames.rank && EB.S.customNames.rank[idx];
    return o || (EB.RANKS && EB.RANKS[idx] ? EB.RANKS[idx].name : '');
  };

  /* ---------- 12 位原創角色（四元素各 3 位，附 4 套配色方案＋防禦與出手幀參數） ---------- */
  EB.CH = [
    // 火
    { id: 'blaze', name: '烈仔', el: 'fire', role: '近戰', hp: 135, spd: 198, turn: 4, acc: 3, guard: [250, 60], relFrac: 0.50,
      mel: { dmg: 14, range: 56, arc: 1.9, cd: 0.36, kb: 260 },
      shot: { k: 'fireball', dmg: 10, spd: 540, cd: 0.6, r: 9, life: 0.85, mp: 10 },
      sk: { id: 'spin', name: '炎龍捲', desc: '原地高速旋轉噴出烈焰，燒傷身邊敵人兼可移動' },
      bio: '手持火紋長劍嘅熱血劍士，擅長貼身斬擊配合炎龍捲壓制對手。',
      look: { skin: '#ffd9b8', hair: '#e2401f', body: '#b8321c', acc: 'spiky', wpn: 'sword', cape: '#6e1912', trim: '#ffd34d', shoe: '#3a2220' },
      palettes: [
        { name: '烈焰紅', hair: '#e2401f', body: '#b8321c', cape: '#6e1912', trim: '#ffd34d' },
        { name: '蒼藍炎', hair: '#3b8aff', body: '#1f4ca8', cape: '#12255a', trim: '#9be0ff' },
        { name: '黑金甲', hair: '#ffd34d', body: '#2c2f40', cape: '#151622', trim: '#ffb020' },
        { name: '白銀刃', hair: '#e6ecff', body: '#6b7a9e', cape: '#333b52', trim: '#ff7a45' },
      ],
      price: 0 },
    { id: 'spark', name: '火花', el: 'fire', role: '遠程', hp: 114, spd: 190, turn: 3, acc: 3, guard: [250, 60], relFrac: 0.76,
      shot: { k: 'flame', dmg: 15, spd: 620, cd: 0.36, r: 9, life: 0.85, mp: 8, prof: 'arc', arc: 50 },
      sk: { id: 'meteor', name: '流星火雨', desc: '喺前方召喚連續隕石雨，大範圍炸飛敵人' },
      bio: '精通拋物線焰彈嘅火系魔女，能從側面角度越過掩體壓制敵陣。',
      look: { skin: '#ffe0c4', hair: '#ff8a1f', body: '#c43d5a', acc: 'witch', wpn: 'staff', cape: '#5a1936', trim: '#ffc04a', shoe: '#452030' },
      palettes: [
        { name: '魔女紫', hair: '#ff8a1f', body: '#c43d5a', cape: '#5a1936', trim: '#ffc04a' },
        { name: '星夜藍', hair: '#ffd34d', body: '#37489e', cape: '#192154', trim: '#9be0ff' },
        { name: '翠綠焰', hair: '#5dff9a', body: '#1e785a', cape: '#0c4030', trim: '#c8ffd8' },
        { name: '霜雪白', hair: '#ff7aa8', body: '#c4cfe8', cape: '#68749c', trim: '#ff5a36' },
      ],
      price: 300 },
    { id: 'ember', name: '熾影', el: 'fire', role: '狂戰', hp: 122, spd: 188, turn: 3, acc: 3, guard: [250, 60], relFrac: 0.50,
      mel: { dmg: 14, range: 58, arc: 1.9, cd: 0.44, kb: 270 },
      shot: { k: 'flame_wave', dmg: 10, spd: 560, cd: 0.56, r: 11, life: 0.52, pierce: true, mp: 11 },
      sk: { id: 'inferno_cleave', name: '烈獄斬', desc: '連揮三道穿刺扇形炎浪，重創並震開前方所有敵人' },
      bio: '背負重型炎斧嘅火山戰士，近戰威猛之餘仲可以揮出穿透炎氣波。',
      look: { skin: '#f5cbb0', hair: '#4a1c1c', body: '#8c2218', acc: 'horns', wpn: 'greataxe', cape: '#3a0e0e', trim: '#ff9640', shoe: '#2a1816' },
      palettes: [
        { name: '獄炎紅', hair: '#4a1c1c', body: '#8c2218', cape: '#3a0e0e', trim: '#ff9640' },
        { name: '熔金鎧', hair: '#ffb020', body: '#5a4320', cape: '#2a1c0c', trim: '#fff0a0' },
        { name: '冥火紫', hair: '#b86bff', body: '#49256e', cape: '#200f36', trim: '#ff70b8' },
        { name: '鋼鐵灰', hair: '#dce2f0', body: '#465066', cape: '#232836', trim: '#ff5a36' },
      ],
      price: 350 },

    // 水
    { id: 'bubble', name: '泡泡', el: 'water', role: '支援', hp: 118, spd: 188, turn: 3, acc: 3, guard: [260, 55], relFrac: 0.50,
      shot: { k: 'bubble', dmg: 12, spd: 450, cd: 0.42, r: 11, life: 1.05, slow: 1.1, mp: 8 },
      sk: { id: 'heal', name: '治癒之泉', desc: '展開回復光環，持續為自己同隊友治療生命值' },
      bio: '溫柔卻堅韌嘅水靈法師，泡沫可減慢對手速度並以聖泉守護全隊。',
      look: { skin: '#ffe3cf', hair: '#3aa0ff', body: '#2a6ed8', acc: 'buns', wpn: 'wand', cape: '#1a428a', trim: '#9be0ff', shoe: '#2a3d7a' },
      palettes: [
        { name: '海洋藍', hair: '#3aa0ff', body: '#2a6ed8', cape: '#1a428a', trim: '#9be0ff' },
        { name: '櫻花水', hair: '#ff8fb8', body: '#c44b82', cape: '#6e2148', trim: '#ffe0f0' },
        { name: '薄荷泉', hair: '#49e0b8', body: '#1f8a70', cape: '#104a3d', trim: '#c4fff0' },
        { name: '金魚橙', hair: '#ff9d4a', body: '#d85c2a', cape: '#782e12', trim: '#ffe38a' },
      ],
      price: 0 },
    { id: 'frost', name: '霜霜', el: 'water', role: '狙擊', hp: 104, spd: 184, turn: 3, acc: 4, guard: [230, 85], relFrac: 0.48,
      shot: { k: 'needle', dmg: 18, spd: 860, cd: 0.52, r: 6.5, life: 0.88, mp: 10 },
      sk: { id: 'lance', name: '冰封長槍', desc: '射出極速貫穿冰槍，將路徑上嘅敵人凍住' },
      bio: '冷靜精準嘅冰原獵手，超遠程高速冰針令敵人防不勝防。',
      look: { skin: '#ffe8da', hair: '#c9eeff', body: '#4d7fd6', acc: 'hood', wpn: 'bow', cape: '#2a4a8a', trim: '#e0f6ff', shoe: '#334d80' },
      palettes: [
        { name: '冰晶藍', hair: '#c9eeff', body: '#4d7fd6', cape: '#2a4a8a', trim: '#e0f6ff' },
        { name: '暗夜影', hair: '#9cb2d9', body: '#28304d', cape: '#15192b', trim: '#6ad1ff' },
        { name: '赤紅雪', hair: '#ffffff', body: '#a82d4a', cape: '#571326', trim: '#ffd6e0' },
        { name: '極光綠', hair: '#b8ffe0', body: '#2c807a', cape: '#144442', trim: '#9be0ff' },
      ],
      price: 300 },
    { id: 'tide', name: '滄瀾', el: 'water', role: '浮空', hover: true, hp: 104, spd: 214, turn: 4, acc: 4, guard: [260, 55], relFrac: 0.55,
      shot: { k: 'frost_orb', dmg: 7, spd: 540, cd: 0.44, r: 8, life: 0.8, slow: 0.9, mp: 11, spread: [-0.22, 0, 0.22] },
      sk: { id: 'cryo_nova', name: '極寒領域', desc: '自身爆出擴散寒霜震波，凍結周圍敵人並造成重傷' },
      bio: '浮空於水霧之上嘅潮汐術士，三向冰珠散射擅長覆蓋戰場。',
      look: { skin: '#fff0e6', hair: '#7ae0ff', body: '#1e50a8', acc: 'crown_ice', wpn: 'orb', cape: '#13306b', trim: '#c8f6ff', shoe: '#203b7a' },
      palettes: [
        { name: '深海青', hair: '#7ae0ff', body: '#1e50a8', cape: '#13306b', trim: '#c8f6ff' },
        { name: '珊瑚紫', hair: '#e0b8ff', body: '#5a3ca8', cape: '#311e66', trim: '#ffd8ff' },
        { name: '銀月潮', hair: '#eef6ff', body: '#4b688a', cape: '#24364a', trim: '#9be0ff' },
        { name: '碧波金', hair: '#ffe38a', body: '#1e788a', cape: '#0e414d', trim: '#fff2b8' },
      ],
      price: 350 },

    // 風
    { id: 'gale', name: '飛翼', el: 'wind', role: '突擊', hp: 108, spd: 232, turn: 5, acc: 4, guard: [250, 60], relFrac: 0.50,
      mel: { dmg: 10, range: 52, arc: 1.8, cd: 0.28, kb: 160, hits: 2 },
      shot: { k: 'blade', dmg: 9, spd: 620, cd: 0.36, r: 9, life: 0.6, mp: 7 },
      sk: { id: 'dash', name: '疾風斬', desc: '化作疾風瞬間突進斬穿敵陣，並可極速踢飛足球' },
      bio: '全場機動性最高嘅雙刃游俠，近戰連斬兩下、專精閃擊突圍。',
      look: { skin: '#ffdcc0', hair: '#3fe08f', body: '#1f9c64', acc: 'feather', wpn: 'dagger', cape: '#105737', trim: '#b8ffd8', shoe: '#1e523a' },
      palettes: [
        { name: '疾風翠', hair: '#3fe08f', body: '#1f9c64', cape: '#105737', trim: '#b8ffd8' },
        { name: '緋紅翼', hair: '#ff7a66', body: '#b83240', cape: '#601822', trim: '#ffd6c8' },
        { name: '雷鳴黃', hair: '#ffe34d', body: '#3658a8', cape: '#1a2e63', trim: '#fff6a8' },
        { name: '白羽風', hair: '#ffffff', body: '#5c828a', cape: '#2e4850', trim: '#b8ffd8' },
      ],
      price: 0 },
    { id: 'swirl', name: '小颯', el: 'wind', role: '控場', hp: 112, spd: 206, turn: 4, acc: 4, guard: [330, 35], relFrac: 0.59,
      shot: { k: 'whirl', dmg: 12, spd: 520, cd: 0.42, r: 10, life: 0.9, mp: 9, prof: 'steer', steer: 3.4 },
      sk: { id: 'tornado', name: '龍捲風', desc: '放出追蹤性大龍捲風，持續將附近敵人捲入中心' },
      bio: '操控氣流嘅摺扇舞者，追蹤風刃配合龍捲風將戰局掌握手中。',
      look: { skin: '#ffe2c8', hair: '#a6f5cf', body: '#2fae84', acc: 'band', wpn: 'fan', cape: '#166149', trim: '#d8ffea', shoe: '#205948' },
      palettes: [
        { name: '青嵐舞', hair: '#a6f5cf', body: '#2fae84', cape: '#166149', trim: '#d8ffea' },
        { name: '紫羅蘭', hair: '#dfbcff', body: '#6e45b0', cape: '#3a2066', trim: '#ffe0ff' },
        { name: '金楓風', hair: '#ffd89a', body: '#c45b28', cape: '#6b2c10', trim: '#fff0c0' },
        { name: '玄墨扇', hair: '#d0d8e8', body: '#2b3248', cape: '#131724', trim: '#6df0b0' },
      ],
      price: 300 },
    { id: 'zephyr', name: '凌霄', el: 'wind', role: '空襲', hover: true, hp: 102, spd: 226, turn: 5, acc: 4, guard: [200, 50], relFrac: 0.50,
      shot: { k: 'wind_bolt', dmg: 8, spd: 760, cd: 0.44, r: 7, life: 0.75, mp: 9, burst: 2 },
      sk: { id: 'gale_barrage', name: '空刃暴雨', desc: '騰空後躍同時向前掃射 7 道高速風刃，封鎖整個扇形' },
      bio: '展開風靈羽翼浮空滑翔嘅神射手，連發風矢彈幕威力驚人。',
      look: { skin: '#ffe8d4', hair: '#6ef0b8', body: '#19786b', acc: 'wings', wpn: 'crossbow', cape: '#0c4740', trim: '#e2fff2', shoe: '#184a45' },
      palettes: [
        { name: '蒼羽碧', hair: '#6ef0b8', body: '#19786b', cape: '#0c4740', trim: '#e2fff2' },
        { name: '天空藍', hair: '#c4eeff', body: '#2f78c8', cape: '#174075', trim: '#ffffff' },
        { name: '暮光金', hair: '#ffd97a', body: '#8f478a', cape: '#4a1d48', trim: '#ffeab8' },
        { name: '暗影鷹', hair: '#b8c4d8', body: '#2c3445', cape: '#151924', trim: '#41e28e' },
      ],
      price: 350 },

    // 土
    { id: 'rock', name: '岩爺', el: 'earth', role: '坦克', hp: 140, spd: 160, turn: 1, acc: 1, guard: [250, 60], relFrac: 0.55,
      mel: { dmg: 17, range: 58, arc: 1.9, cd: 0.52, kb: 320 },
      shot: { k: 'rock', dmg: 14, spd: 430, cd: 0.8, r: 12, life: 0.95, kb: 240, mp: 12 },
      sk: { id: 'quake', name: '大地震', desc: '高跳重踩震暈敵人，並於隨後 2.6 秒大幅減傷' },
      bio: '千錘百鍊嘅鋼鐵重鎚老將，雖然轉身沉穩但一錘足以擊飛對手。',
      look: { skin: '#f2c9a0', hair: '#8a5a2b', body: '#8f6a3a', acc: 'helmet', wpn: 'hammer', cape: '#4a3519', trim: '#ffd34d', shoe: '#3b2c1a' },
      palettes: [
        { name: '黃金鐵', hair: '#8a5a2b', body: '#8f6a3a', cape: '#4a3519', trim: '#ffd34d' },
        { name: '玄武灰', hair: '#cfd8e3', body: '#4c566a', cape: '#272c38', trim: '#a3be8c' },
        { name: '赤銅甲', hair: '#a84a2a', body: '#783424', cape: '#401810', trim: '#ffb06b' },
        { name: '翡翠岩', hair: '#528a68', body: '#346148', cape: '#1a3627', trim: '#ffe09a' },
      ],
      price: 0 },
    { id: 'thorn', name: '蕾蕾', el: 'earth', role: '陷阱', hp: 122, spd: 178, turn: 3, acc: 4, guard: [250, 60], relFrac: 0.68,
      shot: { k: 'thorn', dmg: 18, spd: 560, cd: 0.5, r: 26, life: 1.6, mp: 14, prof: 'mine', range: 220, arm: 0.15 },
      sk: { id: 'spikes', name: '地刺突擊', desc: '地面向前連續冒出岩刺，令擊中敵人彈上半空' },
      bio: '擅長埋設荊棘地雷嘅森林德魯伊，陣地戰能力堪稱一絕。',
      look: { skin: '#ffe0c8', hair: '#e8b06a', body: '#a3713a', acc: 'flower', wpn: 'staff2', cape: '#4c5e28', trim: '#ff9ec4', shoe: '#4a3724' },
      palettes: [
        { name: '花語棕', hair: '#e8b06a', body: '#a3713a', cape: '#4c5e28', trim: '#ff9ec4' },
        { name: '春芽綠', hair: '#88d97c', body: '#3e8546', cape: '#1d4a22', trim: '#ffe36b' },
        { name: '秋楓紅', hair: '#f0785a', body: '#9e442c', cape: '#572013', trim: '#ffd34d' },
        { name: '紫藤森', hair: '#cfa8ff', body: '#6b4c8c', cape: '#34224a', trim: '#b8ffd8' },
      ],
      price: 300 },
    { id: 'titan', name: '玄盾', el: 'earth', role: '聖盾', hp: 148, spd: 172, turn: 2, acc: 2, guard: [330, 35], relFrac: 0.52,
      mel: { dmg: 14, range: 62, arc: 1.6, cd: 0.44, kb: 280 },
      shot: { k: 'stone_spear', dmg: 13, spd: 620, cd: 0.58, r: 9, life: 0.75, kb: 180, mp: 10 },
      sk: { id: 'aegis_charge', name: '磐石壁壘', desc: '為自身同附近隊友加上 3 秒減傷岩甲，並向前衝撞撞飛敵人' },
      bio: '披掛神殿重鎧嘅盾槍守衛，全隊最硬淨嘅防線支柱。',
      look: { skin: '#edd0b4', hair: '#d8b468', body: '#6c5a3f', acc: 'crest', wpn: 'shieldspear', cape: '#3c3020', trim: '#ffe09a', shoe: '#383028' },
      palettes: [
        { name: '聖殿金', hair: '#d8b468', body: '#6c5a3f', cape: '#3c3020', trim: '#ffe09a' },
        { name: '黑曜石', hair: '#a0a8c0', body: '#2c3040', cape: '#141720', trim: '#ff9c40' },
        { name: '青銅衛', hair: '#82c8b0', body: '#2f6a60', cape: '#183b36', trim: '#ffd34d' },
        { name: '紅寶岩', hair: '#ff9c9c', body: '#8c3438', cape: '#4a181c', trim: '#ffe27a' },
      ],
      price: 350 },
  ];
  EB.CHM = Object.fromEntries(EB.CH.map(c => [c.id, c]));
  EB.melOf = d => d.mel || EB.MEL0;
  EB.shotRange = d => d.shot ? d.shot.spd * d.shot.life : 300;
  EB.charGrades = ch => {
    const melVal = ch.mel ? (ch.mel.dmg * (ch.mel.hits || 1) / ch.mel.cd) : 24;
    const rngVal = ch.shot ? (ch.shot.dmg * (ch.shot.spread ? 2.1 : ch.shot.burst ? 1.85 : 1) / ch.shot.cd) : 16;
    const gr = (v, t) => v >= t[0] ? 'S' : v >= t[1] ? 'A' : v >= t[2] ? 'B' : v >= t[3] ? 'C' : 'D';
    const ax = ['', 'D', 'C', 'B', 'A', 'S'], pct = { S: 96, A: 80, B: 62, C: 44, D: 26 };
    const tG = ax[EB.clamp ? EB.clamp(ch.turn || 3, 1, 5) : Math.max(1, Math.min(5, ch.turn || 3))];
    const aG = ax[EB.clamp ? EB.clamp(ch.acc || 3, 1, 5) : Math.max(1, Math.min(5, ch.acc || 3))];
    return [
      { k: '近攻', g: gr(melVal, [44, 37, 30, 25]) },
      { k: '遠攻', g: gr(rngVal, [36, 31, 26, 20]) },
      { k: '迴轉', g: tG },
      { k: '移速', g: gr(ch.spd || 180, [225, 205, 190, 175]) },
      { k: '加速', g: aG },
    ].map(x => ({ k: x.k, g: x.g, pct: pct[x.g] }));
  };

  /* ---------- 怪物（生存 / 任務 / 骷髏生存 / 爬塔） ---------- */
  EB.MON = {
    slime:       { name: '史萊姆',   hp: 38,  spd: 108, r: 16, dmg: 8,  coin: 2 },
    bat:         { name: '蝙蝠',     hp: 22,  spd: 205, r: 12, dmg: 6,  fly: true, coin: 2 },
    shroom:      { name: '菇菇射手', hp: 34,  spd: 92,  r: 15, dmg: 8,  ranged: { spd: 330, cd: 1.7, r: 8 }, coin: 3 },
    golem:       { name: '石巨人',   hp: 150, spd: 72,  r: 26, dmg: 18, heavy: true, coin: 6 },
    boss:        { name: '元素魔王', hp: 700, spd: 92,  r: 44, dmg: 20, heavy: true, boss: true, coin: 60 },
    dummy:       { name: '木人',     hp: 9999,spd: 0,   r: 18, dmg: 0,  heavy: true },
    skel:        { name: '骷髏兵',   hp: 32,  spd: 126, r: 15, dmg: 7,  coin: 2 },
    skel_archer: { name: '骷髏弓手', hp: 28,  spd: 98,  r: 14, dmg: 8,  ranged: { spd: 400, cd: 1.65, r: 7 }, coin: 3 },
    skel_knight: { name: '骷髏騎士', hp: 110, spd: 105, r: 22, dmg: 15, heavy: true, coin: 6 },
    gargoyle:    { name: '石像鬼首領', hp: 620, spd: 112, r: 38, dmg: 18, heavy: true, boss: true, coin: 65 },
    treant:      { name: '古樹精魔王', hp: 740, spd: 78,  r: 44, dmg: 20, heavy: true, boss: true, coin: 70 },
    dragon:      { name: '炎龍領主',   hp: 860, spd: 104, r: 46, dmg: 22, heavy: true, boss: true, coin: 85 },
  };

  /* ---------- 裝備卡、技能表同寵物 ---------- */
  EB.CATS = ['wpn', 'arm', 'mag', 'pet'];
  EB.CAT_N = { wpn: '武器', arm: '防具', mag: '魔法', pet: '寵物' };
  EB.KIND = {
    axe:     { cat: 'wpn', name: '斧',   icon: 'axe',     type: 'mel' },
    sword:   { cat: 'wpn', name: '劍',   icon: 'sword',   type: 'mel' },
    wand:    { cat: 'wpn', name: '杖',   icon: 'wand',    type: 'rng' },
    bow:     { cat: 'wpn', name: '弓',   icon: 'bow',     type: 'rng' },
    shield:  { cat: 'arm', name: '盾',   icon: 'shield' },
    pendant: { cat: 'arm', name: '墜飾', icon: 'pendant' },
    armor:   { cat: 'arm', name: '甲',   icon: 'armor' },
    boots:   { cat: 'arm', name: '靴',   icon: 'boots' },
    magic:   { cat: 'mag', name: '魔法', icon: 'magic' },
    pet:     { cat: 'pet', name: '寵物', icon: 'pet' },
  };
  EB.KINDS = ['axe', 'sword', 'wand', 'bow', 'shield', 'pendant', 'armor', 'boots', 'magic'];

  EB.CARD_DB = {
    'water:axe':   { at: 9, ad: 81, dl: 54, mc: -45 },
    'water:wand':  { at: -18, ad: 54, dl: 45, mc: -27, ws: 9 },
    'water:sword': { at: -36, dl: -18, mc: -45 },
    'water:bow':   { at: -36, ad: -9, mc: -18, ws: 45 },
    'fire:axe':    { at: 36, ad: 117, dl: 72, mc: -27 },
    'fire:wand':   { at: -27, ad: 99, dl: 72, mc: 36, ws: -18 },
    'fire:sword':  { at: -18, ad: 27, dl: 18, mc: 18 },
    'fire:bow':    { at: -27, ad: 27, dl: 18, mc: -9, ws: 36 },
    'earth:axe':   { at: 18, ad: 99, dl: 81, mc: 9 },
    'earth:wand':  { at: -18, ad: 81, dl: 81, mc: 18, ws: -9 },
    'earth:sword': { at: -27, ad: 18, dl: 27 },
    'earth:bow':   { at: -36, ad: 9, dl: 27, ws: 45 },
    'wind:axe':    { at: -9, ad: -63, dl: 63, mc: 54 },
    'wind:wand':   { at: -36, ad: 45, dl: 54, mc: 72, ws: 18 },
    'wind:sword':  { at: -54, ad: -9, dl: -9, mc: 63 },
    'wind:bow':    { at: -45, ad: -18, dl: -9, mc: 63, ws: 54 },
    'water:shield':  { dt: 27, et: -27, ad: -180, vr: -63 },
    'water:pendant': { hr: 99, br: 27, mr: 27 },
    'water:armor':   { ad: -45, dl: 72 },
    'water:boots':   { ms: 54, ac: 9, bc: -36 },
    'fire:shield':   { dt: 18, et: -36, ad: -162, vr: -90 },
    'fire:pendant':  { hr: 27, br: 36, mr: 108 },
    'fire:armor':    { dl: -63, ad: -36, vr: 63 },
    'fire:boots':    { ms: 27, as: 90, bc: -9 },
    'earth:shield':  { dt: 36, et: -18, ad: -90, vr: -180 },
    'earth:pendant': { hr: 63, br: 45, mr: 72 },
    'earth:armor':   { ad: -27, vr: -90 },
    'earth:boots':   { ms: 45, as: 54, bc: -18 },
    'wind:shield':   { dt: 45, et: -9, ad: -126, vr: -153 },
    'wind:pendant':  { hr: 45, br: 63, mr: 63 },
    'wind:armor':    { ms: 90, ad: 9, mc: 18 },
    'wind:boots':    { ms: 90, ac: -9, bc: 18 },
    'water:magic': { aw: -9, ad: 18, dl: 27, mc: 36 },
    'fire:magic':  { as: 9, ad: 117, dl: 27 },
    'earth:magic': { ad: 36, dl: 72, mc: 54 },
    'wind:magic':  { aw: -18, ad: 36, dl: 27, mc: 18, ws: 99 },
  };
  EB.STAT_N = {
    at: ['增加攻擊時間', '減少攻擊時間'], ad: ['攻擊傷害增加', '攻擊傷害減少'], dl: ['增加攻擊延遲', '減少攻擊延遲'], mc: ['增加MP消耗', '減少MP消耗'],
    ws: ['增加武器速度', '減少武器速度'], vr: ['震動率增加', '震動率減少'], ms: ['增加最大速度', '減少最大速度'], dt: ['增加防禦時間', '減少防禦時間'],
    et: ['增加閃避時間', '減少閃避時間'], hr: ['增加HP恢復', '減少HP恢復'], br: ['增加BP恢復', '減少BP恢復'], mr: ['增加MP恢復', '減少MP恢復'],
    bc: ['增加BP消耗', '減少BP消耗'], as: ['增加攻擊速度', '減少攻擊速度'], ac: ['增加加速度', '減少加速度'], aw: ['攻擊等待增加', '攻擊等待減少'],
  };
  EB.lvScale = (v, lv) => Math.round(v * (lv + 3) / 12 * 10) / 10;

  EB.PASS = {
    dmgUp:      ['攻擊傷害增加', [2, 3, 4, 5, 6]],
    timeDn:     ['減少攻擊時間', [1, 2, 3]],
    kbUp:       ['增加擊退幅度', [6.5, 7, 7.5, 8, 8.5]],
    mcDn:       ['減少 MP 消耗', [4.5, 5, 5.5, 6]],
    dmgDn:      ['攻擊傷害減少', [4]],
    critFlat:   ['暴擊傷害固定增加', [30, 35, 40, 45, 50], true],
    takenDn:    ['受到傷害減少', [1.5, 2, 2.5, 3]],
    kbTakenDn:  ['受擊反彈幅度減少', [1, 2, 3]],
    hurtDn:     ['受擊硬直縮短', [1, 2, 3]],
    guardRecDn: ['減少防禦延遲', [1.5, 2, 2.5, 3]],
    guardDurUp: ['增加防禦時間', [1.5, 2, 2.5, 3]],
    guardKbDn:  ['防禦時反彈幅度減少', [1.5, 2, 2.5, 3]],
    guardDmgDn: ['防禦時受到傷害減少', [1]],
    hurtKbDn:   ['受擊硬直／反彈同時減少', [1, 1.5, 2]],
    takenUp:    ['受到傷害增加', [2]],
    hpReg:      ['增加 HP 恢復', [2, 2.5, 3]],
    mpReg:      ['增加 MP 恢復', [2, 2.5, 3]],
    bpReg:      ['增加 BP 恢復', [2, 2.5, 3]],
    allReg:     ['HP／BP／MP 回復增加', [1, 1.5, 2]],
    hpRegDn:    ['減少 HP 恢復', [2]],
    accel:      ['增加加速度', [3, 3.5, 4, 4.5, 5]],
    maxSpd:     ['增加最大速度', [1, 2, 3, 4, 5]],
    bpDn:       ['減少 BP 消耗', [3, 3.5, 4, 4.5, 5]],
    accBp:      ['加速度增加／BP 消耗減少', [1, 1.5, 2, 2.5, 3]],
    maxSpdDn:   ['減少最大速度', [4]],
  };
  EB.PASS_OF = {
    wpn:     ['dmgUp', 'timeDn', 'kbUp', 'mcDn', 'dmgDn', 'critFlat'],
    shield:  ['takenDn', 'kbTakenDn', 'hurtDn', 'guardRecDn', 'guardDurUp', 'guardKbDn', 'guardDmgDn', 'hurtKbDn', 'takenUp'],
    armor:   ['takenDn', 'kbTakenDn', 'hurtDn', 'guardRecDn', 'guardDurUp', 'guardKbDn', 'guardDmgDn', 'hurtKbDn', 'takenUp'],
    pendant: ['hpReg', 'mpReg', 'bpReg', 'allReg', 'hpRegDn'],
    boots:   ['accel', 'maxSpd', 'bpDn', 'accBp', 'maxSpdDn'],
  };
  EB.FXD = {
    noMelee:   ['不能近程攻擊', [1, 1.5, 2, 2.5, 3], 'ban'],
    noShot:    ['不可遠程攻擊', [0.5, 1, 1.5, 2, 2.5], 'ban'],
    noSkill:   ['不可發動特殊技能', [11, 11.5, 12, 12.5, 13], 'mute'],
    noArmor:   ['不可使用鎧甲卡片', [11, 11.5, 12, 12.5, 13], 'noarm'],
    poison:    ['毒傷害', [4, 5, 6, 7, 8], 'poison'],
    noDash:    ['不可奔跑', [5, 5.5, 6, 6.5, 7], 'slow'],
    defDn:     ['喪失防禦力', [0.5, 1, 1.5, 2, 2.5], 'defdn'],
    reverse:   ['反轉', [1, 1.5, 2, 2.5, 3], 'rev'],
    noTurn:    ['不可旋轉', [2, 2.5, 3, 3.5, 4], 'noturn'],
    slowAtk:   ['導致對方攻擊遲鈍', [5, 5.5, 6, 6.5, 7], 'slow'],
    confuse:   ['混亂', [2, 3, 4, 5, 6], 'confuse'],
    noHeal:    ['停止回復', [5, 5.5, 6, 6.5, 7], 'noheal'],
    root:      ['禁止移動', [5, 5.5, 6, 6.5, 7], 'root'],
    sealWpn:   ['封鎖武器', [11, 11.5, 12, 12.5, 13], 'lock'],
    ignoreDef: ['忽略對方防禦', [0]],
    knock:     ['擊退', [0]],
    reflect:   ['反彈傷害', [60, 70, 80, 90, 100]],
    triple:    ['三連射', [0]],
    ghost:     ['幽靈射擊', [0]],
    barrier:   ['保護膜', [0.5, 1, 1.5], 'barrier'],
    cloak:     ['隱身斗篷', [1, 1.5, 2, 2.5, 3], 'cloak'],
    haste:     ['加速魔鞋', [2, 3, 4, 5, 6], 'haste'],
    attract:   ['吸引之盾', [1, 2, 3, 4, 5], 'magnet'],
    evilEye:   ['惡魔之眼', [6, 6.5, 7, 7.5, 8], 'eye'],
  };
  EB.ATK_FX = ['noMelee', 'noShot', 'noSkill', 'noArmor', 'poison', 'noDash', 'defDn', 'reverse', 'noTurn', 'slowAtk', 'confuse', 'noHeal', 'root', 'sealWpn'];
  EB.FX_OF = {
    mel:     ['ignoreDef', ...EB.ATK_FX, 'knock', 'reflect'],
    rng:     [...EB.ATK_FX, 'ghost', 'triple', 'reflect'],
    shield:  ['barrier', 'cloak', 'haste', 'attract', 'evilEye', ...EB.ATK_FX],
    pendant: ['barrier', 'cloak', 'evilEye'],
    armor:   [],
    boots:   ['haste', 'cloak', 'evilEye'],
    magic:   EB.ATK_FX,
  };
  EB.CARD_MAX = 9;
  EB.GOLD_GAMES = 15;
  EB.ACT_BASE = { wpn: 70, arm: 70, mag: 50, pet: 85 };

  /* ---------- 16 款原創寵物卡（隨行出戰＋被動加成＋定時協助＋精靈拾取） ---------- */
  EB.PETS = [
    { id: 'pet_fox',         name: '火靈狐',     el: 'fire',  tier: 1, icon: 'fire',    price: 220, autoPickup: true,  desc: '全攻擊 +5%，自動拾取精靈，定時發射火球', pass: { dmg: 0.05 }, assist: { type: 'shot', dmg: 7, cd: 6.5, k: 'fireball' }, look: { shape: 'fox', c1: '#ff6f3c', c2: '#ffe09a' } },
    { id: 'pet_drake',       name: '焰翼龍',     el: 'fire',  tier: 2, icon: 'fire',    price: 420, autoPickup: false, desc: '全攻擊 +8% · 移速 +4%，噴射高傷火焰彈', pass: { dmg: 0.08, spd: 0.04 }, assist: { type: 'shot', dmg: 11, cd: 6.0, k: 'flame' }, look: { shape: 'drake', c1: '#e03528', c2: '#ffbe4a' } },
    { id: 'pet_wisp_skull',  name: '幽冥小法師', el: 'fire',  tier: 2, icon: 'skull',   price: 480, autoPickup: true,  desc: 'MP 恢復 +12%，自動拾取精靈，耗 BP 令主人隱身 2 秒', pass: { mpReg: 0.12 }, assist: { type: 'cloak', dur: 2.0, bpCost: 10, cd: 14.5 }, look: { shape: 'skull', c1: '#8c4ad8', c2: '#e6c8ff' } },
    { id: 'pet_lion',        name: '熔岩幼獅',   el: 'fire',  tier: 3, icon: 'crown',   price: 680, autoPickup: false, desc: '近傷 +10% · 暴擊 +15%，烈焰咆哮震飛敵人', pass: { mel: 0.10, kbDeal: 0.10, critCh: 0.15 }, assist: { type: 'boom', dmg: 14, cd: 7.0 }, look: { shape: 'lion', c1: '#ff8528', c2: '#ffd34d' } },

    { id: 'pet_drop',        name: '水滴精',     el: 'water', tier: 1, icon: 'water',   price: 220, autoPickup: true,  desc: '每秒回血 +1.5，自動拾取精靈並定時補血', pass: { regen: 1.5 }, assist: { type: 'heal', amt: 10, cd: 7.5 }, look: { shape: 'drop', c1: '#4aa8ff', c2: '#d4f3ff' } },
    { id: 'pet_peng',        name: '魔法企鵝',   el: 'water', tier: 2, icon: 'water',   price: 420, autoPickup: true,  desc: '魔法卡發動率 +10% 且返還 50% MP，自動拾取精靈', pass: { mpReg: 0.15, magRate: 10, magRefund: true }, assist: { type: 'shot', dmg: 8, slow: 1.0, cd: 6.2, k: 'needle' }, look: { shape: 'peng', c1: '#3566c4', c2: '#eef8ff' } },
    { id: 'pet_snow_spirit', name: '雪絨精',     el: 'water', tier: 2, icon: 'crystal', price: 460, autoPickup: true,  desc: '任務/爬塔金幣獎勵 1.2 倍，自動拾取精靈，射緩速雪球', pass: { questMul: 1.2, regen: 1.0 }, assist: { type: 'shot', dmg: 9, slow: 1.2, cd: 6.5, k: 'snowball' }, look: { shape: 'snowman', c1: '#eef8ff', c2: '#7ad4ff' } },
    { id: 'pet_jelly',       name: '海月水母',   el: 'water', tier: 3, icon: 'water',   price: 680, autoPickup: true,  desc: '減傷 +6% · 回血 +2/s，三維治癒補 HP/MP/BP，自動拾取精靈', pass: { takenDn: 0.06, regen: 2.0 }, assist: { type: 'tri_heal', hp: 14, mp: 14, bp: 18, cd: 6.8 }, look: { shape: 'jelly', c1: '#70c8ff', c2: '#e6b8ff' } },

    { id: 'pet_bird',        name: '風鈴雀',     el: 'wind',  tier: 1, icon: 'wind',    price: 220, autoPickup: false, desc: '移動速度 +6%，射出追蹤風刃支援', pass: { spd: 0.06 }, assist: { type: 'shot', dmg: 6, cd: 6.0, k: 'blade' }, look: { shape: 'bird', c1: '#34d48e', c2: '#e0fff0' } },
    { id: 'pet_hawk',        name: '翠羽鷹',     el: 'wind',  tier: 2, icon: 'wind',    price: 420, autoPickup: false, desc: '攻速 +8% · 彈速 +10%，連射風矢支援', pass: { atkSpd: 0.08, shotSpd: 0.10 }, assist: { type: 'shot', dmg: 9, cd: 5.5, k: 'wind_bolt' }, look: { shape: 'hawk', c1: '#1ea86e', c2: '#b8ffd8' } },
    { id: 'pet_cloud',       name: '雷雲精',     el: 'wind',  tier: 3, icon: 'bolt',    price: 680, autoPickup: true,  desc: 'BP 恢復 +20% · 移速 +6%，自動拾取精靈，耗 BP 賜予 4 秒加速', pass: { bpReg: 0.20, spd: 0.06 }, assist: { type: 'haste', dur: 4.0, bpCost: 8, cd: 7.5 }, look: { shape: 'cloud', c1: '#9ce6ff', c2: '#ffe36b' } },
    { id: 'pet_judge_owl',   name: '裁決貓頭鷹', el: 'wind',  tier: 3, icon: 'eye',     price: 720, autoPickup: true,  desc: '抗控 +12% · SP +10%，自動拾取精靈，定時封印敵方必殺技', pass: { ccTakenDn: 0.12, sp: 0.10 }, assist: { type: 'silence', dur: 4.5, cd: 13.0 }, look: { shape: 'owl', c1: '#ffd34d', c2: '#fff4c8' } },

    { id: 'pet_pebble',      name: '石頭仔',     el: 'earth', tier: 1, icon: 'earth',   price: 220, autoPickup: false, desc: '最大 HP +8%，投擲飛石擊退敵人', pass: { hp: 0.08 }, assist: { type: 'shot', dmg: 8, kb: 150, cd: 6.8, k: 'rock' }, look: { shape: 'pebble', c1: '#a88352', c2: '#e8d0a6' } },
    { id: 'pet_lucky_boar',  name: '福氣花豬',   el: 'earth', tier: 2, icon: 'clover',  price: 460, autoPickup: true,  spiritMul: 2, desc: '最大 HP +8%，自動拾取場地精靈且精靈白卡獎勵 ×2！', pass: { hp: 0.08 }, assist: { type: 'heal', amt: 8, cd: 9.0 }, look: { shape: 'boar', c1: '#ff9cb8', c2: '#ffe4ee' } },
    { id: 'pet_turtle',      name: '晶甲龜',     el: 'earth', tier: 2, icon: 'shield',  price: 420, autoPickup: false, desc: '減傷 +10% · 防禦 +15%，展開短暫岩甲保護', pass: { takenDn: 0.10, guardDur: 0.15 }, assist: { type: 'shield', dur: 1.6, cd: 8.5 }, look: { shape: 'turtle', c1: '#4c9e64', c2: '#d8aa54' } },
    { id: 'pet_bear',        name: '大地幼熊',   el: 'earth', tier: 3, icon: 'earth',   price: 680, autoPickup: true,  desc: '最大 HP +12% · 抗控 +15%，自動拾取精靈，重踏震暈近敵', pass: { hp: 0.12, ccTakenDn: 0.15 }, assist: { type: 'boom', dmg: 12, stun: 0.65, cd: 7.5 }, look: { shape: 'bear', c1: '#9c6b3a', c2: '#f2d8b4' } },
  ];
  EB.PETM = Object.fromEntries(EB.PETS.map(p => [p.id, p]));

  /* ---------- 6 款精密技能合成卡 ---------- */
  EB.SYNTH_CARDS = [
    { id: 'free_all',      name: '免費雙技合成卡',   icon: 'sparkle', price: 140, desc: '免費同時重新合成技能 1 與技能 2（唔耗白卡同金幣）' },
    { id: 'free_s1',       name: '技能 1 免費合成卡', icon: 'one',     price: 110, desc: '免費重新合成技能 1，保留技能 2（魔法卡同時保留發動率）' },
    { id: 'free_s2',       name: '技能 2 免費合成卡', icon: 'two',     price: 110, desc: '免費重新合成技能 2 及其發動率，保留技能 1' },
    { id: 'reroll_s1_val', name: '技能 1-1 強度重抽卡', icon: 'sliders', price: 130, desc: '保留技能 1 種類，只重新抽取技能 1 數值強度' },
    { id: 'reroll_s2_val', name: '技能 2-1 強度重抽卡', icon: 'clock',   price: 130, desc: '保留技能 2 種類，重新抽取技能 2 持續時間／強度' },
    { id: 'reroll_s2_rate',name: '技能 2-2 發動率卡',  icon: 'dice',    price: 130, desc: '保留技能 2 種類同強度，重新抽取技能 2 發動率' },
  ];
  EB.SYNTHM = Object.fromEntries(EB.SYNTH_CARDS.map(s => [s.id, s]));

  /* ---------- 8 種戰術卷軸（Q / W / E 快捷鍵） ---------- */
  EB.SCROLLS = [
    { id: 'hp',      name: '生命藥水', icon: 'potion',  price: 40, cd: 4, desc: '立即回復 45% 最大 HP' },
    { id: 'mp',      name: '魔力泉水', icon: 'water',   price: 35, cd: 4, desc: '立即回復 60 MP' },
    { id: 'shield',  name: '護盾卷軸', icon: 'shield',  price: 65, cd: 6, desc: '3 秒內獲得岩盾減傷 50%' },
    { id: 'bp',      name: '疾風卷軸', icon: 'wind',    price: 45, cd: 5, desc: '回滿 BP 並獲得 4 秒加速 30%' },
    { id: 'rage',    name: '狂暴卷軸', icon: 'fire',    price: 75, cd: 6, desc: '5 秒內全攻擊傷害 +35%' },
    { id: 'cleanse', name: '淨化卷軸', icon: 'sparkle', price: 55, cd: 4, desc: '解除冰凍/暈眩/中毒/混亂並回 20% HP' },
    { id: 'blink',   name: '瞬移卷軸', icon: 'bolt',    price: 70, cd: 5, desc: '向面朝方向閃現 180 距離並短暫無敵' },
    { id: 'bomb',    name: '震爆卷軸', icon: 'bomb',    price: 80, cd: 6, desc: '震爆周圍敵人造成 22 傷害兼暈眩' },
  ];
  EB.SCROLLM = Object.fromEntries(EB.SCROLLS.map(s => [s.id, s]));

  /* ---------- 銀卡 / 功能商店項目 ---------- */
  EB.SILVER = [
    { id: 'super_silver',  name: '超銀卡（3 場 3 倍）',   icon: 'trident', price: 450, desc: '接下來 3 場對戰獲得 3 倍金幣與段位分（RP），精靈出現率大幅提升' },
    { id: 'master_card',   name: '房主大師卡（5 場）',   icon: 'crown',   price: 280, desc: '接下來 5 場獲得 1.5 倍金幣與 RP，場地精靈出現速度加倍' },
    { id: 'char_ticket',   name: '隨機角色卡',           icon: 'ticket',  price: 260, desc: '隨機解鎖一位未擁有嘅角色（如已全解鎖則退回 180 金幣）' },
    { id: 'gold_charge',   name: '黃金充能卡',           icon: 'star',    price: 380, desc: '於合成工坊將一張黑卡／寵物卡充能為 15 場金卡（當前自動幫選中卡充能）' },
    { id: 'inv_expand',    name: '倉庫擴充券',           icon: 'box',     price: 250, desc: '解鎖多 21 格卡片倉庫（最高可擴充至 84 格）' },
    { id: 'double_reward', name: '雙倍收益券',           icon: 'crystal', price: 200, desc: '接下來 5 場對戰獲得雙倍金幣與段位積分（RP）' },
    { id: 'synth_protect', name: '合成保護符',           icon: 'eye',     price: 180, desc: '下次等級合成失敗時保留原有技能唔會被換走（消耗 1 張）' },
  ];

  /* ---------- 3 個頻道 ---------- */
  EB.CHANNELS = [
    { id: 'beginner', name: '新手頻道', ic: 'clover',  badge: '×1',  mul: 1,  diff: 'easy',   recRank: 0,  desc: '適合熱身同測試新配卡・電腦難度：易・獎勵倍率 ×1' },
    { id: 'hero',     name: '上手頻道', ic: 'crystal', badge: '×4',  mul: 4,  diff: 'normal', recRank: 4,  desc: '建議「翡翠 4」或以上・電腦難度：普通・獎勵倍率 ×4' },
    { id: 'epic',     name: '高手頻道', ic: 'crown',   badge: '×10', mul: 10, diff: 'hard',   recRank: 12, desc: '建議「蛋白石王」或以上・電腦難度：難・獎勵與段位分 ×10' },
  ];
  EB.CH_MAP = Object.fromEntries(EB.CHANNELS.map(c => [c.id, c]));

  /* ---------- 33 階級與經驗一覽表 ---------- */
  EB.RANKS = [
    { idx: 0,  name: '碎石',   tier: 'stone',   sub: 0, king: false, minRp: 0,     refExp: 0,           ic: 'earth',   c: '#9aa0b0' },
    { idx: 1,  name: '翡翠 1', tier: 'emerald', sub: 1, king: false, minRp: 50,    refExp: 1,           ic: 'crystal', c: '#48d688' },
    { idx: 2,  name: '翡翠 2', tier: 'emerald', sub: 2, king: false, minRp: 140,   refExp: 50,          ic: 'crystal', c: '#54e296' },
    { idx: 3,  name: '翡翠 3', tier: 'emerald', sub: 3, king: false, minRp: 260,   refExp: 100,         ic: 'crystal', c: '#6cf0a8' },
    { idx: 4,  name: '翡翠 4', tier: 'emerald', sub: 4, king: false, minRp: 420,   refExp: 200,         ic: 'crystal', c: '#8affc0' },
    { idx: 5,  name: '黃玉 1', tier: 'topaz',   sub: 1, king: false, minRp: 620,   refExp: 400,         ic: 'crystal', c: '#f0b840' },
    { idx: 6,  name: '黃玉 2', tier: 'topaz',   sub: 2, king: false, minRp: 860,   refExp: 800,         ic: 'crystal', c: '#f8c852' },
    { idx: 7,  name: '黃玉 3', tier: 'topaz',   sub: 3, king: false, minRp: 1140,  refExp: 1600,        ic: 'crystal', c: '#ffd868' },
    { idx: 8,  name: '黃玉 4', tier: 'topaz',   sub: 4, king: false, minRp: 1460,  refExp: 2400,        ic: 'crystal', c: '#ffe888' },
    { idx: 9,  name: '蛋白石 1', tier: 'opal',  sub: 1, king: false, minRp: 1820,  refExp: 3200,        ic: 'crystal', c: '#80d8ff' },
    { idx: 10, name: '蛋白石 2', tier: 'opal',  sub: 2, king: false, minRp: 2240,  refExp: 6400,        ic: 'crystal', c: '#9ee4ff' },
    { idx: 11, name: '蛋白石 3', tier: 'opal',  sub: 3, king: false, minRp: 2700,  refExp: 12800,       ic: 'crystal', c: '#c0f0ff' },
    { idx: 12, name: '蛋白石王', tier: 'opal',  sub: 4, king: true,  minRp: 3220,  refExp: 25600,       ic: 'crown',   c: '#d8f8ff' },
    { idx: 13, name: '黃金 1', tier: 'gold',    sub: 1, king: false, minRp: 3800,  refExp: 51200,       ic: 'trophy',  c: '#ffd34d' },
    { idx: 14, name: '黃金 2', tier: 'gold',    sub: 2, king: false, minRp: 4450,  refExp: 102400,      ic: 'trophy',  c: '#ffde6b' },
    { idx: 15, name: '黃金 3', tier: 'gold',    sub: 3, king: false, minRp: 5180,  refExp: 204800,      ic: 'trophy',  c: '#ffe98a' },
    { idx: 16, name: '黃金王', tier: 'gold',    sub: 4, king: true,  minRp: 6000,  refExp: 409600,      ic: 'crown',   c: '#fff2a8' },
    { idx: 17, name: '星辰 1', tier: 'star',    sub: 1, king: false, minRp: 6900,  refExp: 819200,      ic: 'star',    c: '#6aaeff' },
    { idx: 18, name: '星辰 2', tier: 'star',    sub: 2, king: false, minRp: 7900,  refExp: 1638400,     ic: 'star',    c: '#86c0ff' },
    { idx: 19, name: '星辰 3', tier: 'star',    sub: 3, king: false, minRp: 9000,  refExp: 3276800,     ic: 'star',    c: '#a6d2ff' },
    { idx: 20, name: '星辰王', tier: 'star',    sub: 4, king: true,  minRp: 10200, refExp: 6553600,     ic: 'crown',   c: '#cce6ff' },
    { idx: 21, name: '明月 1', tier: 'moon',    sub: 1, king: false, minRp: 11500, refExp: 13107200,    ic: 'sparkle', c: '#b88cff' },
    { idx: 22, name: '明月 2', tier: 'moon',    sub: 2, king: false, minRp: 12900, refExp: 26214400,    ic: 'sparkle', c: '#c9a6ff' },
    { idx: 23, name: '明月 3', tier: 'moon',    sub: 3, king: false, minRp: 14400, refExp: 52428800,    ic: 'sparkle', c: '#dcc2ff' },
    { idx: 24, name: '明月王', tier: 'moon',    sub: 4, king: true,  minRp: 16000, refExp: 104857600,   ic: 'crown',   c: '#eee0ff' },
    { idx: 25, name: '太陽 1', tier: 'sun',     sub: 1, king: false, minRp: 17800, refExp: 209715200,   ic: 'fire',    c: '#ff7b4a' },
    { idx: 26, name: '太陽 2', tier: 'sun',     sub: 2, king: false, minRp: 19800, refExp: 419430400,   ic: 'fire',    c: '#ff9468' },
    { idx: 27, name: '太陽 3', tier: 'sun',     sub: 3, king: false, minRp: 22000, refExp: 838860800,   ic: 'fire',    c: '#ffaf8a' },
    { idx: 28, name: '太陽王', tier: 'sun',     sub: 4, king: true,  minRp: 24400, refExp: 1677721600,  ic: 'crown',   c: '#ffd0b0' },
    { idx: 29, name: '靈魂 1', tier: 'soul',    sub: 1, king: false, minRp: 27000, refExp: 3355443200,  ic: 'crystal', c: '#ff6ec7' },
    { idx: 30, name: '靈魂 2', tier: 'soul',    sub: 2, king: false, minRp: 29800, refExp: 6710886400,  ic: 'crystal', c: '#ff8fd6' },
    { idx: 31, name: '靈魂 3', tier: 'soul',    sub: 3, king: false, minRp: 32800, refExp: 13421772800, ic: 'crystal', c: '#ffb3e6' },
    { idx: 32, name: '靈魂王', tier: 'soul',    sub: 4, king: true,  minRp: 36000, refExp: 26843545600, ic: 'crown',   c: '#fff0fa' },
  ];
  EB.rankOf = rp => {
    let cur = EB.RANKS[0];
    for (const r of EB.RANKS) if ((rp || 0) >= r.minRp) cur = r;
    return cur;
  };
  EB.nextRankOf = rp => {
    const cur = EB.rankOf(rp);
    return EB.RANKS[cur.idx + 1] || null;
  };

  /* ---------- 8 張對戰地圖 ＋ 3 張娛樂專屬地圖 ---------- */
  EB.MAPS = [
    { id: 'arena', name: '元素競技場', theme: 'arena', weather: 'none', w: 1700, h: 1150,
      gimmick: '中央四元素圖騰 ＋ 四柱掩體對稱平衡舞台',
      desc: '四元素圖騰中央石台配四柱掩體，最經典平衡嘅對戰舞台',
      obs: [
        { x: 850, y: 575, r: 64, k: 'totem' },
        { x: 550, y: 575, r: 34, k: 'pillar' }, { x: 1150, y: 575, r: 34, k: 'pillar' },
        { x: 850, y: 265, r: 44, k: 'rock' }, { x: 850, y: 885, r: 44, k: 'rock' },
        { x: 430, y: 370, r: 28, k: 'rock' }, { x: 1270, y: 780, r: 28, k: 'rock' },
        { x: 430, y: 780, r: 28, k: 'rock' }, { x: 1270, y: 370, r: 28, k: 'rock' },
      ], zones: [] },

    { id: 'ice_cave', name: '極寒冰洞', theme: 'ice_cave', weather: 'snow', w: 1700, h: 1150, ricochet: 2,
      gimmick: '中央滑冰區 ＋ 冰壁與冰晶可反彈遠程彈道（最多 2 次）',
      desc: '中央滑冰區會令角色滑行慣性大幅增加，而且子彈撞牆或冰晶會反彈！',
      obs: [
        { x: 500, y: 380, r: 42, k: 'crystal' }, { x: 1200, y: 380, r: 42, k: 'crystal' },
        { x: 500, y: 770, r: 42, k: 'crystal' }, { x: 1200, y: 770, r: 42, k: 'crystal' },
        { x: 850, y: 220, r: 34, k: 'crystal' }, { x: 850, y: 930, r: 34, k: 'crystal' },
      ],
      zones: [{ type: 'ice', x: 580, y: 390, w: 540, h: 370 }] },

    { id: 'dragon_shrine', name: '古龍神殿', theme: 'dragon_shrine', weather: 'ember', w: 1700, h: 1150,
      gimmick: '雙回復聖徽 ＋ 中央雷電石柱定時落雷暈眩範圍敵人',
      desc: '宏偉石柱祭壇加上雙回復聖徽，中央神殿柱每隔數秒會劈下範圍落雷！',
      obs: [
        { x: 850, y: 575, r: 52, k: 'pillar' },
        { x: 520, y: 410, r: 36, k: 'pillar' }, { x: 1180, y: 410, r: 36, k: 'pillar' },
        { x: 520, y: 740, r: 36, k: 'pillar' }, { x: 1180, y: 740, r: 36, k: 'pillar' },
        { x: 300, y: 575, w: 46, h: 140, k: 'wall' }, { x: 1400, y: 575, w: 46, h: 140, k: 'wall' },
      ],
      zones: [
        { type: 'healpad', x: 850, y: 200, r: 58 },
        { type: 'healpad', x: 850, y: 950, r: 58 },
        { type: 'lightning', x: 850, y: 575, r: 155, cd: 6.5 },
      ] },

    { id: 'fairy_forest', name: '精靈密林', theme: 'fairy_forest', weather: 'leaf', w: 1700, h: 1150,
      gimmick: '中央森林聖泉回血 ＋ 古木林間遮蔽埋伏',
      desc: '古木樹幹交錯成林間通道，埋伏同近戰突襲極具優勢',
      obs: [
        { x: 460, y: 310, r: 46, k: 'tree' }, { x: 1240, y: 310, r: 46, k: 'tree' },
        { x: 460, y: 840, r: 46, k: 'tree' }, { x: 1240, y: 840, r: 46, k: 'tree' },
        { x: 850, y: 410, r: 38, k: 'tree' }, { x: 850, y: 740, r: 38, k: 'tree' },
        { x: 640, y: 575, r: 32, k: 'rock' }, { x: 1060, y: 575, r: 32, k: 'rock' },
      ],
      zones: [{ type: 'healpad', x: 850, y: 575, r: 62 }] },

    { id: 'village', name: '邊境石村', theme: 'village', weather: 'leaf', w: 1760, h: 1180,
      gimmick: '石屋巷戰 ＋ 低矮灌木捷徑（只有浮空／飛行角色先飛得過）',
      desc: '石屋巷戰地形！中央兩排低矮灌木只有浮空角色可以直飛穿過！',
      obs: [
        { x: 430, y: 340, w: 150, h: 110, k: 'house' },
        { x: 1330, y: 340, w: 150, h: 110, k: 'house' },
        { x: 430, y: 840, w: 150, h: 110, k: 'house' },
        { x: 1330, y: 840, w: 150, h: 110, k: 'house' },
        { x: 880, y: 310, w: 220, h: 48, k: 'hedge', low: true },
        { x: 880, y: 870, w: 220, h: 48, k: 'hedge', low: true },
        { x: 880, y: 590, r: 48, k: 'well' },
      ], zones: [] },

    { id: 'pirate_ship', name: '怒海戰船', theme: 'pirate_ship', weather: 'wave', w: 1620, h: 980,
      gimmick: '狹長木甲板 ＋ 雙桅杆貨箱近距交火',
      desc: '狹長木製甲板，兩座巨型桅杆同貨箱分割戰場，節奏緊湊',
      obs: [
        { x: 520, y: 490, r: 44, k: 'mast' }, { x: 1100, y: 490, r: 44, k: 'mast' },
        { x: 810, y: 250, w: 92, h: 66, k: 'crate' }, { x: 810, y: 730, w: 92, h: 66, k: 'crate' },
        { x: 310, y: 260, w: 72, h: 60, k: 'crate' }, { x: 1310, y: 720, w: 72, h: 60, k: 'crate' },
      ], zones: [] },

    { id: 'lava_canyon', name: '熔岩裂谷', theme: 'lava_canyon', weather: 'ember', w: 1700, h: 1150,
      gimmick: '玄武岩窄橋通道 ＋ 密集掩體伏擊火拚',
      desc: '灼熱玄武岩峽谷，窄橋岩壁密集，小心岩漿紋路陷阱交火',
      obs: [
        { x: 850, y: 575, r: 58, k: 'rock' },
        { x: 600, y: 360, w: 120, h: 48, k: 'wall' }, { x: 1100, y: 360, w: 120, h: 48, k: 'wall' },
        { x: 600, y: 790, w: 120, h: 48, k: 'wall' }, { x: 1100, y: 790, w: 120, h: 48, k: 'wall' },
        { x: 320, y: 575, r: 40, k: 'rock' }, { x: 1380, y: 575, r: 40, k: 'rock' },
      ], zones: [] },

    { id: 'wind_sanctuary', name: '蒼風聖壇', theme: 'wind_sanctuary', weather: 'wind', w: 1700, h: 1150,
      gimmick: '順風加速陣 ＋ 上下強風氣流推力（吹動角色與飛彈）',
      desc: '雲端聖殿設有兩道順風加速陣及上下強風帶，善用氣流極速繞後突襲',
      obs: [
        { x: 850, y: 320, r: 36, k: 'pillar' }, { x: 850, y: 830, r: 36, k: 'pillar' },
        { x: 470, y: 575, r: 42, k: 'pillar' }, { x: 1230, y: 575, r: 42, k: 'pillar' },
        { x: 320, y: 250, r: 28, k: 'rock' }, { x: 1380, y: 250, r: 28, k: 'rock' },
        { x: 320, y: 900, r: 28, k: 'rock' }, { x: 1380, y: 900, r: 28, k: 'rock' },
      ],
      zones: [
        { type: 'boost', x: 850, y: 455, r: 58 },
        { type: 'boost', x: 850, y: 695, r: 58 },
        { type: 'gust', x: 180, y: 240, w: 1340, h: 150, fx: 210, fy: 0 },
        { type: 'gust', x: 180, y: 760, w: 1340, h: 150, fx: -210, fy: 0 },
      ] },

    // 專屬地圖（娛樂模式）
    { id: 'pitch', name: '綠茵球場', theme: 'pitch', weather: 'none', w: 1500, h: 860, gh: 120, gd: 64, special: true,
      gimmick: '雙側龍門 ＋ 近攻／技能大腳轟球入網',
      desc: '正規元素足球草地場', obs: [], zones: [] },
    { id: 'rink', name: '極速冰場', theme: 'rink', weather: 'snow', w: 1520, h: 860, gh: 110, gd: 60, special: true,
      gimmick: '全場鏡面低摩擦滑冰 ＋ 高彈力冰球對射',
      desc: '低摩擦鏡面冰球場', obs: [], zones: [{ type: 'ice', x: 40, y: 40, w: 1440, h: 780 }] },
    { id: 'track', name: '元素賽道', theme: 'track', weather: 'wind', w: 2200, h: 1400, special: true,
      gimmick: '方向箭咀引導 ＋ 四象限順風加速圈',
      desc: '設有明確方向箭咀與起終點線嘅環形加速賽道（GAME-33）',
      obs: [
        { x: 1100, y: 700, w: 1160, h: 460, k: 'infield' },
        { x: 520, y: 200, r: 26, k: 'rock' }, { x: 1680, y: 1200, r: 26, k: 'rock' },
      ],
      zones: [
        { type: 'boost', x: 1100, y: 210, r: 56 },
        { type: 'boost', x: 1960, y: 700, r: 56 },
        { type: 'boost', x: 1100, y: 1190, r: 56 },
        { type: 'boost', x: 240, y: 700, r: 56 },
      ],
      waypoints: [
        { x: 1100, y: 220 }, { x: 1680, y: 220 }, { x: 1960, y: 480 }, { x: 1960, y: 920 },
        { x: 1680, y: 1180 }, { x: 1100, y: 1180 }, { x: 520, y: 1180 }, { x: 240, y: 920 },
        { x: 240, y: 480 }, { x: 520, y: 220 },
      ] },
  ];
  EB.MAPM = Object.fromEntries(EB.MAPS.map(m => [m.id, m]));
  EB.PVP_MAPS = EB.MAPS.filter(m => !m.special);

  /* ---------- 4 大模式分類 × 20 模式 ---------- */
  EB.MODE_CATS = [
    { id: 'battle', ic: 'sword',    name: '對戰' },
    { id: 'quest',  ic: 'map',      name: '任務' },
    { id: 'enjoy',  ic: 'tent',     name: '娛樂' },
    { id: 'train',  ic: 'mountain', name: '訓練' },
  ];
  EB.MODES = {
    ffa:          { id: 'ffa', cat: 'battle', name: '大亂鬥',     time: 180, teamMode: false, maxSlots: 6, defMap: 'arena',          pickMap: true,  desc: '6 人自由混戰 3 分鐘，KO 最多就贏' },
    team:         { id: 'team', cat: 'battle', name: '隊伍戰',    time: 180, goal: 12, teamMode: true, maxSlots: 8, defMap: 'dragon_shrine', pickMap: true, desc: '藍隊 vs 紅隊（3v3 / 4v4），先達 12 次 KO 勝利' },
    duel:         { id: 'duel', cat: 'battle', name: '1v1 決鬥',  time: 180, goal: 2,  teamMode: true, maxSlots: 2, defMap: 'arena',         pickMap: true, desc: '一對一三戰兩勝（BO3），純粹拼技術走位' },
    king:         { id: 'king', cat: 'battle', name: '生存之王',  time: 210, goal: 3,  teamMode: true, maxSlots: 6, defMap: 'pirate_ship',   pickMap: true, desc: '每隊各有一位王者（皇冠＋血厚），先擊倒敵方王者 3 次勝' },
    symbol:       { id: 'symbol', cat: 'battle', name: '象徵物爭奪', time: 180, goal: 100, teamMode: true, maxSlots: 6, defMap: 'wind_sanctuary', pickMap: true, desc: '佔領地圖 3 座元素象徵物累積分數，先到 100 分勝' },
    crystal:      { id: 'crystal', cat: 'battle', name: '水晶爭奪戰', time: 180, goal: 30, teamMode: true, maxSlots: 6, defMap: 'dragon_shrine', pickMap: true, desc: '收集場上元素水晶（金晶 +3 分），擊倒對手爆出額外水晶！先 30 分勝' },
    lucky3:       { id: 'lucky3', cat: 'battle', name: '幸運 3 速戰', time: 150, goal: 3,  teamMode: false, maxSlots: 6, defMap: 'arena',         pickMap: true, desc: '6 人極速搶殺！高暴擊＋SP 加速充能，率先達成 3 次 KO 即勝' },
    assault:      { id: 'assault', cat: 'battle', name: '突襲（純近戰）', time: 180, goal: 12, teamMode: true, maxSlots: 6, defMap: 'village',    pickMap: true, desc: '禁用遠攻同魔法，純靠近戰斬擊、走位同防禦反擊！' },

    quest_dungeon:{ id: 'quest_dungeon', cat: 'quest', name: '地宮任務', time: 0, teamMode: false, maxSlots: 3, defMap: 'dragon_shrine', pickMap: false, boss: 'gargoyle', waves: [['slime','bat'], ['skel','skel_archer','golem']], desc: '3 階段地宮探索（支援 Lv1–5 難度與精英怪），討伐「石像鬼首領」' },
    quest_forest: { id: 'quest_forest',  cat: 'quest', name: '森林探險', time: 0, teamMode: false, maxSlots: 3, defMap: 'fairy_forest',  pickMap: false, boss: 'treant',   waves: [['slime','shroom'], ['shroom','bat','golem']], desc: '深入精靈密林清剿菇菇群（支援 Lv1–5 難度），擊敗「古樹精魔王」' },
    quest_volcano:{ id: 'quest_volcano', cat: 'quest', name: '火山探險', time: 0, teamMode: false, maxSlots: 3, defMap: 'lava_canyon',   pickMap: false, boss: 'dragon',   waves: [['bat','skel','golem'], ['skel_knight','golem','shroom']], desc: '挑戰熔岩峽谷高壓敵陣（支援 Lv1–5 難度），屠滅終極「炎龍領主」' },

    soccer:       { id: 'soccer',    cat: 'enjoy', name: '足球大賽', time: 180, teamMode: true, maxSlots: 6, defMap: 'pitch',         pickMap: false, desc: '3v3 動作足球，近攻／技能轟飛足球射入龍門' },
    hockey:       { id: 'hockey',    cat: 'enjoy', name: '極速冰球', time: 180, teamMode: true, maxSlots: 6, defMap: 'rink',          pickMap: false, desc: '鏡面滑冰場地＋高彈跳冰球，極快節奏互射對攻！' },
    snowball:     { id: 'snowball',  cat: 'enjoy', name: '雪球大戰', time: 150, teamMode: true, maxSlots: 6, defMap: 'ice_cave',      pickMap: true,  desc: '無限免 MP 投擲雪球，連中 2 發即凍住對手再擊飛！' },
    dodgeball:    { id: 'dodgeball', cat: 'enjoy', name: '極速躲避球', time: 150, goal: 10, teamMode: true, maxSlots: 6, defMap: 'arena',    pickMap: true,  desc: '免 MP 互擲高反彈能量球，近戰揮擊可將敵球彈返過去！先 10 KO 勝' },
    skel_surv:    { id: 'skel_surv', cat: 'enjoy', name: '骷髏生存', time: 0,   teamMode: false, maxSlots: 1, defMap: 'village',       pickMap: true,  desc: '單人割草生存！自動吸取經驗晶石＋場上吸取盾道具，升級三選一強化' },
    race:         { id: 'race',      cat: 'enjoy', name: '元素賽跑', time: 180, teamMode: false, maxSlots: 4, defMap: 'track',         pickMap: false, desc: '順著箭咀賽道跑完 3 圈衝過終點牌，可以用招阻攔對手' },

    tower:        { id: 'tower',     cat: 'train', name: '極限爬塔', time: 0,   teamMode: false, maxSlots: 1, defMap: 'arena',         pickMap: true,  desc: '逐層挑戰 1–50 層強敵，每 5 層鎮守元素首領' },
    surv:         { id: 'surv',      cat: 'train', name: '無盡生存', time: 0,   teamMode: false, maxSlots: 3, defMap: 'arena',         pickMap: true,  desc: '經典波次怪物防守（3 條命，每 5 波出現元素魔王）' },
    tut:          { id: 'tut',       cat: 'train', name: '新手教學', time: 0,   teamMode: false, maxSlots: 1, defMap: 'arena',         pickMap: false, desc: '跟住手勢提示玩一次就識移動、攻擊、防禦、技能同相剋' },
  };

  /* ---------- 對戰快捷表情氣泡 ＋ 原創角色飾品 ---------- */
  EB.EMOTES = [
    { id: 'go',    ic: 'sword',    txt: '衝鋒！' },
    { id: 'def',   ic: 'shield',   txt: '集合防守！' },
    { id: 'taunt', ic: 'fire',     txt: '放馬過嚟！' },
    { id: 'gg',    ic: 'thumbsup', txt: '好波！' },
  ];

  EB.COSMETICS = [
    { id: 'hat_crown',  slot: 'hat',  name: '星輝皇冠', ic: 'crown',   price: 180, desc: '金色小皇冠造型（純外觀裝飾，展現王者氣勢）' },
    { id: 'hat_halo',   slot: 'hat',  name: '聖光環',   ic: 'sparkle', price: 220, desc: '懸浮頭頂嘅聖潔光圈裝飾' },
    { id: 'hat_horns',  slot: 'hat',  name: '晶焰角',   ic: 'fire',    price: 240, desc: '銳利燃燒造型雙角頭飾' },
    { id: 'hat_ears',   slot: 'hat',  name: '靈狐耳',   ic: 'pet',     price: 200, desc: '俏皮靈動元素狐耳頭飾' },
    { id: 'cape_royal', slot: 'cape', name: '王者金披', ic: 'crown',   price: 200, desc: '華麗滾金邊皇家披風外觀' },
    { id: 'cape_wings', slot: 'cape', name: '元素光翼', ic: 'wind',    price: 280, desc: '背後展開飄逸半透明元素雙翼' },
    { id: 'cape_scarf', slot: 'cape', name: '疾風長巾', ic: 'wind',    price: 180, desc: '迎風飄揚嘅動感戰士長領巾' },
    { id: 'aura_ring',  slot: 'aura', name: '元素法陣', ic: 'crystal', price: 260, desc: '腳下旋轉刻紋魔法陣光環' },
    { id: 'aura_stars', slot: 'aura', name: '星塵環繞', ic: 'star',    price: 260, desc: '四顆晶亮星辰環繞角色舞動' },
    { id: 'aura_flame', slot: 'aura', name: '熾焰光環', ic: 'fire',    price: 280, desc: '腳底躍動元素光圈特效' },
  ];
  EB.COSM_M = Object.fromEntries(EB.COSMETICS.map(c => [c.id, c]));

  /* ---------- 骷髏生存 升級 Buff ---------- */
  EB.SKEL_BUFFS = [
    { id: 'multishot', icon: 'bow',     name: '多重射擊 +1', desc: '遠攻額外增加 1 發扇形彈幕' },
    { id: 'atkspeed',  icon: 'bolt',    name: '連發加速',     desc: '近戰同遠攻冷卻縮短 20%' },
    { id: 'power',     icon: 'bomb',    name: '火力爆發',     desc: '所有攻擊傷害提升 25%' },
    { id: 'haste',     icon: 'wind',    name: '疾行步伐',     desc: '移動速度提升 15%，MP/BP 回得更快' },
    { id: 'magnet',    icon: 'magnet',  name: '強力吸晶',     desc: '經驗晶石吸收範圍 +50% 兼立即回滿 30% HP' },
    { id: 'lifesteal', icon: 'heart',   name: '嗜血回復',     desc: '每擊敗 1 隻骷髏回復 5 HP，上限 HP +20' },
  ];

  EB.DIFF = {
    easy:   { id: 'easy',   name: '易',   react: 0.50, err: 0.30, lead: 0.30, dodge: 0.12, dmg: 0.75, fire: 1.6, skill: 0.5, hp: 0.90 },
    normal: { id: 'normal', name: '普通', react: 0.30, err: 0.15, lead: 0.70, dodge: 0.32, dmg: 0.95, fire: 3.2, skill: 1.0, hp: 1.00 },
    hard:   { id: 'hard',   name: '難',   react: 0.16, err: 0.07, lead: 1.00, dodge: 0.60, dmg: 1.12, fire: 4.5, skill: 1.6, hp: 1.12 },
  };

  /* ---------- 鍵位預設 ---------- */
  EB.KEY_PRESETS = {
    classic: { up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright', run: 'a', melee: 's', shot: 'd', guard: ' ', magic: 'r', skill: 'f', sc1: 'q', sc2: 'w', sc3: 'e' },
    wasd:    { up: 'w', down: 's', left: 'a', right: 'd', run: 'shift', melee: 'j', shot: 'k', guard: 'l', magic: 'u', skill: 'i', sc1: '1', sc2: '2', sc3: '3' },
  };
  EB.KEY_NAMES = {
    up: '前進 / 上', down: '後退 / 下', left: '左轉 / 左', right: '右轉 / 右',
    run: '奔跑', melee: '近戰攻擊', shot: '遠程攻擊', guard: '防禦 / 後撤',
    magic: '魔法卡', skill: '必殺技能', sc1: '卷軸 1', sc2: '卷軸 2', sc3: '卷軸 3',
  };
  EB.formatKey = k => {
    if (!k) return '未設';
    const map = { ' ': '空白鍵', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', shift: 'Shift', control: 'Ctrl' };
    return map[k] || k.toUpperCase();
  };

  /* ---------- 大廳模擬房間生成器 ---------- */
  EB.generateCuratedRooms = function generateCuratedRooms(chId) {
    const ch = EB.CH_MAP[chId] || EB.CHANNELS[0];
    const rooms = [
      { id: 1, title: '熱血自由大亂鬥',   mode: 'ffa',           map: 'arena',          size: 6, diff: ch.diff, bots: 5 },
      { id: 2, title: '古龍神殿團隊戰',   mode: 'team',          map: 'dragon_shrine',  size: 3, diff: ch.diff, bots: 5 },
      { id: 3, title: '1v1 單挑練習房',   mode: 'duel',          map: 'arena',          size: 1, diff: ch.diff, bots: 1 },
      { id: 4, title: '海盜船生存之王',   mode: 'king',          map: 'pirate_ship',    size: 3, diff: ch.diff, bots: 5 },
      { id: 5, title: '水晶爭奪大戰',     mode: 'crystal',       map: 'dragon_shrine',  size: 3, diff: ch.diff, bots: 5 },
      { id: 6, title: '極速躲避球 3v3',   mode: 'dodgeball',     map: 'arena',          size: 3, diff: ch.diff, bots: 5 },
      { id: 7, title: '幸運 3 閃電搶殺',  mode: 'lucky3',        map: 'arena',          size: 6, diff: ch.diff, bots: 5 },
      { id: 8, title: '蒼風象徵物搶點',   mode: 'symbol',        map: 'wind_sanctuary', size: 3, diff: ch.diff, bots: 5 },
      { id: 9, title: '村莊純近戰突襲',   mode: 'assault',       map: 'village',        size: 3, diff: ch.diff, bots: 5 },
      { id: 10, title: '地宮討伐石像鬼',  mode: 'quest_dungeon', map: 'dragon_shrine',  size: 3, diff: ch.diff, bots: 2, allies: true },
      { id: 11, title: '極速冰球 3v3',    mode: 'hockey',        map: 'rink',           size: 3, diff: ch.diff, bots: 5 },
      { id: 12, title: '骷髏割草單人生存',mode: 'skel_surv',     map: 'village',        size: 1, diff: ch.diff, bots: 0 },
      { id: 13, title: '環形元素賽跑',    mode: 'race',          map: 'track',          size: 4, diff: ch.diff, bots: 3 },
      { id: 14, title: '足球聯賽 3v3',    mode: 'soccer',        map: 'pitch',          size: 3, diff: ch.diff, bots: 5 },
      { id: 15, title: '極限試煉爬塔',    mode: 'tower',         map: 'arena',          size: 1, diff: ch.diff, bots: 0 },
    ];
    return rooms;
  };
})();
