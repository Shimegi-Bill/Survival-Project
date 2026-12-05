/* ============================================================
   元素亂鬥 — 頻道、大廳、房間準備、商店、倉庫合成、重播與結算介面
   （全面棄用系統原生下拉列表，全部用自訂深色元件）
   ============================================================ */
(function () {
  'use strict';
  const EB = window.EB = window.EB || {};
  const {
    $, $$, clamp, pick, rand, TAU, elBadge, escHTML, todayKey, sfx, toast, openOl, closeOl, anyOl,
    EL, EL_IDS, BEATS, CH, CHM, MON, CATS, CAT_N, KIND, KINDS, PASS, FXD, PETS, PETM, SCROLLS, SCROLLM,
    SYNTH_CARDS, SYNTHM, SILVER, CHANNELS, CH_MAP, RANKS, rankOf, nextRankOf, MAPS, MAPM, PVP_MAPS,
    MODE_CATS, MODES, SKEL_BUFFS, DIFF, KEY_PRESETS, KEY_NAMES, formatKey, generateCuratedRooms,
    melOf, shotRange, chName, petName, rankName, charGrades, EMOTES, COSMETICS, COSM_M, CARD_MAX, GOLD_GAMES, SKILL_COST,
  } = EB;

  function rkBadgeHTML(rk) {
    return `<img class="eb-rk-img" src="${EB.renderRankIcon(rk.idx)}" alt="">${escHTML(rankName(rk))}`;
  }
  function cardImgHTML(c, cls = '') {
    const src = EB.renderCardArt ? EB.renderCardArt(c) : '';
    return src ? `<img class="${cls}" src="${src}" alt="">` : EB.cardIcon(c);
  }
  function gradesHTML(ch) {
    const arr = charGrades ? charGrades(ch) : [];
    return arr.map(g => `<span class="eb-gbadge">${g.k}<i class="g-${g.g}">${g.g}</i></span>`).join('');
  }

  EB.inMatch = false;
  EB.lastStart = null;
  EB.curRoom = { title: '熱血自由大亂鬥', mode: 'ffa', map: 'arena', size: 3, allies: true, floor: 1, questLv: 1, noPickups: false, noDebuff: false, playerTeam: 0, diff: 'normal', bots: [] };
  let activeScreen = 'title';

  function segHTML(key, opts, cur) {
    return `<div class="seg" data-seg="${key}">${opts.map(o => `<button data-v="${o[0]}" class="${String(o[0]) === String(cur) ? 'on' : ''}">${o[1]}</button>`).join('')}</div>`;
  }

  /* ---------- 畫面切換 ---------- */
  const showScreen = EB.showScreen = function showScreen(id) {
    activeScreen = id;
    $$('body > .scr').forEach(s => s.classList.remove('on'));
    if (id === 'hud') {
      $('#hud').classList.add('on');
      if (!EB.G || !EB.G.replay) $('#ctrl').classList.add('on');
      if (EB.G && EB.G.mode === 'tut') $('#tut').classList.add('on');
    } else {
      const el = $('#' + id);
      if (el) el.classList.add('on');
    }
    EB.needDraw = true;
  };

  EB.goTitle = function goTitle() {
    EB.inMatch = false; EB.G = null; EB.tutHide();
    $('#bSkip').classList.remove('on');
    showScreen('title');
    EB.BGM.stop();
    if (EB.releaseWake) EB.releaseWake();
  };

  EB.goChannel = function goChannel() {
    EB.inMatch = false; EB.G = null; EB.tutHide();
    $('#bSkip').classList.remove('on');
    showScreen('scrChannel');
    renderChannel();
    EB.BGM.play('lobby');
    if (EB.releaseWake) EB.releaseWake();
  };

  const goLobby = EB.goLobby = function goLobby() {
    EB.inMatch = false; EB.G = null; EB.tutHide();
    $('#bSkip').classList.remove('on');
    showScreen('scrLobby');
    renderLobby();
    if (EB.resize) EB.resize();
    dailyGift();
    EB.BGM.play('lobby');
    if (EB.releaseWake) EB.releaseWake();
    if (EB.tryReload) setTimeout(EB.tryReload, 300);
  };

  function defaultBotsForRoom(r) {
    const mdef = MODES[r.mode];
    const pch = EB.S.ch;
    const pool = CH.filter(c => c.id !== pch);
    const out = [];
    if (!mdef) return out;
    if (r.mode === 'ffa' || r.mode === 'lucky3') {
      for (let i = 0; i < 5; i++) out.push({ ch: pool[i % pool.length].id, team: i + 1, diff: r.diff || EB.S.diff, lv: 0 });
    } else if (r.mode === 'duel') {
      out.push({ ch: pool[0].id, team: 1, diff: r.diff || EB.S.diff, lv: 0 });
    } else if (mdef.teamMode) {
      const n = r.size || 3;
      for (let i = 1; i < n; i++) out.push({ ch: pool[i % pool.length].id, team: 0, diff: r.diff || EB.S.diff, lv: 0 });
      for (let i = 0; i < n; i++) out.push({ ch: pool[(i + 3) % pool.length].id, team: 1, diff: r.diff || EB.S.diff, lv: 0 });
    } else if (r.mode === 'race') {
      for (let i = 0; i < 3; i++) out.push({ ch: pool[i % pool.length].id, team: i + 1, diff: r.diff || EB.S.diff, lv: 0 });
    } else if (r.mode === 'surv' || r.mode.startsWith('quest_')) {
      if (r.allies !== false) {
        for (let i = 0; i < 2; i++) out.push({ ch: pool[i % pool.length].id, team: 0, diff: r.diff || EB.S.diff, lv: 0 });
      }
    }
    return out;
  }

  const goRoom = EB.goRoom = function goRoom(roomCfg) {
    const chCfg = CH_MAP[EB.S.channel] || CHANNELS[0];
    const base = Object.assign({
      title: '自訂對戰房', mode: 'ffa', map: 'arena', size: 3, allies: true, floor: 1,
      questLv: 1, noPickups: false, noDebuff: false, playerTeam: 0, diff: chCfg.diff,
    }, roomCfg || {});
    base.bots = roomCfg && Array.isArray(roomCfg.bots) ? roomCfg.bots : defaultBotsForRoom(base);
    EB.curRoom = base;
    showScreen('scrRoom');
    renderRoom();
    EB.BGM.play('lobby');
  };

  /* ---------- 頻道選擇 ---------- */
  function renderChannel() {
    const S = EB.S, rk = rankOf(S.rp), ch = CHM[S.ch] || CH[0];
    $('#chRankBadge').innerHTML = rkBadgeHTML(rk);
    $('#chCoinN').textContent = S.coins;
    $('#chMainEl').className = 'elb e-' + ch.el;
    $('#chMainEl').textContent = EL[ch.el].name;
    $('#chMainName').textContent = chName(ch);
    $('#chMainRole').textContent = ch.role;
    const eq = EB.equipped(), ceq = $('#chEquipRow');
    if (ceq) ceq.innerHTML = CATS.map((cat, i) => {
      const c = eq[i];
      return `<span class="eb-pv-chip">${c ? `${cardImgHTML(c)} Lv${c.lv}` : `${CAT_N[cat]}：空`}</span>`;
    }).join('');
    $('#channelGrid').innerHTML = CHANNELS.map(c => {
      const rrk = c.recRank ? rankName(RANKS[c.recRank - 1] || RANKS[0]) : '碎石起';
      return `<button class="eb-chan-card ${S.channel === c.id ? 'on' : ''}" data-ch="${c.id}">
        <div class="eb-chan-ic">${c.ic}</div>
        <div class="eb-chan-info"><b>${c.name}</b><span>${c.desc}</span><div><span class="eb-chan-rec">推薦階級：${escHTML(rrk)}+</span></div></div>
        <div class="eb-chan-mul">${c.badge}</div>
      </button>`;
    }).join('');
    $$('#channelGrid .eb-chan-card').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      S.channel = b.dataset.ch;
      S.diff = CH_MAP[S.channel].diff;
      EB.save();
      goLobby();
    }));
  }

  /* ---------- 大廳 ---------- */
  const LB = { cat: 'all', sort: 0 };
  const renderLobby = EB.renderLobby = function renderLobby() {
    const S = EB.S, ch = CHM[S.ch] || CH[0], rk = rankOf(S.rp), chCfg = CH_MAP[S.channel] || CHANNELS[0];
    $('#bSwitchCh').textContent = `${chCfg.ic} ${chCfg.name} ${chCfg.badge} ▾`;
    $('#lbRankBadge').innerHTML = rkBadgeHTML(rk);
    $('#lbRpText').textContent = `${S.rp || 0} RP`;
    $('#lbCoinN').textContent = S.coins;
    $('#coinN2').textContent = S.coins;
    $('#coinN3').textContent = S.coins;
    $('#coinNChars').textContent = S.coins;
    const totalW = EL_IDS.reduce((a, e) => a + (S.white[e] || 0), 0);
    $('#lbWhiteN b').textContent = totalW;
    $('#pvEl').className = 'elb e-' + ch.el; $('#pvEl').textContent = EL[ch.el].name;
    $('#pvName').textContent = chName(ch);
    $('#pvRank').textContent = rankName(rk);
    $('#pvSk').textContent = `必殺技：${ch.sk.name}`;

    const eq = EB.equipped();
    $('#pvEquipRow').innerHTML = CATS.map((cat, i) => {
      const c = eq[i];
      return `<span class="eb-pv-chip">${c ? `${cardImgHTML(c)} Lv${c.lv}` : `${CAT_N[cat]}：空`}</span>`;
    }).join('');
    $('#pvScrollRow').innerHTML = S.scrollEquip.map((sid, i) => {
      const sc = SCROLLM[sid]; const cnt = S.scrolls[sid] || 0;
      return `<span>${['Q', 'W', 'E'][i]}:${sc ? sc.icon : ''}${cnt}</span>`;
    }).join('　');

    const rf = $('#roomFilter');
    if (rf) {
      rf.innerHTML = [['all', '全部'], ...MODE_CATS.map(c => [c.id, c.name])].map(([k, n]) =>
        `<button data-rcat="${k}" class="${LB.cat === k ? 'on' : ''}">${n}</button>`).join('');
      $$('#roomFilter button').forEach(b => b.addEventListener('click', () => { sfx('click'); LB.cat = b.dataset.rcat; renderLobby(); }));
    }
    if ($('#bRoomSort')) $('#bRoomSort').textContent = ['↕ 預設', '↕ 人數', '↕ 模式'][LB.sort];

    let rooms = generateCuratedRooms(S.channel);
    if (LB.cat !== 'all') rooms = rooms.filter(r => MODES[r.mode] && MODES[r.mode].cat === LB.cat);
    if (LB.sort === 1) rooms = rooms.slice().sort((a, b) => (b.bots || 0) - (a.bots || 0));
    else if (LB.sort === 2) rooms = rooms.slice().sort((a, b) => String(MODES[a.mode].cat).localeCompare(MODES[b.mode].cat));

    $('#roomList').innerHTML = rooms.map(r => {
      const m = MODES[r.mode], mp = MAPM[r.map];
      return `<button class="eb-room-item" data-rid="${r.id}">
        <div class="eb-room-row">
          ${mp ? `<img class="eb-room-thumb" src="${EB.renderMapThumb(mp)}" alt="">` : ''}
          <div class="eb-room-meta">
            <div class="eb-ri-top"><b>${escHTML(r.title)}</b><span class="eb-ri-tag">${m.name}</span></div>
            <div class="eb-ri-sub"><span>🗺️ ${mp ? mp.name : r.map}</span><span>👥 ${1 + (r.bots || 0)}/${m.maxSlots}</span></div>
          </div>
        </div>
      </button>`;
    }).join('');
    $$('#roomList .eb-room-item').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      const r = rooms.find(x => x.id === +b.dataset.rid);
      if (r) goRoom({ title: r.title, mode: r.mode, map: r.map, size: r.size, allies: r.allies, diff: r.diff });
    }));
  };

  /* ---------- 房間準備 ---------- */
  function renderRoom() {
    const S = EB.S, R = EB.curRoom, ch = CHM[S.ch] || CH[0];
    const mdef = MODES[R.mode] || MODES.ffa, mpid = mdef.pickMap ? R.map : mdef.defMap;
    const mp = MAPM[mpid] || MAPS[0], chCfg = CH_MAP[S.channel] || CHANNELS[0];
    R.map = mp.id;

    $('#rmTitle').textContent = R.title || `${mdef.name} 房間`;
    $('#rmChanBadge').textContent = `${chCfg.ic} ${chCfg.name} ${chCfg.badge}`;
    $('#rmCharEl').className = 'elb e-' + ch.el; $('#rmCharEl').textContent = EL[ch.el].name;
    $('#rmCharName').textContent = chName(ch);
    $('#rmCharRole').textContent = ch.role;
    const rmG = $('#rmGrades'); if (rmG) rmG.innerHTML = gradesHTML(ch);

    const palIdx = S.palettes[ch.id] || 0;
    $('#rmPalRow').innerHTML = (ch.palettes || []).map((p, i) => `<button class="eb-pal-dot ${i === palIdx ? 'on' : ''}" data-pal="${i}" style="background:linear-gradient(135deg,${p.hair},${p.body})" title="${p.name}"></button>`).join('');
    $$('#rmPalRow .eb-pal-dot').forEach(b => b.addEventListener('click', () => {
      sfx('click'); S.palettes[ch.id] = +b.dataset.pal; EB.save(); renderRoom();
    }));

    const eq = EB.equipped();
    $('#rmCardSlots').innerHTML = CATS.map((cat, i) => {
      const c = eq[i];
      if (!c) return `<button class="eb-rm-card" data-slot="${i}"><i>＋</i><b>${CAT_N[cat]}</b><span>未裝</span></button>`;
      return `<button class="eb-rm-card ${c.gold ? 'gold' : ''}" data-slot="${i}">${cardImgHTML(c, 'ic-img')}<b>${escHTML(EB.cardName(c))}</b><span>Lv${c.lv} · ${EB.actRate(c, ch, eq)}%</span></button>`;
    }).join('');
    $$('#rmCardSlots .eb-rm-card').forEach(b => b.addEventListener('click', () => {
      sfx('click'); CV.tab = 'eq'; CV.filt = CATS[+b.dataset.slot]; renderCards(); openOl('#olCards');
    }));

    $('#rmScrollSlots').innerHTML = S.scrollEquip.map((sid, i) => {
      const sc = SCROLLM[sid], cnt = S.scrolls[sid] || 0;
      return `<button class="eb-rm-scroll" data-scslot="${i}"><b>${['Q', 'W', 'E'][i]}</b><span>${sc ? sc.icon + sc.name : '空'}</span><small>×${cnt}</small></button>`;
    }).join('');
    $$('#rmScrollSlots .eb-rm-scroll').forEach(b => b.addEventListener('click', () => {
      sfx('click'); EB.openScrollPick(+b.dataset.scslot);
    }));

    // 地圖與模式卡片
    const thumbImg = new Image();
    thumbImg.onload = () => { const c = $('#rmMapThumb').getContext('2d'); c.clearRect(0, 0, 150, 100); c.drawImage(thumbImg, 0, 0, 150, 100); };
    thumbImg.src = EB.renderMapThumb(mp);
    $('#rmModeName').textContent = mdef.name + (R.mode.startsWith('quest_') ? ` Lv.${R.questLv || 1}` : '');
    $('#rmMapName').textContent = mp.name;
    $('#rmModeDesc').textContent = mdef.desc + (R.noPickups ? ' · 停道具' : '') + (R.noDebuff ? ' · 停異常' : '');

    $('#rmDiffSeg').innerHTML = segHTML('rmdiff', [['easy', '易'], ['normal', '普通'], ['hard', '難']], R.diff || S.diff);
    $$('#rmDiffSeg button').forEach(b => b.addEventListener('click', () => {
      sfx('click'); R.diff = b.dataset.v; S.diff = R.diff; EB.save(); renderRoom();
    }));

    const tw = $('#rmTeamWrap');
    if (mdef.teamMode && R.mode !== 'duel' && R.mode !== 'soccer' && R.mode !== 'hockey') {
      tw.style.display = 'flex';
      $('#rmTeamSeg').innerHTML = segHTML('rmsize', [[3, '3 對 3'], [4, '4 對 4']], R.size || 3);
      $$('#rmTeamSeg button').forEach(b => b.addEventListener('click', () => {
        sfx('click'); R.size = +b.dataset.v; R.bots = defaultBotsForRoom(R); renderRoom();
      }));
    } else if (R.mode === 'surv' || R.mode.startsWith('quest_')) {
      tw.style.display = 'flex';
      $('#rmTeamSeg').innerHTML = segHTML('rmallies', [['1', '有 2 隊友'], ['0', '單人挑戰']], R.allies !== false ? '1' : '0');
      $$('#rmTeamSeg button').forEach(b => b.addEventListener('click', () => {
        sfx('click'); R.allies = b.dataset.v === '1'; R.bots = defaultBotsForRoom(R); renderRoom();
      }));
    } else if (R.mode === 'tower') {
      tw.style.display = 'flex';
      const maxCp = Math.max(1, Math.floor((S.towerBest || 0) / 5) * 5 + 1);
      const floors = []; for (let f = 1; f <= Math.min(46, maxCp); f += (f === 1 ? 4 : 5)) floors.push([f, `第 ${f} 層`]);
      if (floors.length < 2) floors.push([1, '第 1 層']);
      $('#rmTeamSeg').innerHTML = segHTML('rmfl', floors.slice(-4), R.floor || 1);
      $$('#rmTeamSeg button').forEach(b => b.addEventListener('click', () => {
        sfx('click'); R.floor = +b.dataset.v; renderRoom();
      }));
    } else {
      tw.style.display = 'none';
    }

    // 參戰成員格
    const slots = [];
    slots.push(`<button class="eb-slotcard me ${mdef.teamMode ? (R.playerTeam ? 'teamB' : 'teamA') : ''}" data-pswap>
      <span class="elb e-${ch.el}">${EL[ch.el].name}</span>
      <div class="eb-sl-meta"><b>你（${escHTML(chName(ch))}）</b><small>${mdef.teamMode ? (R.playerTeam ? '紅隊・點換隊' : '藍隊・點換隊') : '房主'}</small></div>
    </button>`);
    const maxBots = Math.max(0, mdef.maxSlots - 1);
    for (let i = 0; i < maxBots; i++) {
      const b = R.bots[i];
      if (b) {
        const bc = CHM[b.ch] || CH[0];
        const tcls = mdef.teamMode ? (b.team ? 'teamB' : 'teamA') : '';
        slots.push(`<button class="eb-slotcard ${tcls}" data-bidx="${i}">
          <span class="elb e-${bc.el}">${EL[bc.el].name}</span>
          <div class="eb-sl-meta"><b>🤖 ${escHTML(chName(bc))}</b><small>${b.lv ? `卡Lv${b.lv} · ` : ''}${DIFF[b.diff || R.diff].name} · 點更改</small></div>
        </button>`);
      } else {
        slots.push(`<button class="eb-slotcard empty" data-badd="${i}">＋ 加電腦</button>`);
      }
    }
    $('#rmSlots').innerHTML = slots.join('');
    $$('#rmSlots [data-pswap]').forEach(b => b.addEventListener('click', () => {
      if (!mdef.teamMode) return;
      sfx('click'); R.playerTeam = 1 - (R.playerTeam || 0); renderRoom();
    }));
    $$('#rmSlots [data-bidx]').forEach(b => b.addEventListener('click', () => { sfx('click'); openBotPick(+b.dataset.bidx); }));
    $$('#rmSlots [data-badd]').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      const pool = CH.filter(c => c.id !== S.ch);
      const bIdx = +b.dataset.badd;
      R.bots.push({ ch: pick(pool).id, team: mdef.teamMode ? (bIdx % 2 === 0 ? 1 : 0) : R.bots.length + 1, diff: R.diff, lv: 0 });
      renderRoom();
    }));
  }

  /* ---------- 建立房間／選擇模式與地圖彈窗（三欄） ---------- */
  const CR = { cat: 'battle', mode: 'ffa', map: 'arena', size: 3, allies: true, diff: 'normal', title: '', _customTitle: false, questLv: 1, noPickups: false, noDebuff: false };
  const openCreateRoom = EB.openCreateRoom = function openCreateRoom(fromRoom) {
    if (fromRoom && EB.curRoom) {
      CR.mode = EB.curRoom.mode;
      CR.cat = (MODES[CR.mode] && MODES[CR.mode].cat) || 'battle';
      CR.map = EB.curRoom.map; CR.size = EB.curRoom.size || 3; CR.allies = EB.curRoom.allies !== false;
      CR.diff = EB.curRoom.diff || EB.S.diff;
      CR.title = EB.curRoom.title || `${MODES[CR.mode].name} 自訂房`;
      CR._customTitle = !!EB.curRoom.title;
      CR.questLv = EB.curRoom.questLv || 1;
      CR.noPickups = !!EB.curRoom.noPickups;
      CR.noDebuff = !!EB.curRoom.noDebuff;
    } else {
      CR.diff = (CH_MAP[EB.S.channel] || CHANNELS[0]).diff;
      CR._customTitle = false;
      CR.title = `${MODES[CR.mode].name} 自訂房`;
      CR.questLv = 1; CR.noPickups = false; CR.noDebuff = false;
    }
    if ($('#crTitleIn')) $('#crTitleIn').value = CR.title;
    renderCreateRoom();
    openOl('#olCreateRoom');
  };

  function renderCreateRoom() {
    $('#crCats').innerHTML = MODE_CATS.map(c => `<button data-cat="${c.id}" class="${CR.cat === c.id ? 'on' : ''}">${c.name}</button>`).join('');
    $$('#crCats button').forEach(b => b.addEventListener('click', () => {
      sfx('click'); CR.cat = b.dataset.cat;
      const first = Object.values(MODES).find(m => m.cat === CR.cat);
      if (first) {
        CR.mode = first.id; CR.map = first.defMap;
        if (!CR._customTitle) { CR.title = `${first.name} 自訂房`; if ($('#crTitleIn')) $('#crTitleIn').value = CR.title; }
      }
      renderCreateRoom();
    }));

    const modes = Object.values(MODES).filter(m => m.cat === CR.cat && m.id !== 'tut');
    $('#crModes').innerHTML = modes.map(m => `<button class="eb-cr-mode ${CR.mode === m.id ? 'on' : ''}" data-m="${m.id}"><b>${m.name}</b><span>${m.desc}</span></button>`).join('');
    $$('#crModes button').forEach(b => b.addEventListener('click', () => {
      sfx('click'); CR.mode = b.dataset.m;
      const mdef = MODES[CR.mode];
      if (!mdef.pickMap) CR.map = mdef.defMap;
      else if (MAPM[CR.map] && MAPM[CR.map].special) CR.map = mdef.defMap;
      if (!CR._customTitle) { CR.title = `${mdef.name} 自訂房`; if ($('#crTitleIn')) $('#crTitleIn').value = CR.title; }
      renderCreateRoom();
    }));

    const mdef = MODES[CR.mode];
    const mi = $('#crModeInfo');
    if (mi) mi.innerHTML = `<h3>${escHTML(mdef.name)}</h3>
      <div><span class="eb-badge">${mdef.teamMode ? '組隊對抗' : '個人競技 / 協力'}</span> <span class="eb-badge">上限 ${mdef.maxSlots} 人</span></div>
      ${mdef.goal ? `<div>勝利目標：<b>${mdef.goal}</b></div>` : ''}
      ${mdef.time ? `<div>對戰限時：<b>${Math.round(mdef.time / 60 * 10) / 10} 分鐘</b></div>` : ''}
      <div style="color:var(--ink2)">${escHTML(mdef.desc)}</div>`;

    const curMp = MAPM[CR.map] || MAPS[0], mpi = $('#crMapInfo');
    if (mpi) mpi.innerHTML = `<img src="${EB.renderMapThumb(curMp)}" alt="${escHTML(curMp.name)}">
      <h3>${escHTML(curMp.name)}</h3>
      ${curMp.gimmick ? `<div style="color:#8affd4;font-weight:700">⚡ ${escHTML(curMp.gimmick)}</div>` : ''}
      <div style="color:var(--ink2)">${escHTML(curMp.desc || '')}</div>`;

    const mapWrap = $('#crMaps'), mapTitle = $('#crMapTitle');
    if (mdef.pickMap) {
      mapTitle.style.display = 'block'; mapWrap.style.display = 'grid';
      mapWrap.innerHTML = PVP_MAPS.map(mp => `<button class="eb-cr-map ${CR.map === mp.id ? 'on' : ''}" data-mp="${mp.id}"><img src="${EB.renderMapThumb(mp)}" alt="${mp.name}"><b>${mp.name}</b></button>`).join('');
      $$('#crMaps button').forEach(b => b.addEventListener('click', () => { sfx('click'); CR.map = b.dataset.mp; renderCreateRoom(); }));
    } else {
      mapTitle.style.display = 'none'; mapWrap.style.display = 'none';
    }

    let oh = `<div class="eb-opt-row"><span>電腦難度</span>` + segHTML('crdiff', [['easy', '易'], ['normal', '普通'], ['hard', '難']], CR.diff) + `</div>`;
    if (mdef.teamMode && CR.mode !== 'duel' && CR.mode !== 'soccer' && CR.mode !== 'hockey') {
      oh += `<div class="eb-opt-row"><span>人數規模</span>` + segHTML('crsize', [[3, '3 對 3'], [4, '4 對 4']], CR.size) + `</div>`;
    }
    if (CR.mode === 'surv' || CR.mode.startsWith('quest_')) {
      oh += `<div class="eb-opt-row"><span>隊友設定</span>` + segHTML('crall', [['1', '帶 2 個電腦隊友'], ['0', '自己一個']], CR.allies ? '1' : '0') + `</div>`;
    }
    if (CR.mode.startsWith('quest_')) {
      oh += `<div class="eb-opt-row"><span>任務難度</span>` + segHTML('crqlv', [[1, 'Lv1'], [2, 'Lv2'], [3, 'Lv3'], [4, 'Lv4'], [5, 'Lv5']], CR.questLv || 1) + `</div>`;
    }
    oh += `<div class="eb-opt-row"><span>場地道具</span>` + segHTML('crpick', [['1', '開啟'], ['0', '關閉']], CR.noPickups ? '0' : '1') + `</div>`;
    oh += `<div class="eb-opt-row"><span>異常狀態</span>` + segHTML('crdeb', [['1', '開啟'], ['0', '關閉']], CR.noDebuff ? '0' : '1') + `</div>`;
    $('#crOpts').innerHTML = oh;
    $$('#crOpts .seg button').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      const k = b.parentNode.dataset.seg, v = b.dataset.v;
      if (k === 'crdiff') CR.diff = v;
      if (k === 'crsize') CR.size = +v;
      if (k === 'crall') CR.allies = v === '1';
      if (k === 'crqlv') CR.questLv = +v;
      if (k === 'crpick') CR.noPickups = v === '0';
      if (k === 'crdeb') CR.noDebuff = v === '0';
      renderCreateRoom();
    }));
  }

  /* ---------- 電腦隊員與卷軸挑選彈窗 ---------- */
  function openBotPick(idx) {
    const R = EB.curRoom, b = R.bots[idx]; if (!b) return;
    let h = `<div class="eb-opt-row"><span>難度</span>` + segHTML('bdiff', [['easy', '易'], ['normal', '普通'], ['hard', '難']], b.diff || R.diff) + `</div>`;
    h += `<div class="eb-opt-row" style="margin-top:6px"><span>卡片強化</span>` + segHTML('blv', [[0, '無卡'], [1, 'Lv1'], [3, 'Lv3'], [5, 'Lv5'], [7, 'Lv7'], [9, 'Lv9']], b.lv || 0) + `</div>`;
    if (MODES[R.mode].teamMode) {
      h += `<div class="eb-opt-row" style="margin-top:6px"><span>隊伍</span>` + segHTML('bteam', [[0, '藍隊'], [1, '紅隊']], b.team || 0) + `</div>`;
    }
    h += `<div class="cgrid" style="margin-top:10px">` + CH.map(c => `<button class="cc ${b.ch === c.id ? 'sel' : ''}" data-bch="${c.id}"><span class="elb e-${c.el}">${EL[c.el].name}</span><div style="padding:14px 0 4px;font-weight:700">${escHTML(chName(c))}</div><small>${c.role}</small></button>`).join('') + `</div>`;
    h += `<div style="margin-top:12px;display:flex;gap:8px;justify-content:flex-end"><button class="btn b3 eb-btn-sm" id="bBotDel">移除電腦</button></div>`;
    $('#botPickBody').innerHTML = h;
    $$('#botPickBody .seg button').forEach(btn => btn.addEventListener('click', () => {
      sfx('click');
      const k = btn.parentNode.dataset.seg;
      if (k === 'bdiff') b.diff = btn.dataset.v;
      if (k === 'bteam') b.team = +btn.dataset.v;
      if (k === 'blv') b.lv = +btn.dataset.v;
      openBotPick(idx); renderRoom();
    }));
    $$('#botPickBody [data-bch]').forEach(btn => btn.addEventListener('click', () => {
      sfx('click'); b.ch = btn.dataset.bch; closeOl('#olBotPick'); renderRoom();
    }));
    $('#bBotDel').addEventListener('click', () => {
      sfx('click'); R.bots.splice(idx, 1); closeOl('#olBotPick'); renderRoom();
    });
    openOl('#olBotPick');
  }

  EB.openScrollPick = function openScrollPick(slotIdx) {
    const S = EB.S;
    $('#scrollPickBody').innerHTML = `<div class="shop">${SCROLLS.map(sc => {
      const cnt = S.scrolls[sc.id] || 0;
      return `<button data-picksc="${sc.id}"><i>${sc.icon}</i><b>${sc.name}（持有 ${cnt}）</b><small>${sc.desc}</small></button>`;
    }).join('')}</div>`;
    $$('#scrollPickBody [data-picksc]').forEach(b => b.addEventListener('click', () => {
      sfx('click'); S.scrollEquip[slotIdx] = b.dataset.picksc; EB.save();
      closeOl('#olScrollPick');
      if (activeScreen === 'scrRoom') renderRoom();
      if ($('#olCards').classList.contains('on')) renderCards();
    }));
    openOl('#olScrollPick');
  };

  /* ---------- 12 位角色圖鑑 ---------- */
  const CS = { sel: 'blaze', filt: 'all' };
  const renderChars = EB.renderChars = function renderChars() {
    const S = EB.S;
    $('#coinNChars').textContent = S.coins;
    $('#chFilter').innerHTML = [['all', '全部'], ['fire', '火'], ['water', '水'], ['wind', '風'], ['earth', '土']].map(([k, n]) => `<button data-f="${k}" class="${CS.filt === k ? 'on' : ''}">${n}</button>`).join('');
    $$('#chFilter button').forEach(b => b.addEventListener('click', () => { sfx('click'); CS.filt = b.dataset.f; renderChars(); }));

    const list = CH.filter(c => CS.filt === 'all' || c.el === CS.filt);
    $('#cGrid').innerHTML = list.map(c => `<div class="cc ${c.id === CS.sel ? 'sel' : ''} ${S.unlocked.includes(c.id) ? '' : 'lock'}" data-id="${c.id}"><span class="elb e-${c.el}">${EL[c.el].name}</span><canvas width="110" height="110"></canvas>${S.unlocked.includes(c.id) ? '' : '<div class="lk">🔒</div>'}<b>${escHTML(chName(c))}</b></div>`).join('');
    $$('#cGrid .cc').forEach(d => {
      const c = d.querySelector('canvas'), g = c.getContext('2d'), def = CHM[d.dataset.id];
      const f = EB.fakeFighter(def, S.palettes[def.id] || 0);
      f.face = Math.PI / 2 - 0.35; f.aim = f.face;
      g.setTransform(1.55, 0, 0, 1.55, 55, 96);
      g.globalCompositeOperation = 'lighter'; EB.glow(g, 0, -24, 70, EL[def.el].c, 0.35); g.globalCompositeOperation = 'source-over';
      EB.drawChar(g, f, 1);
      d.addEventListener('click', () => { sfx('click'); CS.sel = d.dataset.id; renderChars(); });
    });

    const c = CHM[CS.sel] || CH[0], own = S.unlocked.includes(c.id), palIdx = S.palettes[c.id] || 0;
    EB.drawPortrait($('#cvCharDet'), c, palIdx, EB.NOW);
    const st = (n, v) => `<div class="stat"><span>${n}</span><i><u style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></u></i></div>`;
    const m = melOf(c), fire = c.shot.dmg / c.shot.cd;
    const beat = BEATS[c.el], beatBy = Object.keys(BEATS).find(k => BEATS[k] === c.el);
    $('#cDet').innerHTML = `<div class="nm">${elBadge(c.el)}<b>${escHTML(chName(c))}</b><span class="role">${c.role}${c.hover ? '・浮空' : ''}</span></div>
      <div class="eb-grades">${gradesHTML(c)}</div>
      <div style="font-size:13px;color:var(--ink2)">${c.bio}</div>
      <div class="eb-pal-row">${(c.palettes || []).map((p, i) => `<button class="eb-pal-dot ${i === palIdx ? 'on' : ''}" data-cpal="${i}" style="background:linear-gradient(135deg,${p.hair},${p.body})" title="${p.name}"></button>`).join('')}</div>
      ${st('HP', c.hp / 160)}${st('速度', c.spd / 235)}${st('近戰', m.dmg / 20)}${st('火力', fire / 30)}${st('射程', shotRange(c) / 700)}
      <div class="sk"><b>必殺技：${c.sk.name}</b><br>${c.sk.desc}</div>
      <div class="sk">剋 ${elBadge(beat)}（+25%）；怕 ${elBadge(beatBy)}（+25%）</div>
      ${own ? (S.ch === c.id ? '<button class="btn" disabled>出戰中</button>' : '<button class="btn" id="bUse">設為主角色</button>')
        : `<button class="btn" id="bBuy" ${S.coins < c.price ? 'disabled' : ''}>解鎖角色 💰${c.price}</button>`}`;
    $$('#cDet [data-cpal]').forEach(b => b.addEventListener('click', () => {
      sfx('click'); S.palettes[c.id] = +b.dataset.cpal; EB.save(); renderChars();
    }));
    const u = $('#bUse'); if (u) u.addEventListener('click', () => { sfx('coin'); S.ch = c.id; EB.save(); renderChars(); if (activeScreen === 'scrRoom') renderRoom(); if (activeScreen === 'scrChannel') renderChannel(); renderLobby(); });
    const b = $('#bBuy'); if (b) b.addEventListener('click', () => {
      if (S.coins < c.price) return;
      S.coins -= c.price; S.unlocked.push(c.id); S.ch = c.id; EB.save(); sfx('win'); toast(`解鎖咗 ${chName(c)}！`); renderChars(); renderLobby();
    });
  };

  /* ---------- 我的卡片（4 卡槽、4 頁 84 格倉庫、合成工坊、卷軸配置） ---------- */
  const CV = EB.CV = { tab: 'eq', sel: null, filt: 'all', page: 0, busy: false, protect: false };
  function whiteChip(el, txt) { return `<span class="wc" style="--ec:${EL[el].c}"><i>${EL[el].name}</i>${txt}</span>`; }
  function cardHTML(c, extra = '') {
    const K = KIND[c.k], eq = EB.S.equip.includes(c.id);
    const sn = sk => sk ? (PASS[sk.id] ? PASS[sk.id][0] : FXD[sk.id][0]).replace(/ /g, '') : '';
    const sub = c.k === 'pet' ? '寵物' : sn(c.s1);
    return `<div class="bk ${c.gold ? 'gold' : ''} ${extra}" style="--ec:${EL[c.el].c}" data-cid="${c.id}">
      <div class="tp"><b>${EL[c.el].name}</b><b>${c.gold ? `金 ${c.gold}場` : CAT_N[K.cat]}</b></div>
      <div class="ic">${cardImgHTML(c)}</div><div class="nm">${escHTML(EB.cardName(c))} Lv${c.lv}</div>
      <div class="pips">${Array.from({ length: CARD_MAX }, (_, i) => `<i class="${i < c.lv ? 'f' : ''}"></i>`).join('')}</div>
      ${sub ? `<div class="sb">${sub}</div>` : ''}${c.s2 ? `<div class="sb">${sn(c.s2)}</div>` : ''}${eq ? '<span class="eqm">裝備</span>' : ''}</div>`;
  }
  function cardInfo(c) {
    const ch = CHM[EB.S.ch];
    const eq = EB.equipped();
    let extra = '';
    if (c.k !== 'pet') extra = `<br>技能1：${EB.skillText(c.s1, c)}<br>技能2：${EB.skillText(c.s2, c)}`;
    return `<b>${escHTML(EB.cardName(c))} Lv${c.lv}</b>${c.gold ? '　🌟 金卡' : ''}<br>${EB.cardStats(c).join('<br>')}${extra}<br>${escHTML(chName(ch))} 發動率：<b>${EB.actRate(c, ch, eq)}%</b>`;
  }

  const renderCards = EB.renderCards = function renderCards() {
    const S = EB.S, ch = CHM[S.ch];
    $('#coinN2').textContent = S.coins; $('#coinN3').textContent = S.coins;
    $$('#cTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === CV.tab));
    if (CV.sel != null && !S.cards.some(c => c.id === CV.sel)) CV.sel = null;
    const whites = `<div class="wrow">${EL_IDS.map(e => whiteChip(e, '白卡 ' + (S.white[e] || 0))).join('')}</div>`;
    let h = '';

    if (CV.tab === 'eq') {
      const eq = EB.equipped();
      h += `<div class="eqrow">${CATS.map((cat, i) => {
        const c = eq[i];
        return `<div class="eqs" data-slot="${i}"><span class="lb">${CAT_N[cat]}</span>${c ? cardHTML(c) : '<div class="slot">＋</div>'}<span class="rt">${c ? `發動 ${EB.actRate(c, ch, eq)}%` : '未裝'}</span></div>`;
      }).join('')}</div>`;
      h += `<div class="cbon">${elBadge(ch.el)} ${escHTML(chName(ch))}：武/防 70% · 魔 50% · 寵 85%（金卡 +10 · 同屬性 +10 · 齊 3 同屬 +10 · 全金 +10）</div>` + whites;

      const sel = S.cards.find(c => c.id === CV.sel);
      if (sel) {
        const on = S.equip.includes(sel.id), back = sel.lv;
        h += `<div class="cdet2">${cardHTML(sel)}<div class="tx">${cardInfo(sel)}<div class="bt">
          <button class="btn" data-act="eq">${on ? '卸下' : '裝備'}</button>
          <button class="btn b2" data-act="fuse">去合成</button>
          <button class="btn b3" data-act="break" ${on ? 'disabled' : ''}>分解（白卡 +${back}）</button></div></div></div>`;
      }

      h += `<div class="eb-pagebar"><div class="seg cfilter" style="margin:0">${[['all', '全部'], ['wpn', '武器'], ['arm', '防具'], ['mag', '魔法'], ['pet', '寵物']].map(([k, n]) => `<button data-f="${k}" class="${CV.filt === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      h += `<div class="seg" style="margin:0">${['基本', '擴充1', '擴充2', '擴充3'].map((nm, i) => `<button data-pg="${i}" class="${CV.page === i ? 'on' : ''}">${i < S.invPages ? nm : '🔒 ' + nm}</button>`).join('')}</div></div>`;

      if (CV.page >= S.invPages) {
        h += `<div class="cbon" style="padding:20px">呢頁倉庫仲未解鎖（現有容量 ${EB.invCapacity()} / 84 格）<br><button class="btn" id="bUnlockPage" style="margin-top:10px" ${S.coins < 250 ? 'disabled' : ''}>解鎖多 21 格 💰250</button></div>`;
      } else {
        const list = S.cards.filter(c => CV.filt === 'all' || KIND[c.k].cat === CV.filt)
          .sort((a, b) => (b.gold ? 1 : 0) - (a.gold ? 1 : 0) || b.lv - a.lv || KINDS.indexOf(a.k) - KINDS.indexOf(b.k));
        const pageSlice = list.slice(CV.page * 21, (CV.page + 1) * 21);
        h += `<div class="inv">${pageSlice.length ? pageSlice.map(c => cardHTML(c, c.id === CV.sel ? 'sel' : '')).join('') : '<div style="grid-column:1/-1;text-align:center;padding:18px;color:var(--ink2)">呢頁未有卡片（可喺卡片商店購買或打對戰獲取）</div>'}</div>`;
      }
    } else if (CV.tab === 'fuse') {
      h += whites;
      const sel = S.cards.find(c => c.id === CV.sel);
      if (!sel) {
        h += `<div class="cbon">揀一張卡進行升級、洗技能或者金卡充能</div><div class="inv">${S.cards.map(c => cardHTML(c)).join('')}</div>`;
      } else {
        const fc = EB.fuseCost(sel), w = S.white[sel.el] || 0, maxed = sel.lv >= CARD_MAX;
        const canL = !maxed && w >= fc.white && S.coins >= fc.coins;
        const canS = sel.k !== 'pet' && w >= SKILL_COST.white && S.coins >= SKILL_COST.coins;
        const prot = S.buffs.synthProtect || 0;
        h += `<div class="cdet2" id="fuseCard">${cardHTML(sel)}<div class="tx">${cardInfo(sel)}<div class="bt"><button class="btn b2" data-act="pick">換第張卡</button></div></div></div>
        <div class="fz">
          <div class="op"><div class="tx"><b>等級合成</b>　Lv${sel.lv} → Lv${sel.lv + 1}<br>${maxed ? '已經最高級' : `要 ${whiteChip(sel.el, '白卡 ×' + fc.white)} 💰${fc.coins} · 成功率 <b>${EB.fuseRate(sel)}%</b><br>${prot > 0 ? `<label style="color:#ffd34d"><button class="btn b2 eb-btn-xs" data-act="togprot">${CV.protect ? '✅ 已開保護符' : '⬜ 用合成保護符'}</button>（剩 ${prot}）</label>` : '失敗會隨機換走技能，材料唔退'}`}</div><button class="btn" data-act="lv" ${canL ? '' : 'disabled'}>升級</button></div>`;
        if (sel.k !== 'pet') {
          h += `<div class="op"><div class="tx"><b>技能合成</b>　更換指定技能格（100% 成功）<br>要 ${whiteChip(sel.el, '白卡 ×' + SKILL_COST.white)} 💰${SKILL_COST.coins}</div><div style="display:flex;flex-direction:column;gap:6px"><button class="btn" data-act="sk1" ${canS ? '' : 'disabled'}>技能1</button><button class="btn" data-act="sk2" ${canS && sel.s2 ? '' : 'disabled'}>技能2</button></div></div>`;
          h += `<div class="op"><div class="tx"><b>精密技能合成卡</b>（消耗持有卡免費重抽，商店可購）<div class="eb-synth-grid">${SYNTH_CARDS.map(sc => {
            const cnt = (S.synthCards && S.synthCards[sc.id]) || 0;
            const ok = cnt > 0 && (sc.id === 'free_all' || (['free_s1', 'reroll_s1_val'].includes(sc.id) && sel.s1) || (['free_s2', 'reroll_s2_val', 'reroll_s2_rate'].includes(sc.id) && sel.s2 && (sc.id !== 'reroll_s2_rate' || FXD[sel.s2.id])));
            return `<button class="eb-synth-btn" data-usesynth="${sc.id}" ${ok ? '' : 'disabled'}><i>${sc.icon}</i><div><b>${sc.name}（×${cnt}）</b><span>${sc.desc}</span></div></button>`;
          }).join('')}</div></div></div>`;
        }
        h += `<div class="op"><div class="tx"><b>黃金充能</b>　將卡片變成 15 場金卡（發動率+10%・合成率×2）<br>需要 💰380</div><button class="btn" data-act="gold" ${sel.gold >= GOLD_GAMES || S.coins < 380 ? 'disabled' : ''}>充能</button></div></div>`;
      }
    } else {
      h += `<div class="cbon">配置對戰中按 <b>Q / W / E</b> 使用嘅三格戰術卷軸（商店可補貨）</div>`;
      h += `<div class="shop">${S.scrollEquip.map((sid, i) => {
        const sc = SCROLLM[sid];
        return `<button data-setsc="${i}"><i>${sc ? sc.icon : '❓'}</i><b>快捷鍵 ${['Q', 'W', 'E'][i]}：${sc ? sc.name : '空'}</b><small>持有 ${S.scrolls[sid] || 0} 個 · 點更換</small></button>`;
      }).join('')}</div>`;
    }

    $('#cBody').innerHTML = h;
    $$('#cBody .inv .bk').forEach(d => d.addEventListener('click', () => { sfx('click'); CV.sel = +d.dataset.cid; renderCards(); }));
    $$('#cBody .eqs').forEach(d => d.addEventListener('click', () => { const c = EB.equipped()[+d.dataset.slot]; if (c) { sfx('click'); CV.sel = c.id; renderCards(); } }));
    $$('#cBody .cfilter button').forEach(b => b.addEventListener('click', () => { sfx('click'); CV.filt = b.dataset.f; CV.page = 0; renderCards(); }));
    $$('#cBody [data-pg]').forEach(b => b.addEventListener('click', () => { sfx('click'); CV.page = +b.dataset.pg; renderCards(); }));
    $$('#cBody [data-act]').forEach(b => b.addEventListener('click', () => cardAct(b.dataset.act)));
    $$('#cBody [data-usesynth]').forEach(b => b.addEventListener('click', () => useSynthCard(b.dataset.usesynth)));
    $$('#cBody [data-setsc]').forEach(b => b.addEventListener('click', () => { sfx('click'); EB.openScrollPick(+b.dataset.setsc); }));
    const upg = $('#bUnlockPage');
    if (upg) upg.addEventListener('click', () => {
      if (S.coins < 250 || S.invPages >= 4) return;
      S.coins -= 250; S.invPages++; EB.save(); sfx('coin'); toast('倉庫容量擴充 +21 格！'); renderCards(); renderLobby();
    });
  };

  function cardAct(a) {
    const S = EB.S, c = S.cards.find(x => x.id === CV.sel); if (!c || CV.busy) return;
    const i = CATS.indexOf(KIND[c.k].cat);
    if (a === 'eq') { sfx('click'); S.equip[i] = S.equip[i] === c.id ? null : c.id; EB.save(); renderCards(); return; }
    if (a === 'fuse') { sfx('click'); CV.tab = 'fuse'; renderCards(); return; }
    if (a === 'pick') { sfx('click'); CV.sel = null; renderCards(); return; }
    if (a === 'togprot') { sfx('click'); CV.protect = !CV.protect; renderCards(); return; }
    if (a === 'break') {
      if (S.equip.includes(c.id)) return;
      EB.addWhite(c.el, c.lv); S.cards = S.cards.filter(x => x !== c); CV.sel = null; EB.save(); sfx('coin');
      toast(`分解咗：${EL[c.el].name}白卡 +${c.lv}`); renderCards(); return;
    }
    if (a === 'gold') {
      if (S.coins < 380 || c.gold >= GOLD_GAMES) return;
      S.coins -= 380; c.gold = GOLD_GAMES; EB.save(); fuseShow(true, `${EB.cardName(c)} 已變成 15 場金卡！`); return;
    }
    if (a === 'lv') {
      const fc = EB.fuseCost(c);
      if (c.lv >= CARD_MAX || (S.white[c.el] || 0) < fc.white || S.coins < fc.coins) return;
      S.white[c.el] -= fc.white; S.coins -= fc.coins;
      const ok = Math.random() * 100 < EB.fuseRate(c);
      let msg;
      if (ok) {
        c.lv++;
        for (const sk of [c.s1, c.s2]) if (sk && sk.ch) sk.ch = Math.max(sk.ch, Math.floor(2 + Math.random() * Math.max(1, c.lv * 4 - 1)));
        msg = `合成成功！升至 Lv${c.lv}`;
      } else if (CV.protect && S.buffs.synthProtect > 0 && c.k !== 'pet') {
        S.buffs.synthProtect--;
        if (S.buffs.synthProtect <= 0) CV.protect = false;
        msg = '合成失敗，但保護符保住原有技能！';
      } else if (c.k !== 'pet') {
        const slot = c.s2 && Math.random() < 0.5 ? 2 : 1, key = 's' + slot;
        c[key] = EB.rollSkill(c, slot, c[key] && c[key].id);
        msg = `失敗…技能${slot}變咗「${EB.skillText(c[key], c)}」`;
      } else {
        msg = '寵物強化失敗，再接再厲！';
      }
      EB.save(); fuseShow(ok, msg);
    }
    if (a === 'sk1' || a === 'sk2') {
      const slot = a === 'sk1' ? 1 : 2, key = 's' + slot;
      if ((S.white[c.el] || 0) < SKILL_COST.white || S.coins < SKILL_COST.coins || (slot === 2 && !c.s2)) return;
      S.white[c.el] -= SKILL_COST.white; S.coins -= SKILL_COST.coins;
      c[key] = EB.rollSkill(c, slot, c[key] && c[key].id);
      EB.save(); fuseShow(true, `技能${slot}：${EB.skillText(c[key], c)}`);
    }
  }
  function useSynthCard(sid) {
    const S = EB.S, c = S.cards.find(x => x.id === CV.sel), sc = SYNTHM[sid];
    if (!c || !sc || c.k === 'pet' || CV.busy || !(S.synthCards && S.synthCards[sid] > 0)) return;
    let msg = '';
    if (sid === 'free_all') {
      c.s1 = EB.rollSkill(c, 1); c.s2 = EB.rollSkill(c, 2);
      msg = `雙技重置：${EB.skillText(c.s1, c)} / ${EB.skillText(c.s2, c)}`;
    } else if (sid === 'free_s1') {
      c.s1 = EB.rollSkill(c, 1, c.s1 && c.s1.id);
      msg = `技能1：${EB.skillText(c.s1, c)}`;
    } else if (sid === 'free_s2') {
      if (!c.s2) return;
      c.s2 = EB.rollSkill(c, 2, c.s2 && c.s2.id);
      msg = `技能2：${EB.skillText(c.s2, c)}`;
    } else if (sid === 'reroll_s1_val') {
      if (!EB.rerollSkillVal(c, 1)) return;
      msg = `技能1 強度重抽：${EB.skillText(c.s1, c)}`;
    } else if (sid === 'reroll_s2_val') {
      if (!EB.rerollSkillVal(c, 2)) return;
      msg = `技能2 強度重抽：${EB.skillText(c.s2, c)}`;
    } else if (sid === 'reroll_s2_rate') {
      if (!EB.rerollSkillRate(c, 2)) return;
      msg = `技能2 發動率：${EB.skillText(c.s2, c)}`;
    } else return;
    S.synthCards[sid]--;
    EB.save(); fuseShow(true, msg);
  }
  function fuseShow(ok, msg) {
    CV.busy = true;
    const el = $('#fuseCard .bk');
    if (el) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08) rotate(-3deg)' }, { transform: 'scale(1.08) rotate(3deg)' }, { transform: 'scale(1)', filter: 'brightness(2.2)' }], { duration: 680, easing: 'ease-in-out' });
    sfx('skill');
    setTimeout(() => { CV.busy = false; sfx(ok ? 'win' : 'lose'); toast(msg, 2200); renderCards(); const n = $('#fuseCard .bk'); if (n) n.classList.add('flip'); }, 700);
  }

  /* ---------- 卡片商店（黑卡／金卡／寵物／銀卡／卷軸／白卡／飾品／指南） ---------- */
  const SH = { tab: 'black', elFilt: 'all', cosSel: null };
  const SHOP_TABS = [['black', '黑卡'], ['gold', '金卡'], ['pet', '寵物卡'], ['silver', '銀卡/功能'], ['scroll', '戰術卷軸'], ['white', '元素白卡'], ['cosmetic', '形象飾品'], ['guide', '指南']];
  const COS_SLOT_N = { hat: '頭飾', cape: '披風', aura: '光環' };
  const renderShop = EB.renderShop = function renderShop() {
    const S = EB.S;
    if (!S.cosmetics) S.cosmetics = { owned: [], equip: { hat: null, cape: null, aura: null } };
    $('#coinN3').textContent = S.coins;
    $('#shTabs').innerHTML = SHOP_TABS.map(([k, n]) => `<button data-sh="${k}" class="${SH.tab === k ? 'on' : ''}">${n}</button>`).join('');
    $$('#shTabs button').forEach(b => b.addEventListener('click', () => { sfx('click'); SH.tab = b.dataset.sh; renderShop(); }));

    let h = SH.tab === 'guide' || SH.tab === 'cosmetic' ? '' : `<div class="wrow">${EL_IDS.map(e => whiteChip(e, '白卡 ' + (S.white[e] || 0))).join('')}</div>`;
    if (SH.tab === 'black' || SH.tab === 'gold') {
      const isG = SH.tab === 'gold', price = isG ? 600 : 150, prefix = isG ? '🌟 金' : '🃏 黑';
      h += `<div class="seg eb-seg-sm cfilter" id="shElFilt">${[['all', '全部元素'], ['fire', '火'], ['water', '水'], ['wind', '風'], ['earth', '土']].map(([k, n]) =>
        `<button data-shel="${k}" class="${SH.elFilt === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      h += `<div id="shDetail"><b>${isG ? '🌟 金卡（15 場期限＋雙被動）' : '🃏 黑卡（永久裝備＋單被動）'}</b>：武器＋近/遠傷（基礎發動 70%）、防具降傷（基礎 70%）、魔法彈幕/護盾/治療（基礎 50%）；${isG ? '金卡自帶雙被動且發動率額外 +10%！' : '可喺合成工坊升級至 Lv9。'}</div><div class="shop">`;
      if (SH.elFilt === 'all') {
        h += `<button data-buycard="${SH.tab}:any" ${S.coins < price ? 'disabled' : ''}><i>${isG ? '🌟' : '🃏'}</i><b>隨機${prefix}卡</b><small>全種類四屬性隨機 · Lv1 起</small><span>💰${price}</span></button>`;
      }
      for (const el of EL_IDS) {
        if (SH.elFilt !== 'all' && SH.elFilt !== el) continue;
        h += `<button data-buycard="${SH.tab}:${el}" ${S.coins < price + 30 ? 'disabled' : ''}><i>${EL[el].name}</i><b>${EL[el].name}屬性${prefix}卡</b><small>指定${EL[el].name}屬性（同屬出戰 +10% 發動）</small><span>💰${price + 30}</span></button>`;
      }
      h += `</div>`;
    } else if (SH.tab === 'pet') {
      h += `<div class="shop">`;
      for (const p of PETS) {
        h += `<button data-buypet="${p.id}" ${S.coins < p.price ? 'disabled' : ''}>${cardImgHTML({ k: 'pet', petId: p.id }, 'ic-img')}<b>${escHTML(petName(p))}（${EL[p.el].name}）</b><small>${p.desc}</small><span>💰${p.price}</span></button>`;
      }
      h += `</div>`;
    } else if (SH.tab === 'silver') {
      h += `<div class="shop">`;
      for (const sv of SILVER) {
        const maxed = sv.id === 'inv_expand' && S.invPages >= 4;
        h += `<button data-buysv="${sv.id}" ${S.coins < sv.price || maxed ? 'disabled' : ''}><i>${sv.icon}</i><b>${sv.name}</b><small>${maxed ? '倉庫已達 84 格上限' : sv.desc}</small><span>💰${sv.price}</span></button>`;
      }
      for (const sc of SYNTH_CARDS) {
        const held = (S.synthCards && S.synthCards[sc.id]) || 0;
        h += `<button data-buysynth="${sc.id}" ${S.coins < sc.price ? 'disabled' : ''}><i>${sc.icon}</i><b>${sc.name}（持有 ${held}）</b><small>${sc.desc}</small><span>💰${sc.price}</span></button>`;
      }
      h += `</div>`;
    } else if (SH.tab === 'scroll') {
      h += `<div class="shop">`;
      for (const sc of SCROLLS) {
        h += `<button data-buysc="${sc.id}" ${S.coins < sc.price ? 'disabled' : ''}><i>${sc.icon}</i><b>${sc.name}（持有 ${S.scrolls[sc.id] || 0}）</b><small>${sc.desc}</small><span>💰${sc.price}</span></button>`;
      }
      h += `</div>`;
    } else if (SH.tab === 'white') {
      h += `<div class="shop"><button data-buyw="any" ${S.coins < 80 ? 'disabled' : ''}><i>🤍</i><b>隨機白卡 ×3</b><small>每日登入亦會送 3 張</small><span>💰80</span></button>`;
      for (const el of EL_IDS) {
        h += `<button data-buyw="${el}" ${S.coins < 90 ? 'disabled' : ''}><i>${EL[el].name}</i><b>${EL[el].name}白卡 ×3</b><small>指定屬性合成素材</small><span>💰90</span></button>`;
      }
      h += `</div>`;
    } else if (SH.tab === 'cosmetic') {
      const selCos = SH.cosSel && COSM_M[SH.cosSel];
      const pvEquip = selCos ? Object.assign({}, S.cosmetics.equip, { [selCos.slot]: selCos.id }) : S.cosmetics.equip;
      h += `<div class="eb-cos-wrap"><div class="eb-cos-pv"><canvas id="cvCosPv" width="200" height="200"></canvas><b>${selCos ? `${selCos.ic} ${escHTML(selCos.name)}（預覽）` : '目前穿戴造型'}</b><small style="color:var(--ink2)">純外觀造型裝飾，所有部位可同時穿戴</small></div><div class="eb-cos-grid"><div class="shop">`;
      for (const c of COSMETICS) {
        const own = S.cosmetics.owned.includes(c.id);
        const eqd = S.cosmetics.equip[c.slot] === c.id;
        h += `<button data-cospv="${c.id}" style="${SH.cosSel === c.id ? 'border-color:var(--gold)' : ''}"><i>${c.ic}</i><b>${escHTML(c.name)}</b><small>${COS_SLOT_N[c.slot]} · ${escHTML(c.desc)}</small>
          ${own ? `<span class="btn ${eqd ? 'b2' : ''} eb-btn-xs" data-coseq="${c.id}">${eqd ? '已裝備（點卸下）' : '裝備外觀'}</span>`
            : `<span class="btn eb-btn-xs" data-cosbuy="${c.id}">購買 💰${c.price}</span>`}
        </button>`;
      }
      h += `</div></div></div>`;
      SH._pvEquip = pvEquip;
    } else {
      h += `<div class="eb-guide-grid">
        <div class="eb-guide-card"><b>🃏 黑卡 vs 🌟 金卡</b>黑卡永久可用並可升級至 Lv9；金卡有效 15 場對戰，內建雙被動技能及 +10% 發動率。到期後安全降級返黑卡，唔會消失。</div>
        <div class="eb-guide-card"><b>✨ 合成工坊與保護符</b>消耗對應屬性元素白卡可提升卡片等級（+3%/Lv），配合「合成保護符」保證失敗唔降級；「精密合成卡」可直接重抽或鎖定技能 1/2。</div>
        <div class="eb-guide-card"><b>🧚 場地精靈與白卡</b>對戰期間地圖會出現元素精靈，觸碰或派「吸晶／精靈寵」拾取可回復 MP/BP，完場額外送對應屬性白卡。</div>
        <div class="eb-guide-card"><b>👑 形象飾品（純外觀）</b>分為「頭飾」「披風」「光環」三個部位，金幣購買一次永久持有，所有主角色及立繪實時顯示。</div>
      </div>`;
    }
    $('#shBody').innerHTML = h;

    if (SH.tab === 'cosmetic' && $('#cvCosPv')) {
      const ch = CHM[S.ch] || CH[0];
      EB.drawPortrait($('#cvCosPv'), ch, S.palettes[ch.id] || 0, EB.NOW, SH._pvEquip);
    }
    $$('#shElFilt button').forEach(b => b.addEventListener('click', () => { sfx('click'); SH.elFilt = b.dataset.shel; renderShop(); }));
    $$('#shBody [data-cospv]').forEach(b => b.addEventListener('click', e => {
      if (e.target.closest('[data-cosbuy],[data-coseq]')) return;
      sfx('click'); SH.cosSel = b.dataset.cospv; renderShop();
    }));
    $$('#shBody [data-cosbuy]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation();
      const c = COSM_M[b.dataset.cosbuy]; if (!c) return;
      if (S.coins < c.price) { toast('金幣唔夠！'); return; }
      S.coins -= c.price;
      if (!S.cosmetics.owned.includes(c.id)) S.cosmetics.owned.push(c.id);
      S.cosmetics.equip[c.slot] = c.id;
      SH.cosSel = c.id;
      EB.save(); sfx('win'); toast(`購得並裝備 ${c.name}！`); renderShop(); renderLobby();
    }));
    $$('#shBody [data-coseq]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation();
      const c = COSM_M[b.dataset.coseq]; if (!c) return;
      S.cosmetics.equip[c.slot] = S.cosmetics.equip[c.slot] === c.id ? null : c.id;
      SH.cosSel = c.id;
      EB.save(); sfx('click'); renderShop(); renderLobby();
    }));

    $$('#shBody [data-buycard]').forEach(b => b.addEventListener('click', () => {
      const [tier, el] = b.dataset.buycard.split(':');
      const price = (tier === 'gold' ? 600 : 150) + (el === 'any' ? 0 : 30);
      if (S.coins < price) return;
      if (S.cards.length >= EB.invCapacity()) { toast(`倉庫已滿（${EB.invCapacity()} 格），請先分解或擴充！`); return; }
      S.coins -= price;
      const c = EB.newCard({ el: el === 'any' ? pick(EL_IDS) : el, gold: tier === 'gold' ? GOLD_GAMES : 0 });
      S.cards.push(c); CV.sel = c.id; EB.save(); sfx('cardflip'); toast(`獲得 ${EB.cardName(c)}！`); renderShop(); renderLobby();
    }));
    $$('#shBody [data-buypet]').forEach(b => b.addEventListener('click', () => {
      const p = PETM[b.dataset.buypet]; if (!p || S.coins < p.price) return;
      if (S.cards.length >= EB.invCapacity()) { toast('倉庫已滿！'); return; }
      S.coins -= p.price;
      const c = EB.newPetCard({ petId: p.id }); S.cards.push(c); CV.sel = c.id;
      if (S.equip[3] == null) S.equip[3] = c.id;
      EB.save(); sfx('pet'); toast(`領養咗 ${petName(p)}！`); renderShop(); renderLobby();
    }));
    $$('#shBody [data-buysv]').forEach(b => b.addEventListener('click', () => {
      const sv = SILVER.find(x => x.id === b.dataset.buysv); if (!sv || S.coins < sv.price) return;
      S.coins -= sv.price;
      if (sv.id === 'super_silver') {
        S.buffs.superSilver = (S.buffs.superSilver || 0) + 3; toast('超銀卡生效（3 場 3 倍獎勵＋精靈加成）！'); sfx('win');
      } else if (sv.id === 'master_card') {
        S.buffs.masterCard = (S.buffs.masterCard || 0) + 5; toast('房主大師卡生效（5 場 1.5 倍＋精靈加速出現）！'); sfx('coin');
      } else if (sv.id === 'char_ticket') {
        const locked = CH.filter(c => !S.unlocked.includes(c.id));
        if (locked.length) { const got = pick(locked); S.unlocked.push(got.id); toast(`解鎖新角色：${chName(got)}！`); sfx('win'); }
        else { S.coins += 180; toast('全部角色已解鎖，退回 💰180'); sfx('coin'); }
      } else if (sv.id === 'gold_charge') {
        const tg = S.cards.find(c => c.id === CV.sel) || S.cards.find(c => !c.gold);
        if (tg) { tg.gold = GOLD_GAMES; toast(`${EB.cardName(tg)} 已充能為 15 場金卡！`); sfx('win'); }
        else { S.coins += sv.price; toast('冇需要充能嘅卡'); }
      } else if (sv.id === 'inv_expand') {
        S.invPages = Math.min(4, (S.invPages || 1) + 1); toast(`倉庫擴充至 ${EB.invCapacity()} 格！`); sfx('coin');
      } else if (sv.id === 'double_reward') {
        S.buffs.doubleMatch = (S.buffs.doubleMatch || 0) + 5; toast('雙倍收益券生效（5 場）！'); sfx('coin');
      } else if (sv.id === 'synth_protect') {
        S.buffs.synthProtect = (S.buffs.synthProtect || 0) + 1; toast('獲得 合成保護符 ×1'); sfx('coin');
      }
      EB.save(); renderShop(); renderLobby();
    }));
    $$('#shBody [data-buysynth]').forEach(b => b.addEventListener('click', () => {
      const sc = SYNTHM[b.dataset.buysynth]; if (!sc || S.coins < sc.price) return;
      S.coins -= sc.price; S.synthCards[sc.id] = (S.synthCards[sc.id] || 0) + 1;
      EB.save(); sfx('coin'); toast(`購買 ${sc.name} ×1`); renderShop(); renderLobby();
    }));
    $$('#shBody [data-buysc]').forEach(b => b.addEventListener('click', () => {
      const sc = SCROLLM[b.dataset.buysc]; if (!sc || S.coins < sc.price) return;
      S.coins -= sc.price; S.scrolls[sc.id] = (S.scrolls[sc.id] || 0) + 1;
      EB.save(); sfx('coin'); toast(`購買 ${sc.name} ×1`); renderShop(); renderLobby();
    }));
    $$('#shBody [data-buyw]').forEach(b => b.addEventListener('click', () => {
      const el = b.dataset.buyw, price = el === 'any' ? 80 : 90;
      if (S.coins < price) return;
      S.coins -= price;
      const got = el === 'any' ? [pick(EL_IDS), pick(EL_IDS), pick(EL_IDS)] : [el, el, el];
      got.forEach(e => EB.addWhite(e, 1));
      EB.save(); sfx('coin'); toast('獲得白卡：' + got.map(e => EL[e].name).join('、')); renderShop(); renderLobby();
    }));
  };

  /* ---------- 重播清單與播放器（支援 JSON 匯出與匯入） ---------- */
  const renderReplays = EB.renderReplays = async function renderReplays() {
    $('#repList').innerHTML = '<div style="text-align:center;padding:18px;color:var(--ink2)">載入中…</div>';
    const list = await EB.REPLAY_DB.list();
    const tb = `<div class="eb-rep-toolbar"><span style="font-size:13px;color:var(--ink2)">最多自動保存最近 10 場 · 支援 JSON 分享備份</span><button class="btn b2 eb-btn-xs" id="bRepImp">📥 匯入 JSON</button></div>`;
    if (!list.length) {
      $('#repList').innerHTML = tb + '<div style="text-align:center;padding:24px;color:var(--ink2)">暫未有對戰重播。打完任何對戰後會自動保存喺本機。</div>';
    } else {
      $('#repList').innerHTML = tb + list.map(r => {
        const dt = new Date(r.at);
        const tstr = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        return `<div class="eb-reprow">
          <div class="eb-rep-meta"><b>${escHTML(r.title)} ${r.win ? '🏆' : ''}</b><small>${tstr} · 時長 ${r.dur} 秒</small></div>
          <button class="btn eb-btn-xs" data-watch="${r.id}">▶ 觀看</button>
          <button class="btn b2 eb-btn-xs" data-rex="${r.id}">📤 匯出</button>
          <button class="btn b3 eb-btn-xs" data-rdel="${r.id}">刪</button>
        </div>`;
      }).join('');
      $$('#repList [data-watch]').forEach(b => b.addEventListener('click', () => watchReplay(+b.dataset.watch)));
      $$('#repList [data-rex]').forEach(b => b.addEventListener('click', async () => {
        const id = +b.dataset.rex, txt = await EB.REPLAY_DB.exportJSON(id);
        if (!txt) { toast('匯出失敗'); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
        a.download = `eb-replay-${id}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        toast('已匯出重播 JSON！');
      }));
      $$('#repList [data-rdel]').forEach(b => b.addEventListener('click', async () => { await EB.REPLAY_DB.remove(+b.dataset.rdel); renderReplays(); }));
    }
    if ($('#bRepImp')) $('#bRepImp').addEventListener('click', () => { sfx('click'); $('#repImpFile').value = ''; $('#repImpFile').click(); });
  };

  const watchReplay = EB.watchReplay = async function watchReplay(id) {
    const rec = await EB.REPLAY_DB.get(id);
    if (!rec) { toast('搵唔到重播資料'); return; }
    $$('.ol.on').forEach(o => o.classList.remove('on'));
    if (!EB.PLAY.start(rec)) return;
    EB.inMatch = true;
    showScreen('hud');
    $('#ctrl').classList.remove('on');
    HUD.setup();
    EB.camUpdate(0, true);
    EB.BGM.play('battle');
  };

  /* ---------- 設定（雙操控切換、獨立音量滑桿、自動連打、FPS、鍵位自訂） ---------- */
  let listeningKey = null;
  const renderSet = EB.renderSet = function renderSet() {
    const st = EB.S.set, sv = st.sfxVol ?? 80, bv = st.bgmVol ?? 70;
    const kb = EB.keyBindings ? EB.keyBindings() : st.customKeys;
    $('#setBody').innerHTML = `
      <div class="row"><span>🔊 音效</span><button class="tg ${st.sfx ? 'on' : ''}" data-set="sfx"></button></div>
      <div class="eb-vol-row"><span>🔉 音效音量</span><input type="range" id="slSfxVol" min="0" max="100" value="${sv}"><b id="vSfxVol">${sv}%</b></div>
      <div class="row"><span>🎵 背景音樂</span><button class="tg ${st.bgm ? 'on' : ''}" data-set="bgm"></button></div>
      <div class="eb-vol-row"><span>🎶 音樂音量</span><input type="range" id="slBgmVol" min="0" max="100" value="${bv}"><b id="vBgmVol">${bv}%</b></div>
      <div class="row"><span>🎯 瞄準輔助</span><button class="tg ${st.assist ? 'on' : ''}" data-set="assist"></button></div>
      <div class="row"><span>🔁 按住攻擊連續出招</span><button class="tg ${st.autoAtk ? 'on' : ''}" data-set="autoAtk"></button></div>
      <div class="row"><span>📊 顯示對戰 FPS</span><button class="tg ${st.showFps ? 'on' : ''}" data-set="showFps"></button></div>
      <div class="row"><span>⚡ 流暢模式（舊機用）</span><button class="tg ${st.lite ? 'on' : ''}" data-set="lite"></button></div>
      <div style="margin:10px 0 4px;font-size:14px;color:#ffd77a;font-weight:700">操控方式</div>
      ${segHTML('ctrlMode', [['type2', '型別 2：經典轉身前進'], ['type1', '型別 1：八方向直接移動']], st.ctrlMode || 'type2')}
      <div style="margin:10px 0 4px;font-size:14px;color:#ffd77a;font-weight:700">鍵盤按鍵配置</div>
      ${segHTML('keyPreset', [['classic', '經典鍵位'], ['wasd', 'WASD'], ['custom', '自訂']], st.keyPreset || 'classic')}
      <div class="eb-keygrid">${Object.entries(KEY_NAMES).map(([act, lbl]) => `
        <button class="eb-keybtn ${listeningKey === act ? 'wait' : ''}" data-rebind="${act}">
          <span>${lbl}</span><kbd>${listeningKey === act ? '請按鍵…' : formatKey(kb[act])}</kbd>
        </button>`).join('')}</div>
      <div style="display:flex;gap:10px;margin-top:14px;justify-content:space-between;align-items:center">
        <button class="btn b3 eb-btn-sm" id="bReset">重設存檔</button>
        <span style="font-size:12px;color:var(--ink2)">由 Bill Chiu 開發 · v${EB.VER}</span>
      </div>`;

    $('#slSfxVol').addEventListener('input', e => { st.sfxVol = +e.target.value; $('#vSfxVol').textContent = st.sfxVol + '%'; EB.AU.apply(); });
    $('#slSfxVol').addEventListener('change', EB.save);
    $('#slBgmVol').addEventListener('input', e => {
      st.bgmVol = +e.target.value; $('#vBgmVol').textContent = st.bgmVol + '%'; EB.AU.apply();
      if (st.bgm && st.bgmVol > 0) { EB.AU.ensure(); EB.BGM.resync(); }
    });
    $('#slBgmVol').addEventListener('change', EB.save);

    $$('#setBody .tg').forEach(t => t.addEventListener('click', () => {
      const k = t.dataset.set; st[k] = !st[k]; EB.save(); renderSet(); EB.AU.apply();
      if (k === 'lite') { document.documentElement.classList.toggle('lite', st.lite); if (EB.resize) EB.resize(); }
      if (k === 'showFps' && $('#hFps')) $('#hFps').classList.toggle('on', !!st.showFps);
      if (k === 'bgm' && st.bgm) { EB.AU.ensure(); EB.BGM.resync(); }
      sfx('click');
    }));
    $$('#setBody .seg button').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      const k = b.parentNode.dataset.seg; st[k] = b.dataset.v;
      if (k === 'keyPreset' && KEY_PRESETS[st.keyPreset]) st.customKeys = Object.assign({}, KEY_PRESETS[st.keyPreset]);
      EB.save(); renderSet();
    }));
    $$('#setBody [data-rebind]').forEach(b => b.addEventListener('click', () => {
      sfx('click'); listeningKey = b.dataset.rebind; renderSet();
      const onK = ev => {
        ev.preventDefault(); ev.stopPropagation();
        window.removeEventListener('keydown', onK, true);
        st.keyPreset = 'custom';
        st.customKeys[listeningKey] = ev.key.toLowerCase();
        listeningKey = null; EB.save(); renderSet();
      };
      window.addEventListener('keydown', onK, true);
    }));
    $('#bReset').addEventListener('click', () => {
      const btn = $('#bReset');
      if (!btn.dataset.sure) { btn.dataset.sure = '1'; btn.textContent = '再撳一次清空進度'; setTimeout(() => { delete btn.dataset.sure; btn.textContent = '重設存檔'; }, 3000); return; }
      localStorage.removeItem(EB.SAVE_KEY);
      EB.loadSave(); EB.S.daily = todayKey(); EB.save();
      listeningKey = null; renderSet(); renderLobby(); toast('存檔已經重設');
    });
  };

  /* ---------- 33 階級與經驗一覽表 ---------- */
  EB.renderRanks = function renderRanks() {
    const S = EB.S, cur = rankOf(S.rp), nxt = nextRankOf(S.rp);
    const strip = `<div class="eb-rank-strip">${RANKS.map(r => `<button class="eb-rank-pick ${r.idx === cur.idx ? 'cur' : ''}" data-rjump="${r.idx}" title="${escHTML(rankName(r))}"><img src="${EB.renderRankIcon(r.idx)}" alt=""><span>${escHTML(rankName(r))}</span></button>`).join('')}</div>`;
    const gapTxt = nxt ? `距離 <b>${escHTML(rankName(nxt))}</b> 還差 <b>${Math.max(0, nxt.minRp - (S.rp || 0))} RP</b>` : '👑 已達最高階級！';
    const head = `<div class="eb-rank-head"><img class="eb-rk-img" style="width:36px;height:36px" src="${EB.renderRankIcon(cur.idx)}" alt=""><div><div style="font-size:17px;font-weight:700;color:#ffd34d">${escHTML(rankName(cur))}　<span style="color:#fff">${S.rp || 0} RP</span></div><div style="font-size:13px;color:var(--ink2)">${gapTxt}</div></div></div>`;
    const rows = RANKS.map(r => `<tr class="${r.idx === cur.idx ? 'cur' : ''}" data-rrow="${r.idx}">
      <td>${r.idx}</td>
      <td><img class="eb-rk-img" src="${EB.renderRankIcon(r.idx)}" alt=""> ${escHTML(rankName(r))}${r.king ? ' 👑' : ''}</td>
      <td>${r.minRp.toLocaleString()} RP</td>
      <td style="color:var(--ink2)">${r.refExp.toLocaleString()}</td>
    </tr>`).join('');
    $('#ranksBody').innerHTML = `${head}${strip}<table class="eb-rank-tbl"><thead><tr><th>#</th><th>階級名稱</th><th>本機段位需求</th><th>參考累積經驗</th></tr></thead><tbody>${rows}</tbody></table>`;
    $$('#ranksBody [data-rjump]').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      const tr = $(`#ranksBody [data-rrow="${b.dataset.rjump}"]`);
      if (tr) tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }));
  };

  /* ---------- 玩法指南 ---------- */
  EB.renderHelp = function renderHelp() {
    $('#helpBody').innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.55">
        <div style="text-align:center">${EB.elemCycleSVG ? EB.elemCycleSVG(190) : ''}<div>水剋火 → 火剋風 → 風剋土 → 土剋水（剋制 +25% · 被剋 -20%）</div></div>
        <div class="sk"><b>基礎操作（可喺設定隨時切換）</b><br>
        • <b>型別 2（預設）</b>：←→ 轉向、↑ 前進、↓ 緩退；A 奔跑、S 近攻、D 遠攻、空白鍵 防禦、R 魔法、F 必殺技<br>
        • <b>防禦後撤</b>：按住「防禦」同時按「後退」，或者連按兩下防禦鍵，即可向後閃避！<br>
        • <b>卷軸熱鍵</b>：對戰中按 <b>Q / W / E</b>（或直接撳下方卷軸按鈕）即時補血、補魔、上盾、瞬移或震爆</div>
        <div class="sk"><b>四卡槽、精密合成與場地精靈</b><br>
        • <b>發動率</b>：武器/防具 70% · 魔法 50% · 寵物 85%（金卡/同屬性/三同屬/三全金各 +10%，魔法企鵝令魔法卡 +10%）<br>
        • <b>場地精靈</b>：對戰期間場上會出現元素精靈，親自踩或帶識執精靈嘅寵物自動撿取，補 MP/BP 並於完場送對應白卡！<br>
        • <b>精密合成卡＆33 階級</b>：商店可買 6 款指定技能／數值／機率合成卡；點頂欄階級徽章可睇全部 33 階進度，按「🎨」可在本機更換圖片、音效與名稱！</div>
      </div>`;
  };

  /* ---------- 自訂資源包畫面（圖片/美術包 · 音效/BGM · 名稱） ---------- */
  const RES = { tab: 'art', filt: 'char' };
  let artTarget = null, artImgTarget = null, audioTarget = null;
  const renderArt = EB.renderArt = function renderArt() {
    $$('#artTabs button').forEach(b => b.classList.toggle('on', b.dataset.at === RES.tab));
    const S = EB.S;
    if (RES.tab === 'art') {
      const filtSeg = `<div class="seg eb-seg-sm" id="artFilt" style="flex:1;min-width:220px">${[
        ['char', '角色(12)'], ['pet', '寵物(16)'], ['card', '卡片(36)'], ['rank', '階級(33)'], ['mon', '怪物(12)'], ['fx', '特效'],
      ].map(([k, n]) => `<button data-af="${k}" class="${RES.filt === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      const toolbar = `<div class="eb-res-toolbar">${filtSeg}<button class="btn eb-btn-sm" id="bArtBulk">📂 批量匯入多張圖</button><button class="btn b3 eb-btn-sm" id="bArtResetAll">還原全部</button></div>`;
      const help = `<div class="arthelp">全部只儲存於你本機瀏覽器（IndexedDB）。可逐格「單圖匯入」，或者用「批量匯入多張圖」照檔名自動配對（例：<code>blaze.png</code>、<code>fire_sword.png</code>、<code>pet_fox.png</code>、<code>rank_12.png</code>、<code>slime.png</code>）。</div>`;

      let rows = '';
      if (RES.filt === 'char' || RES.filt === 'mon' || RES.filt === 'fx') {
        const list = EB.ART_SLOTS().filter(sl => sl.kind === RES.filt);
        rows = list.map(sl => {
          const pk = sl.id === 'fx' ? EB.ART.fx : EB.ART.packs[sl.id];
          const ik = sl.kind === 'char' ? 'char:' + sl.id : sl.kind === 'mon' ? 'mon:' + sl.id : '';
          const sImg = ik ? EB.ART.imgUrls[ik] : '';
          const st = pk ? (pk.src === 'local' ? '<span class="st local">本機 Sheet</span>' : '<span class="st repo">GitHub</span>') : sImg ? '<span class="st local">本機單圖</span>' : '<span class="st">內置</span>';
          const th = sImg ? `<img class="eb-slot-thumb" src="${sImg}" alt="">` : '';
          return `<div class="artrow"><span class="nm">${th}${escHTML(sl.name)} <small style="color:var(--ink2)">(${sl.id})</small></span>${st}
            <button class="btn b2" data-ex="${sl.id}">匯出範本</button>
            <button class="btn b2" data-im="${sl.id}">Sheet匯入</button>
            ${ik ? `<button class="btn" data-img="${ik}">單圖匯入</button>` : ''}
            ${(pk && pk.src === 'local') || sImg ? `<button class="btn b3" data-rmpack="${sl.id}" data-rmimg="${ik}">還原</button>` : ''}</div>`;
        }).join('');
      } else if (RES.filt === 'pet') {
        rows = PETS.map(p => {
          const ik = 'pet:' + p.id, sImg = EB.ART.imgUrls[ik];
          return `<div class="artrow"><span class="nm"><img class="eb-slot-thumb" src="${EB.renderCardArt({ k: 'pet', petId: p.id })}" alt="">${escHTML(petName(p))} <small style="color:var(--ink2)">(${p.id})</small></span>
            ${sImg ? '<span class="st local">自訂單圖</span>' : '<span class="st">內置</span>'}
            <button class="btn" data-img="${ik}">單圖匯入</button>${sImg ? `<button class="btn b3" data-rmimg="${ik}">還原</button>` : ''}</div>`;
        }).join('');
      } else if (RES.filt === 'card') {
        rows = EL_IDS.flatMap(el => KINDS.map(k => {
          const ik = `card:${el}:${k}`, sImg = EB.ART.imgUrls[ik], nm = `${EL[el].name} ${KIND[k].name}`;
          return `<div class="artrow"><span class="nm"><img class="eb-slot-thumb" src="${EB.renderCardArt({ el, k })}" alt="">${nm} <small style="color:var(--ink2)">(${el}_${k})</small></span>
            ${sImg ? '<span class="st local">自訂單圖</span>' : '<span class="st">內置</span>'}
            <button class="btn" data-img="${ik}">單圖匯入</button>${sImg ? `<button class="btn b3" data-rmimg="${ik}">還原</button>` : ''}</div>`;
        })).join('');
      } else {
        rows = RANKS.map(r => {
          const ik = 'rank:' + r.idx, sImg = EB.ART.imgUrls[ik];
          return `<div class="artrow"><span class="nm"><img class="eb-slot-thumb" src="${EB.renderRankIcon(r.idx)}" alt="">#${r.idx} ${escHTML(rankName(r))} <small style="color:var(--ink2)">(rank_${r.idx})</small></span>
            ${sImg ? '<span class="st local">自訂徽章</span>' : '<span class="st">內置</span>'}
            <button class="btn" data-img="${ik}">單圖匯入</button>${sImg ? `<button class="btn b3" data-rmimg="${ik}">還原</button>` : ''}</div>`;
        }).join('');
      }
      $('#artB').innerHTML = `${help}${toolbar}${rows}`;
      $$('#artFilt button').forEach(b => b.addEventListener('click', () => { sfx('click'); RES.filt = b.dataset.af; renderArt(); }));
      $('#bArtBulk').addEventListener('click', () => { sfx('click'); $('#artBulkFile').value = ''; $('#artBulkFile').click(); });
      $('#bArtResetAll').addEventListener('click', async e => {
        const b = e.currentTarget;
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '再撳確認全部還原'; setTimeout(() => { delete b.dataset.sure; b.textContent = '還原全部'; }, 3000); return; }
        await EB.artClearAll(); renderArt(); toast('已還原全部原創美術');
      });
      $$('#artB [data-ex]').forEach(b => b.addEventListener('click', () => artExport(b.dataset.ex)));
      $$('#artB [data-im]').forEach(b => b.addEventListener('click', () => { artTarget = b.dataset.im; $('#artFile').value = ''; $('#artFile').click(); }));
      $$('#artB [data-img]').forEach(b => b.addEventListener('click', () => { artImgTarget = b.dataset.img; $('#artImgFile').value = ''; $('#artImgFile').click(); }));
      $$('#artB [data-rmpack], #artB [data-rmimg]').forEach(b => b.addEventListener('click', async () => {
        if (b.dataset.rmpack) await EB.artLocalDel(b.dataset.rmpack).catch(() => {});
        if (b.dataset.rmimg) await EB.artImageDel(b.dataset.rmimg).catch(() => {});
        await EB.loadArt(); renderArt(); toast('已還原為內置美術');
      }));
    } else if (RES.tab === 'audio') {
      const toolbar = `<div class="eb-res-toolbar"><span class="arthelp" style="margin:0;flex:1">支援 MP3 / WAV / OGG / M4A 等瀏覽器音訊檔，匯入後會取代對應合成音效／BGM。</span><button class="btn b3 eb-btn-sm" id="bAudioResetAll">還原全部音效</button></div>`;
      const rows = EB.AUDIO_SLOTS.map(sl => {
        const customNm = EB.AUDIO_PACK.names[sl.id];
        const tag = sl.cat === 'bgm' ? '🎵 BGM' : '🔔 SFX';
        return `<div class="artrow"><span class="nm"><b>${tag}</b> ${sl.name} <small style="color:var(--ink2)">(${sl.id})</small></span>
          ${customNm ? `<span class="st local">自訂：${escHTML(customNm)}</span>` : '<span class="st">內置合成</span>'}
          <button class="btn b2" data-atest="${sl.id}">▶ 試聽</button>
          <button class="btn" data-aim="${sl.id}">匯入音檔</button>
          ${customNm ? `<button class="btn b3" data-arm="${sl.id}">還原</button>` : ''}</div>`;
      }).join('');
      $('#artB').innerHTML = `${toolbar}${rows}`;
      $('#bAudioResetAll').addEventListener('click', async e => {
        const b = e.currentTarget;
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '再撳確認還原'; setTimeout(() => { delete b.dataset.sure; b.textContent = '還原全部音效'; }, 3000); return; }
        await EB.audioLocalClear(); renderArt(); toast('已還原全部合成音效與音樂');
      });
      $$('#artB [data-atest]').forEach(b => b.addEventListener('click', () => EB.testAudioSlot(b.dataset.atest)));
      $$('#artB [data-aim]').forEach(b => b.addEventListener('click', () => { audioTarget = b.dataset.aim; $('#audioFile').value = ''; $('#audioFile').click(); }));
      $$('#artB [data-arm]').forEach(b => b.addEventListener('click', async () => { await EB.audioLocalDel(b.dataset.arm); renderArt(); toast('已還原音效'); }));
    } else {
      const cn = S.customNames || { ch: {}, pet: {}, rank: {} };
      const toolbar = `<div class="eb-res-toolbar">
        <button class="btn b2 eb-btn-sm" id="bNameExp">📤 匯出名稱 JSON</button>
        <button class="btn eb-btn-sm" id="bNameImp">📥 匯入名稱 JSON</button>
        <button class="btn b3 eb-btn-sm" id="bNameResetAll">還原原創名稱</button>
      </div>`;
      const mkGrid = (title, items, kind) => `<div class="eb-sec-hdr" style="margin:8px 0 6px">${title}</div><div class="eb-name-grid">${items.map(([id, defNm]) => {
        const val = (cn[kind] && cn[kind][id]) || '';
        return `<label class="eb-name-item"><span>${escHTML(defNm)}</span><input type="text" maxlength="20" placeholder="${escHTML(defNm)}" value="${escHTML(val)}" data-nmtype="${kind}" data-nmid="${id}"></label>`;
      }).join('')}</div>`;
      const h = `<div class="arthelp">留空即使用原創名稱；輸入後即實時儲存於本機瀏覽器。</div>${toolbar}`
        + mkGrid('12 位角色名稱', CH.map(c => [c.id, c.name]), 'ch')
        + mkGrid('16 款寵物名稱', PETS.map(p => [p.id, p.name]), 'pet')
        + mkGrid('33 個階級名稱', RANKS.map(r => [String(r.idx), r.name]), 'rank');
      $('#artB').innerHTML = h;
      $$('#artB [data-nmtype]').forEach(inp => inp.addEventListener('input', () => {
        const tp = inp.dataset.nmtype, id = inp.dataset.nmid, v = inp.value.trim();
        S.customNames = S.customNames || { ch: {}, pet: {}, rank: {} };
        S.customNames[tp] = S.customNames[tp] || {};
        if (v) S.customNames[tp][id] = v; else delete S.customNames[tp][id];
        EB.save();
        if (activeScreen === 'scrLobby') renderLobby();
        if (activeScreen === 'scrRoom') renderRoom();
        if (activeScreen === 'scrChannel') renderChannel();
      }));
      $('#bNameExp').addEventListener('click', () => {
        sfx('click');
        const blob = new Blob([JSON.stringify(S.customNames || { ch: {}, pet: {}, rank: {} }, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'element-brawl-names.json';
        document.body.appendChild(a); a.click(); a.remove();
      });
      $('#bNameImp').addEventListener('click', () => { sfx('click'); $('#nameJsonFile').value = ''; $('#nameJsonFile').click(); });
      $('#bNameResetAll').addEventListener('click', e => {
        const b = e.currentTarget;
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '再撳確認還原'; setTimeout(() => { delete b.dataset.sure; b.textContent = '還原原創名稱'; }, 3000); return; }
        S.customNames = { ch: {}, pet: {}, rank: {} }; EB.save(); renderArt(); toast('已還原全部原創名稱');
      });
    }
  };
  async function artExport(id) {
    sfx('click');
    const { canvas, atlas } = EB.artTemplate(id);
    const png = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
    const json = new Blob([JSON.stringify(atlas, null, 1)], { type: 'application/json' });
    const files = [new File([png], `${id}-sheet.png`, { type: 'image/png' }), new File([json], `${id}-atlas.json`, { type: 'application/json' })];
    try { if (navigator.canShare && navigator.canShare({ files })) { await navigator.share({ files }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); await new Promise(r => setTimeout(r, 400)); }
  }
  $('#artFile').addEventListener('change', async e => {
    const fs = Array.from(e.target.files || []), id = artTarget;
    const pngF = fs.find(f => /png$/i.test(f.type) || /\.png$/i.test(f.name)), jsonF = fs.find(f => /json/i.test(f.type) || /\.json$/i.test(f.name));
    if (!pngF || !jsonF) { toast('要同時揀 PNG 同 atlas.json 兩個檔'); return; }
    let atlas; try { atlas = JSON.parse(await jsonF.text()); } catch (er) { toast('atlas.json 格式錯誤'); return; }
    const bad = EB.validAtlas(atlas); if (bad) { toast(bad, 3000); return; }
    try { await EB.artLocalPut({ id, atlas, blob: pngF }); } catch (er) { toast('瀏覽器唔俾存 IndexedDB'); return; }
    await EB.loadArt(); renderArt(); sfx('win'); toast('換咗新美術 Sheet！');
  });
  $('#artImgFile').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; if (!f || !artImgTarget) return;
    try { await EB.artImagePut(artImgTarget, f, f.name); renderArt(); sfx('win'); toast('圖片已在本機替換！'); }
    catch (er) { toast('匯入圖片失敗'); }
  });
  $('#artBulkFile').addEventListener('change', async e => {
    const fs = Array.from(e.target.files || []); if (!fs.length) return;
    let ok = 0, skip = 0;
    for (const f of fs) {
      const key = EB.matchArtFilename(f.name);
      if (key) { try { await EB.artImagePut(key, f, f.name); ok++; } catch (er) { skip++; } }
      else skip++;
    }
    renderArt(); sfx(ok ? 'win' : 'lose');
    toast(`批量匯入完成：成功 ${ok} 張` + (skip ? `（未配對 ${skip} 張）` : ''));
  });
  $('#audioFile').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; if (!f || !audioTarget) return;
    try { await EB.audioLocalPut(audioTarget, f, f.name); renderArt(); sfx('win'); toast('已替換音效/音樂（本機）！'); }
    catch (er) { toast('匯入音檔失敗'); }
  });
  $('#nameJsonFile').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      EB.S.customNames = { ch: Object.assign({}, d.ch || {}), pet: Object.assign({}, d.pet || {}), rank: Object.assign({}, d.rank || {}) };
      EB.save(); renderArt(); sfx('win'); toast('已匯入自訂名稱！');
    } catch (er) { toast('名稱 JSON 格式錯誤'); }
  });

  /* ---------- 骷髏生存升級三選一 ---------- */
  EB.openSkelUp = function openSkelUp() {
    const opts = EB.shuffle(SKEL_BUFFS).slice(0, 3);
    $('#skelOpts').innerHTML = opts.map(b => `<button class="eb-skel-card" data-sb="${b.id}"><i>${b.icon}</i><b>${b.name}</b><span>${b.desc}</span></button>`).join('');
    $$('#skelOpts [data-sb]').forEach(b => b.addEventListener('click', () => {
      sfx('coin'); closeOl('#olSkelUp'); EB.applySkelBuff(b.dataset.sb);
    }));
    openOl('#olSkelUp');
  };

  /* ---------- HUD 與重播控制 ---------- */
  function renderTabBoard() {
    const G = EB.G, tb = $('#tabBoard'); if (!G || !tb) return;
    const list = G.fighters.filter(f => !f.def.mon).slice().sort((a, b) => (b.kills - a.kills) || (b.dmgDone - a.dmgDone));
    tb.innerHTML = `<div style="font-weight:700;color:#ffd77a;margin-bottom:6px;display:flex;justify-content:space-between"><span>即時戰況（${MODES[G.mode] ? MODES[G.mode].name : G.mode}）</span><small style="color:var(--ink2)">按 Tab / 點 📊 關閉</small></div>
      <table class="rt"><tr><td>隊</td><td>角色</td><td>KO</td><td>倒下</td><td>傷害</td></tr>` +
      list.map(f => `<tr class="${f.player ? 'me' : ''}"><td>${G.mdef && G.mdef.teamMode ? `<span class="${f.team ? 'tB' : 'tA'}">●</span>` : '●'}</td><td>${escHTML(f.name)}</td><td>${f.kills}</td><td>${f.deaths}</td><td>${Math.round(f.dmgDone || 0)}</td></tr>`).join('') + `</table>`;
  }
  EB.toggleBoard = function toggleBoard(show) {
    const tb = $('#tabBoard'); if (!tb) return;
    const on = show === undefined ? !tb.classList.contains('on') : !!show;
    tb.classList.toggle('on', on);
    if (on) renderTabBoard();
  };

  const HUD = EB.HUD = {
    feedDirty: false, acc: 0, lastSec: -1, lastScore: '', lastSub: '', topInset: 0,
    setup() {
      const G = EB.G, m = G.mode, p = G.player || G.fighters[0];
      const rk = rankOf(EB.S.rp);
      if (p) {
        $('#hEl').className = 'elb e-' + (p.def.el || 'fire'); $('#hEl').textContent = EL[p.def.el || 'fire'].name;
        $('#hName').textContent = chName(p.def);
      }
      $('#hRank').innerHTML = `<img class="eb-rk-img" style="width:15px;height:15px" src="${EB.renderRankIcon(rk.idx)}" alt="">`;
      const tc = $('#hud .tc');
      tc.style.display = m === 'tut' ? 'none' : 'flex';
      const hideScore = ['surv', 'skel_surv', 'tower'].includes(m) || m.startsWith('quest_');
      $('#hSA').style.display = hideScore ? 'none' : '';
      $('#hSB').style.display = hideScore ? 'none' : '';
      $('#hSA').className = 'sc' + (G.mdef && G.mdef.teamMode ? ' a' : '');
      $('#hSB').className = 'sc' + (G.mdef && G.mdef.teamMode ? ' b' : '');
      $('#hFeed').innerHTML = '';
      $('#hCards').innerHTML = (G.act || []).map((a, i) => `<span class="${a.on ? '' : 'off'}" style="animation-delay:${0.3 + i * 0.2}s">${cardImgHTML(a.c)}</span>`).join('');
      const hideCtrl = (m === 'tut' || G.replay);
      if ($('#mm')) $('#mm').style.display = m === 'tut' ? 'none' : 'block';
      $('#bPause').style.display = hideCtrl ? 'none' : 'flex';
      if ($('#bBoard')) $('#bBoard').style.display = hideCtrl ? 'none' : 'flex';
      if ($('#bEmote')) $('#bEmote').style.display = hideCtrl ? 'none' : 'flex';
      if ($('#emotePop')) {
        $('#emotePop').classList.remove('on');
        $('#emotePop').innerHTML = (EMOTES || []).map((em, i) => `<button data-em="${i}"><span>${em.ic}</span><span>${em.txt}</span><small>F${i + 1}</small></button>`).join('');
        $$('#emotePop button').forEach(b => b.addEventListener('click', () => {
          EB.sayEmote(+b.dataset.em); $('#emotePop').classList.remove('on');
        }));
      }
      if ($('#tabBoard')) $('#tabBoard').classList.remove('on');
      if ($('#hBossBar')) $('#hBossBar').classList.remove('on');
      if ($('#hFps')) $('#hFps').classList.toggle('on', !!(EB.S && EB.S.set && EB.S.set.showFps));
      const bSkip = $('#bSkip'); bSkip.classList.toggle('on', m === 'tut'); bSkip.classList.remove('sure'); delete bSkip.dataset.sure; bSkip.textContent = '⏭';
      $('#scrollBar').style.display = hideCtrl ? 'none' : 'flex';
      $('#replayBar').classList.toggle('on', !!G.replay);
      this.lastSec = -1; this.lastScore = ''; this.lastSub = ''; this.feedDirty = false; this.lastLives = -1;
      this.updateScrollBar();
    },
    updateScrollBar() {
      const S = EB.S, G = EB.G, p = G && G.player;
      for (let i = 0; i < 3; i++) {
        const btn = $('#scBtn' + i); if (!btn) continue;
        const sid = S.scrollEquip[i], sc = SCROLLM[sid], cnt = S.scrolls[sid] || 0;
        btn.classList.toggle('empty', cnt <= 0);
        btn.querySelector('.eb-sck').textContent = formatKey((EB.keyBindings ? EB.keyBindings() : S.set.customKeys)['sc' + (i + 1)] || ['q', 'w', 'e'][i]);
        btn.querySelector('.eb-sci').textContent = sc ? sc.icon : '❓';
        btn.querySelector('.eb-scc').textContent = cnt;
        const cdPct = p && sc && p.scrollCd ? clamp(p.scrollCd[i] / sc.cd, 0, 1) : 0;
        btn.querySelector('.eb-sccd').style.transform = `scaleY(${cdPct})`;
      }
    },
    update(dt) {
      this.acc += dt; if (this.acc < 1 / 30 || !EB.G) return; this.acc = 0;
      const G = EB.G, p = G.player;
      if (G.replay) { this.updateReplayUI(); }
      if (p) {
        $('#hHp').style.transform = `scaleX(${clamp(p.hp / p.maxHp, 0, 1)})`;
        $('#hMp').style.transform = `scaleX(${clamp(p.mp / 100, 0, 1)})`;
        $('#hBp').style.transform = `scaleX(${clamp(p.bp / 100, 0, 1)})`;
        const full = p.sp >= 100;
        $('#knob').classList.toggle('run', !!p.running);
        $('#bMagic').classList.toggle('cd', G.meleeOnly || !p.mods.magic || p.cdG > 0 || p.mp < 40 * p.mods.mpCost);
        const bs = $('#bSkill'); bs.style.setProperty('--p', Math.floor(p.sp)); bs.classList.toggle('rdy', full);
        $('#bGuard').classList.toggle('cd', p.bp < 6);
        $('#bShot').classList.toggle('cd', G.meleeOnly || (G.mode !== 'snowball' && G.mode !== 'dodgeball' && p.mp < (p.def.shot.mp || 10) * p.mods.mpCost));
      }
      if (!G.replay) this.updateScrollBar();

      const m = G.mode;
      if (m === 'surv') {
        const s = G.wave;
        if (s !== this.lastSec) { this.lastSec = s; $('#hTime').textContent = s ? `第 ${s} 波` : '準備'; }
      } else if (m.startsWith('quest_')) {
        if (G.stage !== this.lastSec) { this.lastSec = G.stage; $('#hTime').textContent = `第 ${G.stage}/3 關`; }
      } else if (m === 'tower') {
        if (G.floor !== this.lastSec) { this.lastSec = G.floor; $('#hTime').textContent = `塔 ${G.floor}/50`; }
      } else if (m === 'skel_surv') {
        const sec = Math.floor(G.t);
        if (sec !== this.lastSec) { this.lastSec = sec; $('#hTime').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }
      } else if (m !== 'tut') {
        const sec = Math.ceil(G.time || 0);
        if (sec !== this.lastSec) { this.lastSec = sec; $('#hTime').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }
        let a = 0, b = 0;
        if ((m === 'ffa' || m === 'lucky3') && p) { const rk = EB.rankFFA(); a = `KO ${p.kills}`; b = `第 ${rk.indexOf(p) + 1} 名`; }
        else if (m === 'race' && p) { a = `第 ${Math.min(3, p.lap + 1)}/3 圈`; b = `${p.wp}/${G.map.waypoints.length}`; }
        else if (m === 'duel') { a = G.rounds[0]; b = G.rounds[1]; }
        else { a = Math.round(G.score[0]); b = Math.round(G.score[1]); }
        const k = a + '|' + b;
        if (k !== this.lastScore) { this.lastScore = k; $('#hSA').textContent = a; $('#hSB').textContent = b; }
      }

      let sub = '';
      if (m === 'skel_surv') sub = `💀 Lv${G.skelLv} (${G.skelXp}/${G.skelNext} EXP) · 擊殺 ${G.monKills}`;
      else if (m === 'symbol') sub = `佔點進度：${G.symbols.map(s => s.owner === 0 ? '🔵' : s.owner === 1 ? '🔴' : '🟡').join(' ')}`;
      else if (m === 'crystal') sub = `💎 先奪 30 水晶 · 藍 ${Math.round(G.score[0])} : 紅 ${Math.round(G.score[1])}`;
      else if (m === 'lucky3') sub = `🍀 極速搶殺 · 先 3 KO 勝`;
      else if (m === 'dodgeball') sub = `🏐 免 MP 躲避球 · 近戰可彈返！`;
      else if (m.startsWith('quest_')) sub = `⚔️ 任務 Lv.${G.questLv || 1} · 第 ${G.stage}/3 階段`;
      else if (m === 'king') sub = `先擊倒敵方王者 3 次勝利`;
      else if (m === 'duel') sub = `第 ${G.roundNo} 回合（三戰兩勝）`;
      if (sub !== this.lastSub) {
        this.lastSub = sub;
        const hs = $('#hSub'); hs.textContent = sub; hs.classList.toggle('on', !!sub);
      }

      const boss = G.fighters.find(f => !f.dead && (f.def.boss || (m === 'king' && f.isKing && (!p || f.team !== p.team))));
      const bb = $('#hBossBar');
      if (bb) {
        bb.classList.toggle('on', !!boss);
        if (boss) {
          $('#hBossNm').textContent = (boss.isKing ? '👑 敵方王者：' : '⚠️ ') + boss.name;
          $('#hBossFill').style.transform = `scaleX(${clamp(boss.hp / boss.maxHp, 0, 1)})`;
        }
      }
      if ($('#tabBoard') && $('#tabBoard').classList.contains('on')) renderTabBoard();

      if (p && (m === 'surv' || m.startsWith('quest_'))) {
        if (p.lives !== this.lastLives) { this.lastLives = p.lives; $('#hLives').textContent = '❤️'.repeat(Math.max(0, p.lives)); }
      } else if (this.lastLives !== 0) { this.lastLives = 0; $('#hLives').textContent = ''; }

      if (this.feedDirty) {
        this.feedDirty = false;
        $('#hFeed').innerHTML = G.feed.map(f => `<div style="${f.me ? 'color:#ffe38a' : ''}">${escHTML(f.n)}</div>`).join('');
      }
    },
    updateReplayUI() {
      const PL = EB.PLAY; if (!PL.rec) return;
      const tot = Math.max(1, PL.rec.frames.length - 1);
      $('#rpPlay').textContent = PL.paused ? '▶' : '⏸';
      $('#rpSpd').textContent = PL.spd + 'x';
      $('#rpFill').style.width = `${Math.round(PL.idx / tot * 100)}%`;
      const s = Math.floor(EB.G.t || 0);
      $('#rpTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    },
  };

  /* ---------- 開始 / 暫停 / 結算 ---------- */
  EB.startGame = function startGame(mode, opts = {}) {
    EB.AU.ensure();
    $$('.ol.on').forEach(o => o.classList.remove('on'));
    EB.newMatch(mode, opts);
    EB.lastStart = { mode, opts };
    EB.inMatch = true;
    showScreen('hud');
    HUD.setup();
    if (EB.resetInput) EB.resetInput();
    EB.camUpdate(0, true);
    const bgm = (MODES[mode] && MODES[mode].cat === 'enjoy') ? 'enjoy' : (mode.startsWith('quest_') || mode === 'tower') ? 'boss' : 'battle';
    EB.BGM.play(bgm);
    if (EB.requestWake) EB.requestWake();
  };

  EB.quitMatch = function quitMatch() {
    EB.PLAY.rec = null; EB.G = null; EB.inMatch = false;
    EB.tutHide(); $('#bSkip').classList.remove('on');
    goLobby();
  };

  EB.pauseGame = function pauseGame() {
    const G = EB.G;
    if (!G || G.over || G.paused || G.mode === 'tut' || G.replay) return;
    G.paused = true;
    if (EB.resetInput) EB.resetInput();
    const isT1 = EB.S.set.ctrlMode === 'type1';
    $('#bPauseCtrlToggle').textContent = `切換操控：目前「${isT1 ? '型別 1 八方向' : '型別 2 經典轉身'}」`;
    openOl('#olPause');
  };

  EB.onMatchEnd = function showResult() {
    if ($('#tabBoard')) $('#tabBoard').classList.remove('on');
    if ($('#emotePop')) $('#emotePop').classList.remove('on');
    const G = EB.G, R = G.reward, p = G.player, m = G.mode;
    let title = R.win ? '勝利！' : '戰敗…', cls = R.win ? 'win' : 'lose';
    if (m === 'ffa' || m === 'lucky3' || m === 'race') { title = R.rank === 1 ? '第 1 名！' : `第 ${R.rank} 名`; cls = R.rank <= 2 ? 'win' : 'lose'; }
    else if (m === 'surv') { const w = Math.max(0, G.wave - (G.waveState === 'fight' ? 1 : 0)); title = `頂到第 ${w} 波`; cls = w >= 5 ? 'win' : 'lose'; }
    else if (m === 'skel_surv') { title = `生存 ${Math.floor(G.t)} 秒 (Lv${G.skelLv})`; cls = G.t >= 60 ? 'win' : 'lose'; }
    else if (m === 'tower') { title = `通關至第 ${G.floor} 層`; cls = R.win ? 'win' : 'lose'; }

    let rows = '';
    if (m === 'surv' || m === 'skel_surv' || m === 'tower' || m.startsWith('quest_')) {
      rows = `<tr><td colspan="4">擊倒敵人 <b>${G.monKills}</b> 隻 · 最高波數/層數紀錄：${Math.max(EB.S.st.best || 0, EB.S.towerBest || 0)}</td></tr>`;
    } else {
      const list = (m === 'ffa' || m === 'lucky3') ? EB.rankFFA() : G.fighters.slice().sort((a, b) => (a.team - b.team) || (b.kills - a.kills));
      rows = `<tr><td></td><td>角色</td><td>${(m === 'soccer' || m === 'hockey') ? '入波' : 'KO'}</td><td>倒下</td></tr>` + list.map((f, i) =>
        `<tr class="${f.player ? 'me' : ''}"><td>${(m === 'ffa' || m === 'lucky3') ? i + 1 : `<span class="${f.team ? 'tB' : 'tA'}">●</span>`}</td><td>${elBadge(f.def.el)} ${escHTML(f.name)}${f.player ? `（${escHTML(chName(f.def))}）` : ''}</td><td>${(m === 'soccer' || m === 'hockey') ? f.goals : f.kills}</td><td>${f.deaths}</td></tr>`).join('');
    }
    const score = (G.mdef && G.mdef.teamMode) ? `<div style="text-align:center;font-size:26px;font-weight:700;margin-bottom:6px"><span style="color:#7fb2ff">${Math.round(G.score[0])}</span> : <span style="color:#ff8a9a">${Math.round(G.score[1])}</span></div>` : '';
    const mParts = [];
    if (R.chMul > 1) mParts.push(`頻道 ×${R.chMul}`);
    if (R.superS > 1) mParts.push(`超銀 ×${R.superS}`);
    else if (R.masterC > 1) mParts.push(`大師 ×${R.masterC}`);
    if (R.dbl > 1) mParts.push('雙倍券 ×2');
    if (R.qMul > 1) mParts.push(`寵物 ×${R.qMul}`);
    if (R.spiritCount > 0) mParts.push(`精靈 +${R.spiritCount}`);
    const multTag = mParts.length ? `<div style="font-size:12px;color:#ffd77a">${mParts.join(' · ')}</div>` : '';
    const rkUp = R.rankUp ? `<div style="text-align:center;color:#ffd34d;font-weight:700;margin-bottom:6px">🎊 晉升段位：${rkBadgeHTML(R.rankUp)}！</div>` : '';

    $('#resB').innerHTML = `<div class="rhead"><div><div class="rtitle ${cls}">${title}</div>${score}</div>
      <div class="rew"><div><div class="gold">💰 +${R.coins}　⭐ +${R.rp} RP</div>${multTag}</div><div class="wl">${R.white.map(e => whiteChip(e, '+1')).join('')}</div>${R.card ? `<div class="flip">${cardHTML(R.card)}</div>` : ''}</div></div>
      ${rkUp}
      ${R.expired && R.expired.length ? `<div style="text-align:center;margin-bottom:6px">⏳ ${R.expired.map(c => EB.cardName(c)).join('、')} 金卡到期，變返黑卡</div>` : ''}
      <table class="rt">${rows}</table>`;
    $('#bWatchRep').style.display = EB.lastReplayId ? 'inline-flex' : 'none';
    openOl('#result');
    sfx('coin');
  };

  function dailyGift() {
    const S = EB.S, k = todayKey(); if (S.daily === k) return;
    S.daily = k; const got = [pick(EL_IDS), pick(EL_IDS), pick(EL_IDS)];
    got.forEach(e => EB.addWhite(e, 1)); EB.save();
    setTimeout(() => toast('🎁 每日登入：白卡 ×3（' + got.map(e => EL[e].name).join('、') + '）', 2600), 400);
  }

  function openOnboard() {
    const st = EB.S.set;
    const drawOb = () => {
      $('#obBody').innerHTML = `
        <div class="eb-ob-opt"><b style="color:#ffd77a">1. 鍵盤按鍵配置（設定內隨時可改）</b>
          ${segHTML('obKey', [['classic', '經典鍵位（方向鍵 + A/S/D/R/F）'], ['wasd', 'WASD（WASD + J/K/L/U/I）']], st.keyPreset === 'wasd' ? 'wasd' : 'classic')}
        </div>
        <div class="eb-ob-opt"><b style="color:#ffd77a">2. 移動操控型別</b>
          ${segHTML('obCtrl', [['type2', '型別 2：經典轉身前進'], ['type1', '型別 1：八方向直接移動']], st.ctrlMode === 'type1' ? 'type1' : 'type2')}
        </div>
        <div class="sk">🎮 對戰中可按 <b>F1–F4</b> 發送表情氣泡、<b>Tab</b> 查看戰況表、<b>Esc</b> 切換操控。</div>`;
      $$('#obBody .seg button').forEach(b => b.addEventListener('click', () => {
        sfx('click');
        const k = b.parentNode.dataset.seg;
        if (k === 'obKey') { st.keyPreset = b.dataset.v; st.customKeys = Object.assign({}, KEY_PRESETS[st.keyPreset]); }
        if (k === 'obCtrl') st.ctrlMode = b.dataset.v;
        EB.save(); drawOb();
      }));
    };
    drawOb();
    openOl('#olOnboard');
  }

  /* ---------- 按鈕綁定 ---------- */
  $('#bQuickStart').addEventListener('click', () => {
    EB.AU.ensure(); sfx('click');
    if (!EB.S.onboarded) { openOnboard(); return; }
    if (!EB.S.tut) EB.startGame('tut'); else goLobby();
  });
  if ($('#bObGo')) $('#bObGo').addEventListener('click', () => {
    sfx('click'); EB.S.onboarded = true; EB.save(); closeOl('#olOnboard');
    if (!EB.S.tut) EB.startGame('tut'); else goLobby();
  });
  if ($('#bObSkip')) $('#bObSkip').addEventListener('click', () => {
    sfx('click'); EB.S.onboarded = true; EB.save(); closeOl('#olOnboard'); goLobby();
  });
  $('#bEnterLobby').addEventListener('click', () => { EB.AU.ensure(); sfx('click'); EB.goChannel(); });
  $('#bTitleTut').addEventListener('click', () => { EB.AU.ensure(); sfx('click'); EB.startGame('tut'); });
  $('#bChBackTitle').addEventListener('click', () => { sfx('click'); EB.goTitle(); });
  $('#bChChangeChar').addEventListener('click', () => { sfx('click'); CS.sel = EB.S.ch; renderChars(); openOl('#olChars'); });
  if ($('#bChCards')) $('#bChCards').addEventListener('click', () => { sfx('click'); CV.tab = 'eq'; renderCards(); openOl('#olCards'); });
  $('#bSwitchCh').addEventListener('click', () => { sfx('click'); EB.goChannel(); });
  if ($('#bRoomSort')) $('#bRoomSort').addEventListener('click', () => { sfx('click'); LB.sort = (LB.sort + 1) % 3; renderLobby(); });
  $('#bCreateRoom').addEventListener('click', () => { sfx('click'); openCreateRoom(false); });
  if ($('#crTitleIn')) $('#crTitleIn').addEventListener('input', e => { CR.title = e.target.value; CR._customTitle = true; });
  $('#bQuickJoin').addEventListener('click', () => {
    sfx('click');
    const r = pick(generateCuratedRooms(EB.S.channel).slice(0, 6));
    EB.curRoom = { title: r.title, mode: r.mode, map: r.map, size: r.size, allies: r.allies, diff: r.diff, bots: defaultBotsForRoom(r), playerTeam: 0, questLv: 1, noPickups: false, noDebuff: false };
    EB.startGame(r.mode, { map: r.map, diff: r.diff, size: r.size, allies: r.allies, channel: EB.S.channel });
  });
  $('#bLeaveRoom').addEventListener('click', () => { sfx('click'); goLobby(); });
  $('#bRmCharPick').addEventListener('click', () => { sfx('click'); CS.sel = EB.S.ch; renderChars(); openOl('#olChars'); });
  $('#bRmCharInfo').addEventListener('click', () => { sfx('click'); CS.sel = EB.S.ch; renderChars(); openOl('#olChars'); });
  $('#bRmCharRand').addEventListener('click', () => {
    sfx('click'); const pool = EB.S.unlocked; if (pool.length > 1) EB.S.ch = pick(pool.filter(x => x !== EB.S.ch));
    EB.save(); renderRoom();
  });
  $('#bRmModeMap').addEventListener('click', () => { sfx('click'); openCreateRoom(true); });
  $('#bCrConfirm').addEventListener('click', () => {
    sfx('click'); closeOl('#olCreateRoom');
    const mdef = MODES[CR.mode];
    const t = (CR.title || '').trim() || `${mdef.name} 自訂房`;
    goRoom({ title: t, mode: CR.mode, map: CR.map, size: CR.size, allies: CR.allies, diff: CR.diff, questLv: CR.questLv, noPickups: CR.noPickups, noDebuff: CR.noDebuff });
  });
  $('#bRmStart').addEventListener('click', () => {
    sfx('click'); const R = EB.curRoom;
    EB.startGame(R.mode, { map: R.map, diff: R.diff, size: R.size, allies: R.allies, floor: R.floor, questLv: R.questLv, noPickups: R.noPickups, noDebuff: R.noDebuff, bots: R.bots, playerTeam: R.playerTeam, channel: EB.S.channel });
  });

  $('#bChars').addEventListener('click', () => { sfx('click'); CS.sel = EB.S.ch; renderChars(); openOl('#olChars'); });
  $('#bCards').addEventListener('click', () => { sfx('click'); CV.tab = 'eq'; renderCards(); openOl('#olCards'); });
  $('#bShop').addEventListener('click', () => { sfx('click'); renderShop(); openOl('#olShop'); });
  $('#bFuse').addEventListener('click', () => { sfx('click'); CV.tab = 'fuse'; renderCards(); openOl('#olCards'); });
  $('#bTut').addEventListener('click', () => { sfx('click'); EB.startGame('tut'); });
  $('#bReplays').addEventListener('click', () => { sfx('click'); renderReplays(); openOl('#olReplays'); });
  if ($('#repImpFile')) $('#repImpFile').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    const res = await EB.REPLAY_DB.importJSON(await file.text());
    toast(res && res.ok ? '已成功匯入對戰重播！' : (res && res.err) || '重播格式錯誤');
    renderReplays();
  });
  $('#bArt').addEventListener('click', () => { sfx('click'); renderArt(); openOl('#olArt'); });
  $$('#artTabs button').forEach(b => b.addEventListener('click', () => { sfx('click'); RES.tab = b.dataset.at; renderArt(); }));
  $('#chRankBadge').addEventListener('click', () => { sfx('click'); EB.renderRanks(); openOl('#olRanks'); });
  $('#lbRankBadge').addEventListener('click', () => { sfx('click'); EB.renderRanks(); openOl('#olRanks'); });
  $('#bHelp').addEventListener('click', () => { sfx('click'); EB.renderHelp(); openOl('#olHelp'); });
  $('#bSet').addEventListener('click', () => { sfx('click'); listeningKey = null; renderSet(); openOl('#olSet'); });

  $$('#cTabs button').forEach(b => b.addEventListener('click', () => { sfx('click'); CV.tab = b.dataset.t; renderCards(); }));
  $$('[data-close]').forEach(b => b.addEventListener('click', () => {
    sfx('click'); listeningKey = null;
    closeOl('#' + b.closest('.ol').id);
    if (activeScreen === 'scrLobby') renderLobby();
    if (activeScreen === 'scrRoom') renderRoom();
    if (activeScreen === 'scrChannel') renderChannel();
  }));

  $('#bSkip').addEventListener('click', e => {
    sfx('click');
    const b = e.currentTarget;
    if (!b.dataset.sure) {
      b.dataset.sure = '1'; b.classList.add('sure'); b.textContent = '再撳略過';
      clearTimeout(b._tm);
      b._tm = setTimeout(() => { delete b.dataset.sure; b.classList.remove('sure'); b.textContent = '⏭'; }, 3000);
      return;
    }
    delete b.dataset.sure; b.classList.remove('sure'); b.textContent = '⏭';
    if (EB.G && EB.G.mode === 'tut') EB.tutFinish();
  });
  if ($('#bBoard')) $('#bBoard').addEventListener('click', () => { sfx('click'); EB.toggleBoard(); });
  if ($('#bEmote')) $('#bEmote').addEventListener('click', () => { sfx('click'); $('#emotePop').classList.toggle('on'); });
  $('#bPause').addEventListener('click', () => { sfx('click'); EB.pauseGame(); });
  $('#bResume').addEventListener('click', () => { sfx('click'); closeOl('#olPause'); if (EB.G) EB.G.paused = false; });
  $('#bPauseCtrlToggle').addEventListener('click', () => {
    sfx('click'); EB.S.set.ctrlMode = EB.S.set.ctrlMode === 'type1' ? 'type2' : 'type1'; EB.save();
    const isT1 = EB.S.set.ctrlMode === 'type1';
    $('#bPauseCtrlToggle').textContent = `切換操控：目前「${isT1 ? '型別 1 八方向' : '型別 2 經典轉身'}」`;
    toast(`已切換至 ${isT1 ? '型別 1：八方向直接移動' : '型別 2：經典轉身前進'}`);
  });
  $('#bRestart').addEventListener('click', () => { sfx('click'); closeOl('#olPause'); if (EB.lastStart) EB.startGame(EB.lastStart.mode, EB.lastStart.opts); });
  $('#bQuit').addEventListener('click', () => { sfx('click'); closeOl('#olPause'); EB.quitMatch(); });

  $('#bAgain').addEventListener('click', () => { sfx('click'); if (EB.lastStart) EB.startGame(EB.lastStart.mode, EB.lastStart.opts); });
  $('#bToRoom').addEventListener('click', () => { sfx('click'); closeOl('#result'); EB.G = null; EB.inMatch = false; goRoom(EB.curRoom); });
  $('#bWatchRep').addEventListener('click', () => { sfx('click'); if (EB.lastReplayId) watchReplay(EB.lastReplayId); });
  $('#bLobby').addEventListener('click', () => { sfx('click'); closeOl('#result'); EB.quitMatch(); });

  // 重播播放器控制
  $('#rpPlay').addEventListener('click', () => { sfx('click'); EB.PLAY.paused = !EB.PLAY.paused; HUD.updateReplayUI(); });
  $('#rpSpd').addEventListener('click', () => {
    sfx('click'); const s = [0.5, 1, 2]; EB.PLAY.spd = s[(s.indexOf(EB.PLAY.spd) + 1) % s.length]; HUD.updateReplayUI();
  });
  $('#rpTrack').addEventListener('click', e => {
    const PL = EB.PLAY; if (!PL.rec) return;
    const r = $('#rpTrack').getBoundingClientRect();
    const pct = clamp((e.clientX - r.left) / r.width, 0, 1);
    PL.idx = Math.floor(pct * (PL.rec.frames.length - 1));
    PL.applyFrame(PL.idx); HUD.updateReplayUI();
  });
  $('#rpCam').addEventListener('click', () => { sfx('click'); EB.PLAY.camIdx++; EB.PLAY.applyFrame(EB.PLAY.idx); });
  $('#rpExit').addEventListener('click', () => { sfx('click'); EB.quitMatch(); });

  // Scroll 快捷列觸控點擊
  for (let i = 0; i < 3; i++) {
    const btn = $('#scBtn' + i);
    if (btn) btn.addEventListener('pointerdown', e => { e.preventDefault(); EB.AU.ensure(); EB.IN.scrollQ = i; });
  }
})();
