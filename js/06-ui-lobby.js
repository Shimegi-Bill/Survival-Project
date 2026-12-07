/* ============================================================
   元素亂鬥 — 1:1 經典街機介面流程（頻道、大廳、房間、商店詳情、我的卡片與 HUD）
   （全面棄用系統原生下拉列表，全部用自訂元件；S.equip 內部維持 [wpn, arm, mag, pet]）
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

  // 視覺顯示槽順序固定：[2=魔法, 0=武器, 1=防具, 3=寵物]（底層 S.equip 維持 [0=wpn, 1=arm, 2=mag, 3=pet]）
  const UI_SLOT_ORDER = [2, 0, 1, 3];
  const UI_SLOT_LBL = { 2: '魔法卡', 0: '武器卡', 1: '防具卡', 3: '寵物卡' };
  const SHOP_BLACK_ORDER = ['magic', 'bow', 'sword', 'axe', 'wand', 'shield', 'pendant', 'armor', 'boots'];
  const KIND_BASE_PRICE = {
    shield: 120, pendant: 140, armor: 150, boots: 180,
    bow: 180, sword: 180, axe: 200, wand: 200, magic: 260,
  };
  const COS_SLOT_N = { hat: '頭飾', cape: '披風', aura: '光環' };

  function rkBadgeHTML(rk) {
    return `<img class="eb-rk-img" src="${EB.renderRankIcon(rk.idx)}" alt="">${escHTML(rankName(rk))}`;
  }
  function cardImgHTML(c, cls = '') {
    const src = EB.renderCardArt ? EB.renderCardArt(c) : '';
    return src ? `<img class="${cls}" src="${src}" alt="">` : EB.cardIcon(c);
  }
  const GRADE_STAT_CLS = ['atk', 'rng', 'rot', 'spd', 'acc'];
  function gradesHTML(ch) {
    const arr = charGrades ? charGrades(ch) : [];
    return `<div class="eb-grade-list">${arr.map((g, i) => `
      <div class="eb-grade-row">
        <span class="eb-grade-lbl">${g.k}</span>
        <i class="eb-grade-pill g-${g.g}">${g.g}</i>
        <div class="eb-grade-track"><u class="eb-grade-fill bar-${GRADE_STAT_CLS[i] || 'atk'}" style="width:${g.pct || 50}%"></u></div>
      </div>`).join('')}</div>`;
  }

  EB.inMatch = false;
  EB.lastStart = null;
  EB.curRoom = { title: '熱血自由大亂鬥', mode: 'ffa', map: 'arena', size: 3, allies: true, floor: 1, questLv: 1, noPickups: false, noDebuff: false, playerTeam: 0, diff: 'normal', bots: [], slotNo: 1 };
  let activeScreen = 'title';

  function segHTML(key, opts, cur) {
    return `<div class="seg" data-seg="${key}">${opts.map(o => `<button data-v="${o[0]}" class="${String(o[0]) === String(cur) ? 'on' : ''}">${o[1]}</button>`).join('')}</div>`;
  }

  function refreshVisibleScreens() {
    if (activeScreen === 'scrLobby') renderLobby();
    if (activeScreen === 'scrRoom') renderRoom();
    if (activeScreen === 'scrChannel') renderChannel();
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

  const RM = { charOpen: false, cardSlot: null };
  const goRoom = EB.goRoom = function goRoom(roomCfg) {
    const chCfg = CH_MAP[EB.S.channel] || CHANNELS[0];
    const base = Object.assign({
      title: '熱血自由大亂鬥', mode: 'ffa', map: 'arena', size: 3, allies: true, floor: 1,
      questLv: 1, noPickups: false, noDebuff: false, playerTeam: 0, diff: chCfg.diff, slotNo: 1,
    }, roomCfg || {});
    base.bots = roomCfg && Array.isArray(roomCfg.bots) ? roomCfg.bots : defaultBotsForRoom(base);
    EB.curRoom = base;
    RM.charOpen = false;
    RM.cardSlot = null;
    showScreen('scrRoom');
    renderRoom();
    EB.BGM.play('lobby');
  };

  /* ---------- 1. 頻道選擇（左直立章節卡＋伺服器表 / 右我的情報） ---------- */
  const CH_UI = { srv: 0 };
  function renderChannel() {
    const S = EB.S, rk = rankOf(S.rp), ch = CHM[S.ch] || CH[0];
    const curCh = CH_MAP[S.channel] || CHANNELS[0];
    if ($('#chRankBadge')) $('#chRankBadge').innerHTML = rkBadgeHTML(rk);
    if ($('#chCoinN')) $('#chCoinN').textContent = S.coins;
    if ($('#chRpN')) $('#chRpN').textContent = S.rp || 0;
    if ($('#chMainEl')) { $('#chMainEl').className = 'elb e-' + ch.el; $('#chMainEl').textContent = EL[ch.el].name; }
    if ($('#chMainName')) $('#chMainName').textContent = chName(ch);
    if ($('#chMainRole')) $('#chMainRole').textContent = ch.role;
    if ($('#chMainBioTag')) $('#chMainBioTag').textContent = `必殺：${ch.sk.name}`;

    const eq = EB.equipped(), ceq = $('#chEquipRow');
    if (ceq) {
      ceq.innerHTML = UI_SLOT_ORDER.map(slotIdx => {
        const c = eq[slotIdx], lbl = UI_SLOT_LBL[slotIdx];
        if (!c) return `<button class="eb-ch-slot" data-oslot="${slotIdx}"><b>${lbl.replace('卡', '')}</b><span>未裝備</span></button>`;
        return `<button class="eb-ch-slot on ${c.gold ? 'gold' : ''}" data-oslot="${slotIdx}">${cardImgHTML(c)}<small>Lv${c.lv}</small></button>`;
      }).join('');
      $$('#chEquipRow [data-oslot]').forEach(b => b.addEventListener('click', () => {
        sfx('click'); CV.tab = 'eq'; CV.filt = CATS[+b.dataset.oslot] || 'all'; renderCards(); openOl('#olCards');
      }));
    }

    $('#channelGrid').innerHTML = CHANNELS.map(c => {
      const rrk = c.recRank ? rankName(RANKS[c.recRank - 1] || RANKS[0]) : '碎石起';
      const artUrl = EB.renderChannelArt ? EB.renderChannelArt(c.id) : '';
      return `<button class="eb-chan-card ${S.channel === c.id ? 'on' : ''}" data-ch="${c.id}">
        <div class="eb-chan-banner">${EB.ico(c.ic)} ${c.name}</div>
        ${artUrl ? `<img class="eb-chan-art" src="${artUrl}" alt="">` : `<div class="eb-chan-ic">${EB.ico(c.ic)}</div>`}
        <div class="eb-chan-info"><span class="eb-chan-desc">${c.desc}</span></div>
        <div class="eb-chan-foot"><span class="eb-chan-rec">推薦：${escHTML(rrk)}+</span><span class="eb-chan-mul">POINT ${c.badge}</span></div>
      </button>`;
    }).join('');
    $$('#channelGrid .eb-chan-card').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      S.channel = b.dataset.ch;
      S.diff = CH_MAP[S.channel].diff;
      CH_UI.srv = 0;
      EB.save();
      renderChannel();
    }));

    const srvEl = $('#chServerRows');
    if (srvEl) {
      const recStr = curCh.recRank ? rankName(RANKS[curCh.recRank - 1] || RANKS[0]) : '不限';
      const srvs = [
        { code: '01', name: `${curCh.name} 1 區`, st: '暢通', rec: recStr },
        { code: '02', name: `${curCh.name} 2 區`, st: '良好', rec: recStr },
      ];
      srvEl.innerHTML = srvs.map((sv, i) => `<tr class="${CH_UI.srv === i ? 'on' : ''}" data-srv="${i}">
        <td>${sv.code}</td><td>${escHTML(sv.name)}</td><td><span class="eb-srv-ok">${sv.st}</span></td><td>${escHTML(sv.rec)}</td>
      </tr>`).join('');
      $$('#chServerRows tr').forEach(tr => {
        tr.addEventListener('click', () => { sfx('click'); CH_UI.srv = +tr.dataset.srv; renderChannel(); });
        tr.addEventListener('dblclick', () => { sfx('click'); CH_UI.srv = +tr.dataset.srv; goLobby(); });
      });
    }

    if ($('#cvChPv')) EB.drawPortrait($('#cvChPv'), ch, S.palettes[ch.id] || 0, EB.NOW, null, { transparent: true });
  }

  /* ---------- 2. 遊戲大廳（6×2 浮空島直接浮現＋分頁／排序） ---------- */
  const LB = { page: 0, sort: 0 };
  function buildLobbySlots() {
    const base = generateCuratedRooms(EB.S.channel).map((r, idx) => Object.assign({ slotNo: idx + 1 }, r));
    if (LB.sort === 1) {
      const list = base.filter(r => MODES[r.mode] && MODES[r.mode].cat === 'battle');
      return list;
    }
    if (LB.sort === 2) return base.filter(r => MODES[r.mode] && MODES[r.mode].cat === 'quest');
    if (LB.sort === 3) return base.filter(r => MODES[r.mode] && MODES[r.mode].cat === 'enjoy');
    if (LB.sort === 4) return base.slice().sort((a, b) => (b.bots || 0) - (a.bots || 0));

    // 預設配置：第 10 房留為經典藍框「[10] 建立」空位（對照原作大廳）
    const out = new Array(24).fill(null);
    let ptr = 0;
    for (let i = 0; i < 24 && ptr < base.length; i++) {
      if (i === 9) continue; // 第 10 格（0-indexed 9）留空做「建立」提示
      out[i] = Object.assign({}, base[ptr++], { slotNo: i + 1 });
    }
    return out;
  }

  const renderLobby = EB.renderLobby = function renderLobby() {
    const S = EB.S, chCfg = CH_MAP[S.channel] || CHANNELS[0];
    if ($('#lbChanLabel')) $('#lbChanLabel').textContent = `頻道 ${chCfg.name} - 伺服器 0${(CH_UI.srv || 0) + 1}`;
    if ($('#lbRpText')) $('#lbRpText').textContent = `${S.rp || 0} RP`;
    if ($('#lbCoinN')) $('#lbCoinN').textContent = S.coins;
    if ($('#coinN2')) $('#coinN2').textContent = S.coins;
    if ($('#coinN3')) $('#coinN3').textContent = S.coins;
    if ($('#coinNChars')) $('#coinNChars').textContent = S.coins;
    const totalW = EL_IDS.reduce((a, e) => a + (S.white[e] || 0), 0);
    if ($('#lbWhiteN b')) $('#lbWhiteN b').textContent = totalW;

    const sortBtn = $('#bRoomSort');
    if (sortBtn) sortBtn.innerHTML = EB.ico('room') + ' ' + (['房間排序', '僅睇對戰', '僅睇任務', '僅睇娛樂', '按人數排'][LB.sort] || '房間排序');

    const slots = buildLobbySlots();
    const totalPages = Math.max(1, Math.ceil(Math.max(slots.length, 12) / 12));
    LB.page = clamp(LB.page, 0, totalPages - 1);
    if ($('#lbPageInd')) $('#lbPageInd').textContent = `${LB.page + 1}/${totalPages}`;

    const start = LB.page * 12;
    const html = [];
    for (let i = 0; i < 12; i++) {
      const slotNo = start + i + 1;
      const r = slots[start + i];
      if (!r) {
        html.push(`<div class="eb-room-slot is-empty"><button class="eb-room-empty" data-create="${slotNo}"><span>${slotNo}</span><b>建立</b></button></div>`);
      } else {
        const m = MODES[r.mode], mp = MAPM[r.map];
        html.push(`<button class="eb-room-item" data-slotidx="${start + i}" data-mcat="${m.cat}">
          <div class="eb-ri-plaque">
            <div class="eb-ri-ribbon cat-${m.cat}">
              <span class="eb-ri-num">${slotNo}</span>
              <span class="eb-ri-tag">${m.name}</span>
            </div>
            <div class="eb-ri-title">${escHTML(r.title)}</div>
          </div>
          <div class="eb-ri-stage">
            ${mp ? `<img class="eb-room-thumb" src="${EB.renderMapThumb(mp)}" alt="">` : ''}
            <span class="eb-ri-cnt">${EB.ico('users')} ${1 + (r.bots || 0)}/${m.maxSlots}</span>
          </div>
        </button>`);
      }
    }
    $('#roomList').innerHTML = html.join('');
    $$('#roomList .eb-room-item').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      const r = slots[+b.dataset.slotidx];
      if (r) goRoom({ slotNo: r.slotNo || (+b.dataset.slotidx + 1), title: r.title, mode: r.mode, map: r.map, size: r.size, allies: r.allies, diff: r.diff });
    }));
    $$('#roomList .eb-room-empty').forEach(b => b.addEventListener('click', () => {
      sfx('click');
      openCreateRoom(false, +b.dataset.create);
    }));
  };

  /* ---------- 3. 房間準備（立體舞台 + 橫向角色條 + 錯落四卡槽左側展開） ---------- */
  function drawRoomThumbMini(canvas, chDef, palIdx) {
    if (!canvas || !chDef) return;
    const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    c.clearRect(0, 0, w, h);
    const el = EL[chDef.el || 'fire'];
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, el.c); bg.addColorStop(1, el.dk);
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    const f = EB.fakeFighter(chDef, palIdx);
    f.face = Math.PI / 2 - 0.28; f.aim = f.face;
    c.save(); c.translate(w / 2, h * 0.78); c.scale(1.18, 1.18); EB.drawChar(c, f, 1); c.restore();
  }

  function renderRoom() {
    const S = EB.S, R = EB.curRoom, ch = CHM[S.ch] || CH[0];
    const mdef = MODES[R.mode] || MODES.ffa, mpid = mdef.pickMap ? R.map : mdef.defMap;
    const mp = MAPM[mpid] || MAPS[0], chCfg = CH_MAP[S.channel] || CHANNELS[0];
    R.map = mp.id;
    if (EB.renderRoomStageBg && $('#scrRoom')) {
      $('#scrRoom').style.setProperty('--eb-room-bg', `url("${EB.renderRoomStageBg(mp)}")`);
    }

    $('#rmTitle').textContent = `~ 第 ${R.slotNo || 1} 房 ~`;
    if ($('#rmSubTitle')) $('#rmSubTitle').textContent = R.title || `${mdef.name} 自訂房`;
    $('#rmModeName').textContent = mdef.name + (R.mode.startsWith('quest_') ? ` Lv.${R.questLv || 1}` : '');
    $('#rmMapName').textContent = mp.name;
    $('#rmChanBadge').innerHTML = `${EB.ico(chCfg.ic)} ${escHTML(chCfg.name)} ${escHTML(chCfg.badge)}`;
    if ($('#rmDiffTxt')) $('#rmDiffTxt').textContent = (DIFF[R.diff || S.diff] || DIFF.normal).name;

    const palIdx = S.palettes[ch.id] || 0;
    $('#rmCharEl').className = 'elb e-' + ch.el; $('#rmCharEl').textContent = EL[ch.el].name;
    $('#rmCharName').textContent = chName(ch);
    $('#rmCharRole').textContent = ch.role;
    if ($('#rmCharCardName')) $('#rmCharCardName').textContent = chName(ch);
    if ($('#rmGrades')) $('#rmGrades').innerHTML = gradesHTML(ch);
    drawRoomThumbMini($('#cvRoomCardThumb'), ch, palIdx);
    EB.drawPortrait($('#cvRoomChar'), ch, palIdx, EB.NOW, null, { transparent: true });
    if (EB.renderRoomDiorama && $('#rmStageCv')) EB.renderRoomDiorama($('#rmStageCv'), mp, R, EB.NOW);

    // 角色橫向展開條（點擊左卡時彈出）
    const statsBox = $('#rmStatsBox'), strip = $('#rmCharStrip');
    if (statsBox && strip) {
      statsBox.style.display = RM.charOpen ? 'none' : 'flex';
      strip.classList.toggle('open', RM.charOpen);
      if (RM.charOpen) {
        strip.innerHTML = CH.map(c => {
          const own = S.unlocked.includes(c.id), sel = S.ch === c.id;
          return `<button class="eb-cs-tile ${sel ? 'on' : ''} ${own ? '' : 'lock'}" data-rch="${c.id}" title="${escHTML(chName(c))}">
            <canvas width="56" height="62"></canvas>
            <b>${escHTML(chName(c))}</b>
            ${own ? '' : `<i>${EB.ico('lock')}</i>`}
          </button>`;
        }).join('') + `<button class="eb-cs-tile rnd" data-rrand="1" title="隨機出戰角色"><b>???</b><small>隨機</small></button>`;
        $$('#rmCharStrip [data-rch]').forEach(b => {
          const cvt = b.querySelector('canvas'), def = CHM[b.dataset.rch];
          drawRoomThumbMini(cvt, def, S.palettes[def.id] || 0);
          b.addEventListener('click', () => {
            if (!S.unlocked.includes(def.id)) { sfx('lose'); toast(`${chName(def)} 未解鎖，可喺角色圖鑑解鎖`); return; }
            sfx('click'); S.ch = def.id; RM.charOpen = false; EB.save(); renderRoom();
          });
        });
        const rb = $('#rmCharStrip [data-rrand]');
        if (rb) rb.addEventListener('click', () => {
          sfx('click');
          const pool = S.unlocked.length > 1 ? S.unlocked.filter(x => x !== S.ch) : S.unlocked;
          if (pool.length) S.ch = pick(pool);
          RM.charOpen = false; EB.save(); renderRoom();
        });
      }
    }

    // 右側錯落兩欄 4 張卡槽：[2=魔, 0=武] (左直欄) / [1=防, 3=寵] (右錯落欄)
    const eq = EB.equipped();
    const mkRoomSlot = slotIdx => {
      const c = eq[slotIdx], active = RM.cardSlot === slotIdx;
      const lbl = UI_SLOT_LBL[slotIdx];
      if (!c) return `<button class="eb-rm-slot empty ${active ? 'active' : ''}" data-slot="${slotIdx}"><b>${lbl}</b><span>未裝備</span></button>`;
      return `<button class="eb-rm-slot ${c.gold ? 'gold' : ''} ${active ? 'active' : ''}" data-slot="${slotIdx}">${cardImgHTML(c, 'ic-img')}<b>${escHTML(EB.cardName(c))}</b><span>Lv${c.lv} · ${EB.actRate(c, ch, eq)}%</span></button>`;
    };
    $('#rmCardSlots').innerHTML = `<div class="eb-rm-col">${mkRoomSlot(2)}${mkRoomSlot(0)}</div><div class="eb-rm-col stag">${mkRoomSlot(1)}${mkRoomSlot(3)}</div>`;
    $$('#rmCardSlots [data-slot]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); sfx('click');
      const idx = +b.dataset.slot;
      RM.cardSlot = RM.cardSlot === idx ? null : idx;
      RM.charOpen = false;
      renderRoom();
    }));

    // 向左展開單槽選卡條（含 [取消裝備] + 所有該類別持有卡）
    const pkEl = $('#rmCardPicker');
    if (pkEl) {
      const openSlot = RM.cardSlot;
      pkEl.classList.toggle('open', openSlot !== null);
      pkEl.classList.toggle('row-bot', openSlot === 0 || openSlot === 3);
      if (openSlot !== null) {
        const cat = CATS[openSlot];
        const list = S.cards.filter(c => KIND[c.k].cat === cat)
          .sort((a, b) => (b.gold ? 1 : 0) - (a.gold ? 1 : 0) || b.lv - a.lv);
        pkEl.innerHTML = `<button class="eb-pk-card unq" data-pickcid="none"><b>取消裝備</b><small>${UI_SLOT_LBL[openSlot]}</small></button>` +
          list.map(c => `<button class="eb-pk-card ${S.equip[openSlot] === c.id ? 'on' : ''} ${c.gold ? 'gold' : ''}" data-pickcid="${c.id}">
            ${cardImgHTML(c, 'ic-img')}<b>${escHTML(EB.cardName(c))}</b><span>Lv${c.lv}</span>
          </button>`).join('');
        $$('#rmCardPicker [data-pickcid]').forEach(btn => btn.addEventListener('click', e => {
          e.stopPropagation(); sfx('cardflip');
          const v = btn.dataset.pickcid;
          S.equip[openSlot] = v === 'none' ? null : +v;
          RM.cardSlot = null;
          EB.save(); renderRoom();
        }));
      } else {
        pkEl.innerHTML = '';
      }
    }
  }

  /* ---------- 4. 製作房間彈窗（三窗翼式：左 遊戲模式 / 中 3 分頁 / 右 地圖情報） ---------- */
  const MK_CATS = [
    { key: 'bigmatch', name: '大亂鬥', sub: 'BIG MATCH', modes: ['ffa', 'lucky3', 'crystal', 'symbol'] },
    { key: 'quest',    name: '任務',   sub: 'QUEST',     modes: ['quest_dungeon', 'quest_forest', 'quest_volcano', 'surv', 'skel_surv'] },
    { key: 'enjoy',    name: '娛樂',   sub: 'ENJOY',     modes: ['soccer', 'hockey', 'snowball', 'dodgeball', 'race'] },
    { key: 'battle',   name: '對戰',   sub: 'BATTLE',    modes: ['team', 'duel', 'king', 'assault'] },
    { key: 'train',    name: '訓練',   sub: 'TRAINING',  modes: ['tower', 'tut'] },
  ];
  const CR = { tab: 'mode', modeView: 'cats', catGroup: 'bigmatch', pickedMode: false, mode: 'ffa', map: 'arena', size: 3, allies: true, diff: 'normal', title: '', _customTitle: false, questLv: 1, noPickups: false, noDebuff: false, hasPass: false, passTxt: '' };
  const openCreateRoom = EB.openCreateRoom = function openCreateRoom(fromRoom, slotNo = 10) {
    CR._slotNo = slotNo;
    if (fromRoom && EB.curRoom) {
      CR.mode = EB.curRoom.mode;
      const g = MK_CATS.find(c => c.modes.includes(CR.mode));
      CR.catGroup = g ? g.key : 'bigmatch';
      CR.map = EB.curRoom.map; CR.size = EB.curRoom.size || 3; CR.allies = EB.curRoom.allies !== false;
      CR.diff = EB.curRoom.diff || EB.S.diff;
      CR.title = EB.curRoom.title || `${MODES[CR.mode].name} 自訂房`;
      CR._customTitle = !!EB.curRoom.title;
      CR.questLv = EB.curRoom.questLv || 1;
      CR.noPickups = !!EB.curRoom.noPickups;
      CR.noDebuff = !!EB.curRoom.noDebuff;
      CR.pickedMode = true; CR.modeView = 'list'; CR.tab = 'mode';
    } else {
      CR.diff = (CH_MAP[EB.S.channel] || CHANNELS[0]).diff;
      CR._customTitle = false;
      CR.title = `${MODES[CR.mode].name} 自訂房`;
      CR.questLv = 1; CR.noPickups = false; CR.noDebuff = false;
      CR.tab = 'mode'; CR.modeView = 'cats'; CR.pickedMode = false;
    }
    renderCreateRoom();
    openOl('#olCreateRoom');
  };

  function renderCreateRoom() {
    const mdef = MODES[CR.mode] || MODES.ffa, curMp = MAPM[CR.map] || MAPS[0];
    const grp = MK_CATS.find(c => c.modes.includes(CR.mode)) || MK_CATS[0];
    $('#crTabs').innerHTML = [['mode', '模式選擇'], ['map', '選擇地圖'], ['settings', '遊戲設定']]
      .map(([k, n]) => `<button data-crtab="${k}" class="${CR.tab === k ? 'on' : ''}">${n}</button>`).join('');
    $$('#crTabs button').forEach(b => b.addEventListener('click', () => {
      sfx('click'); CR.tab = b.dataset.crtab; if (CR.tab !== 'mode') CR.pickedMode = true; renderCreateRoom();
    }));

    if ($('#crModeInfo')) {
      $('#crModeInfo').innerHTML = `
        <img class="eb-mk-wingimg" src="${EB.renderCategoryArt(grp.key)}" alt="">
        <h3>${escHTML(mdef.name)}</h3>
        <div><span class="eb-badge">${mdef.teamMode ? '組隊對抗' : '個人 / 協力'}</span> <span class="eb-badge">上限 ${mdef.maxSlots} 人</span></div>
        ${mdef.goal ? `<div>目標：<b>${mdef.goal}</b></div>` : ''}
        ${mdef.time ? `<div>限時：<b>${Math.round(mdef.time / 60 * 10) / 10} 分鐘</b></div>` : ''}
        <p>${escHTML(mdef.desc)}</p>`;
    }
    if ($('#crMapInfo')) {
      $('#crMapInfo').innerHTML = `
        <img class="eb-mk-wingimg" src="${EB.renderMapThumb(curMp)}" alt="">
        <h3>${escHTML(curMp.name)}</h3>
        ${curMp.gimmick ? `<div style="color:#8affd4;font-weight:700">${EB.ico('bolt')} ${escHTML(curMp.gimmick)}</div>` : ''}
        <p>${escHTML(curMp.desc || '')}</p>`;
    }

    let h = '';
    if (CR.tab === 'mode') {
      if (CR.modeView === 'cats') {
        h += `<div class="eb-mk-catgrid">${MK_CATS.slice(0, 4).map(c => `
          <button class="eb-mk-cattile" data-mkcat="${c.key}">
            <img src="${EB.renderCategoryArt(c.key)}" alt="">
            <span><b>${c.name}</b><small>${c.sub}</small></span>
          </button>`).join('')}</div>
          <button class="eb-mk-cattile wide" data-mkcat="train">
            <img src="${EB.renderCategoryArt('train')}" alt="">
            <span><b>訓練</b><small>TRAINING</small></span>
          </button>`;
      } else {
        const curGrp = MK_CATS.find(c => c.key === CR.catGroup) || MK_CATS[0];
        h += `<div class="eb-mk-bar"><button class="btn b2 eb-btn-xs" id="bCrCatBack">← 返回五大分類</button><b>${curGrp.name} (${curGrp.sub})</b></div>
          <div class="eb-mk-grid4">${curGrp.modes.map(mid => {
            const m = MODES[mid];
            const thumb = EB.renderMapThumb(MAPM[m.defMap] || MAPS[0]);
            return `<button class="eb-mk-tile ${CR.mode === mid ? 'on' : ''}" data-m="${mid}">
              <img src="${thumb}" alt=""><b>${m.name}</b>
            </button>`;
          }).join('')}</div>`;
      }
    } else if (CR.tab === 'map') {
      const maps = mdef.pickMap ? PVP_MAPS : [MAPM[mdef.defMap] || MAPS[0]];
      h += `<div class="eb-mk-bar"><b>${mdef.pickMap ? '選擇對戰地形（8 款經典地圖）' : `${mdef.name} 使用專用場地`}</b></div>
        <div class="eb-mk-grid4">${maps.map(mp => `<button class="eb-mk-tile ${CR.map === mp.id ? 'on' : ''}" data-mp="${mp.id}">
          <img src="${EB.renderMapThumb(mp)}" alt=""><b>${mp.name}</b>
        </button>`).join('')}</div>`;
    } else {
      h += `<div class="eb-mk-set">
        <div class="eb-mk-srow"><label for="crTitleIn">房間名稱</label><input id="crTitleIn" class="eb-inp" type="text" maxlength="24" value="${escHTML(CR.title)}" placeholder="輸入自訂房名…"></div>
        <div class="eb-mk-srow"><span>玩家人數</span><div class="eb-mk-icons">${[2, 4, 6, 8].map(n => {
          const ok = n <= mdef.maxSlots && (mdef.maxSlots > 2 || n === 2);
          const curN = mdef.teamMode ? ((CR.size || 3) * 2) : mdef.maxSlots;
          const act = ok && (mdef.teamMode ? curN === n : n === Math.min(mdef.maxSlots, CR.size * 2 || mdef.maxSlots));
          return `<button class="eb-mk-ibtn ${act ? 'on' : ''}" data-crsize="${n}" ${ok ? '' : 'disabled'}>${EB.ico('users')} ${n}</button>`;
        }).join('')}</div></div>
        <div class="eb-mk-srow"><span>道具設定</span><div class="eb-mk-icons">
          <button class="eb-mk-ibtn ${!CR.noPickups ? 'on' : ''}" data-crpick="1">${EB.ico('potion')} 道具</button>
          <button class="eb-mk-ibtn ${CR.noPickups ? 'on' : ''}" data-crpick="0">${EB.ico('ban')} 無道具</button>
          <small>${CR.noPickups ? 'NO ITEM' : 'ITEM ON'}</small>
        </div></div>
        <div class="eb-mk-srow"><span>團隊模式</span><div class="eb-mk-icons">
          <button class="eb-mk-ibtn ${mdef.teamMode || CR.mode === 'surv' || CR.mode.startsWith('quest_') ? (CR.allies ? 'on' : '') : ''}" data-crteam="1" ${mdef.teamMode || CR.mode === 'surv' || CR.mode.startsWith('quest_') ? '' : 'disabled'}>${EB.ico('shield')} 自動分隊</button>
          <button class="eb-mk-ibtn ${mdef.teamMode || CR.mode === 'surv' || CR.mode.startsWith('quest_') ? (!CR.allies ? 'on' : '') : ''}" data-crteam="0" ${mdef.teamMode || CR.mode === 'surv' || CR.mode.startsWith('quest_') ? '' : 'disabled'}>${EB.ico('sword')} 個人</button>
          <small>${mdef.teamMode ? 'TEAM ON' : 'NO TEAM'}</small>
        </div></div>
        <div class="eb-mk-srow"><span>減益效果</span><button class="eb-mk-chk ${!CR.noDebuff ? 'on' : ''}" data-crdeb="1">${!CR.noDebuff ? `${EB.ico('check')} 開啟異常狀態` : `${EB.ico('close')} 停用異常狀態`}</button></div>
        <div class="eb-mk-srow"><span>電腦難度</span>${segHTML('crdiff', [['easy', '易'], ['normal', '普通'], ['hard', '難']], CR.diff)}</div>
        ${CR.mode.startsWith('quest_') ? `<div class="eb-mk-srow"><span>任務等級</span>${segHTML('crqlv', [[1, 'Lv1'], [2, 'Lv2'], [3, 'Lv3'], [4, 'Lv4'], [5, 'Lv5']], CR.questLv || 1)}</div>` : ''}
        <div class="eb-mk-srow"><span>密碼</span><div class="eb-mk-icons">
          <button class="eb-mk-ibtn ${CR.hasPass ? 'on' : ''}" id="bCrPass">${EB.ico('key')} 鎖</button>
          <input id="crPassIn" class="eb-inp" type="password" maxlength="12" value="${escHTML(CR.passTxt)}" placeholder="選填" ${CR.hasPass ? '' : 'disabled'}>
        </div></div>
      </div>`;
    }
    $('#crMain').innerHTML = h;

    const cBtn = $('#bCrConfirm');
    if (cBtn) {
      cBtn.textContent = CR.pickedMode ? '建立' : '關閉';
      cBtn.className = CR.pickedMode ? 'btn' : 'btn b2';
    }

    $$('#crMain [data-mkcat]').forEach(b => b.addEventListener('click', () => {
      sfx('click'); CR.catGroup = b.dataset.mkcat; CR.modeView = 'list'; CR.pickedMode = true;
      const g = MK_CATS.find(x => x.key === CR.catGroup);
      if (g && g.modes.length && !g.modes.includes(CR.mode)) {
        CR.mode = g.modes[0]; CR.map = MODES[CR.mode].defMap;
        if (!CR._customTitle) CR.title = `${MODES[CR.mode].name} 自訂房`;
      }
      renderCreateRoom();
    }));
    if ($('#bCrCatBack')) $('#bCrCatBack').addEventListener('click', () => { sfx('click'); CR.modeView = 'cats'; renderCreateRoom(); });
    $$('#crMain [data-m]').forEach(b => b.addEventListener('click', () => {
      sfx('click'); CR.mode = b.dataset.m; CR.pickedMode = true;
      const md = MODES[CR.mode];
      CR.map = !md.pickMap ? md.defMap : (MAPM[CR.map] && MAPM[CR.map].special ? md.defMap : CR.map);
      if (!CR._customTitle) CR.title = `${md.name} 自訂房`;
      renderCreateRoom();
    }));
    $$('#crMain [data-mp]').forEach(b => b.addEventListener('click', () => { sfx('click'); CR.map = b.dataset.mp; CR.pickedMode = true; renderCreateRoom(); }));
    if ($('#crTitleIn')) $('#crTitleIn').addEventListener('input', e => { CR.title = e.target.value; CR._customTitle = true; });
    $$('#crMain [data-crsize]').forEach(b => b.addEventListener('click', () => { sfx('click'); CR.size = Math.max(1, Math.floor(+b.dataset.crsize / 2)); renderCreateRoom(); }));
    $$('#crMain [data-crpick]').forEach(b => b.addEventListener('click', () => { sfx('click'); CR.noPickups = b.dataset.crpick === '0'; renderCreateRoom(); }));
    $$('#crMain [data-crteam]').forEach(b => b.addEventListener('click', () => { sfx('click'); CR.allies = b.dataset.crteam === '1'; renderCreateRoom(); }));
    $$('#crMain [data-crdeb]').forEach(b => b.addEventListener('click', () => { sfx('click'); CR.noDebuff = !CR.noDebuff; renderCreateRoom(); }));
    $$('#crMain .seg button').forEach(b => b.addEventListener('click', () => {
      sfx('click'); const k = b.parentNode.dataset.seg;
      if (k === 'crdiff') CR.diff = b.dataset.v;
      if (k === 'crqlv') CR.questLv = +b.dataset.v;
      renderCreateRoom();
    }));
    if ($('#bCrPass')) $('#bCrPass').addEventListener('click', () => { sfx('click'); CR.hasPass = !CR.hasPass; renderCreateRoom(); });
    if ($('#crPassIn')) $('#crPassIn').addEventListener('input', e => { CR.passTxt = e.target.value; });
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
      sfx('click'); const k = btn.parentNode.dataset.seg;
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
      return `<button data-picksc="${sc.id}"><i>${EB.ico(sc.icon)}</i><b>${sc.name}（持有 ${cnt}）</b><small>${sc.desc}</small></button>`;
    }).join('')}</div>`;
    $$('#scrollPickBody [data-picksc]').forEach(b => b.addEventListener('click', () => {
      sfx('click'); S.scrollEquip[slotIdx] = b.dataset.picksc; EB.save();
      closeOl('#olScrollPick');
      if (activeScreen === 'scrRoom') renderRoom();
      if ($('#olCards').classList.contains('on')) renderCards();
    }));
    openOl('#olScrollPick');
  };

  /* ---------- 5. 角色選擇全幅舞台（#olChars：鈷藍掃描線＋4×3頭像格＋選擇主角色＋底部情報欄） ---------- */
  const CS = { sel: 'blaze', filt: 'all', showGrades: false };
  const renderChars = EB.renderChars = function renderChars() {
    const S = EB.S;
    if ($('#coinNChars')) $('#coinNChars').textContent = S.coins;
    $('#chFilter').innerHTML = [['all', '全部'], ['fire', '火'], ['water', '水'], ['wind', '風'], ['earth', '土']]
      .map(([k, n]) => `<button data-f="${k}" class="${CS.filt === k ? 'on' : ''}">${n}</button>`).join('');
    $$('#chFilter button').forEach(b => b.addEventListener('click', () => { sfx('click'); CS.filt = b.dataset.f; renderChars(); }));

    const list = CH.filter(c => CS.filt === 'all' || c.el === CS.filt);
    $('#cGrid').innerHTML = list.map(c => `<div class="cc ${c.id === CS.sel ? 'sel' : ''} ${S.unlocked.includes(c.id) ? '' : 'lock'}" data-id="${c.id}"><span class="elb e-${c.el}">${EL[c.el].name}</span><canvas width="110" height="110"></canvas>${S.unlocked.includes(c.id) ? '' : `<div class="lk">${EB.ico('lock')}</div>`}<b>${escHTML(chName(c))}</b></div>`).join('');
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
    EB.drawPortrait($('#cvCharDet'), c, palIdx, EB.NOW, null, { transparent: true, auraGlow: true });
    if ($('#chPalRow')) {
      $('#chPalRow').innerHTML = (c.palettes || []).map((p, i) => `<button class="eb-pal-dot ${i === palIdx ? 'on' : ''}" data-cpal="${i}" style="background:linear-gradient(135deg,${p.hair},${p.body})" title="${p.name}"></button>`).join('');
      $$('#chPalRow [data-cpal]').forEach(b => b.addEventListener('click', () => { sfx('click'); S.palettes[c.id] = +b.dataset.cpal; EB.save(); renderChars(); }));
    }

    if ($('#chSelectBtnWrap')) {
      $('#chSelectBtnWrap').innerHTML = own
        ? (S.ch === c.id ? '<button class="btn" disabled>目前主角色</button>' : '<button class="btn" id="bUse">選擇主角色</button>')
        : `<button class="btn" id="bBuy" ${S.coins < c.price ? 'disabled' : ''}>解鎖角色 ${EB.ico('coin')}${c.price}</button>`;
    }

    const beat = BEATS[c.el], beatBy = Object.keys(BEATS).find(k => BEATS[k] === c.el);
    $('#cDet').innerHTML = `
      <canvas id="cvCharMini" width="84" height="84"></canvas>
      <div class="eb-cs-binfo">
        <div class="eb-cs-bhead">${elBadge(c.el)} <b>${escHTML(chName(c))}</b> <span class="eb-role">${c.role}${c.hover ? '・浮空' : ''}</span> <small>剋 ${elBadge(beat)}(+25%) · 怕 ${elBadge(beatBy)}(+25%)</small></div>
        ${CS.showGrades ? gradesHTML(c) : `<div class="eb-cs-bdesc">${escHTML(c.bio)}<br><b>必殺技「${escHTML(c.sk.name)}」</b>：${escHTML(c.sk.desc)}</div>`}
      </div>
      <button class="eb-cs-tgl" id="bChDetToggle" title="切換詳細能力評級 / 介紹">${EB.ico(CS.showGrades ? 'up' : 'down')}</button>`;
    drawRoomThumbMini($('#cvCharMini'), c, palIdx);
    $('#bChDetToggle').addEventListener('click', () => { sfx('click'); CS.showGrades = !CS.showGrades; renderChars(); });

    const u = $('#bUse'); if (u) u.addEventListener('click', () => {
      sfx('coin'); S.ch = c.id; EB.save(); closeOl('#olChars'); refreshVisibleScreens();
    });
    const b = $('#bBuy'); if (b) b.addEventListener('click', () => {
      if (S.coins < c.price) return;
      S.coins -= c.price; S.unlocked.push(c.id); S.ch = c.id; EB.save(); sfx('win'); toast(`解鎖咗 ${chName(c)}！`); renderChars(); refreshVisibleScreens();
    });
  };

  /* ---------- 6. 我的卡片（雙聯視窗：左 裝扮 / 右 裝備＋精靈＋6×4 單擊裝備／頂槽單擊卸下） ---------- */
  const CV = EB.CV = { tab: 'eq', sel: null, filt: 'all', page: 0, busy: false, protect: false };
  function whiteChip(el, txt) { return `<span class="wc" style="--ec:${EL[el].c}"><i>${EL[el].name}</i>${txt}</span>`; }
  function cardHTML(c, extra = '') {
    const K = KIND[c.k], eq = EB.S.equip.includes(c.id);
    const sn = sk => sk ? (PASS[sk.id] ? PASS[sk.id][0] : FXD[sk.id][0]).replace(/ /g, '') : '';
    const sub = c.k === 'pet' ? '寵物' : sn(c.s1);
    return `<div class="bk ${c.gold ? 'gold' : ''} ${extra}" style="--ec:${EL[c.el].c}" data-cid="${c.id}">
      <div class="tp"><b>${EL[c.el].name}</b><b>${c.gold ? `金${c.gold}` : CAT_N[K.cat]}</b></div>
      <div class="ic">${cardImgHTML(c)}</div><div class="nm">${escHTML(EB.cardName(c))} Lv${c.lv}</div>
      <div class="pips">${Array.from({ length: CARD_MAX }, (_, i) => `<i class="${i < c.lv ? 'f' : ''}"></i>`).join('')}</div>
      ${sub ? `<div class="sb">${sub}</div>` : ''}${eq ? '<span class="eqm">裝備</span>' : ''}</div>`;
  }
  function cardInfo(c) {
    const ch = CHM[EB.S.ch], eq = EB.equipped();
    let extra = '';
    if (c.k !== 'pet') extra = `<br>技能1：${EB.skillText(c.s1, c)}<br>技能2：${EB.skillText(c.s2, c)}`;
    return `<b>${escHTML(EB.cardName(c))} Lv${c.lv}</b>${c.gold ? `　${EB.ico('star')} 金卡` : ''}<br>${EB.cardStats(c).join('<br>')}${extra}<br>${escHTML(chName(ch))} 發動率：<b>${EB.actRate(c, ch, eq)}%</b>`;
  }

  function renderMcAvatar() {
    const S = EB.S, ch = CHM[S.ch] || CH[0];
    if (!S.cosmetics) S.cosmetics = { owned: [], equip: { hat: null, cape: null, aura: null } };
    if ($('#cvMyCardChar')) EB.drawPortrait($('#cvMyCardChar'), ch, S.palettes[ch.id] || 0, EB.NOW, S.cosmetics.equip, { transparent: true });
    if ($('#mcCosSlots')) {
      $('#mcCosSlots').innerHTML = ['hat', 'cape', 'aura'].map(sl => {
        const cur = S.cosmetics.equip[sl] && COSM_M[S.cosmetics.equip[sl]];
        const cnt = S.cosmetics.owned.filter(id => COSM_M[id] && COSM_M[id].slot === sl).length;
        return `<button class="eb-mc-cosbtn" data-cyccos="${sl}" title="點擊輪換已持有外觀 (${cnt})">
          <i>${cur ? EB.ico(cur.ic) : EB.ico('sparkle', 'eb-i-dim')}</i><b>${COS_SLOT_N[sl]}</b><small>${cur ? cur.name : (cnt ? '點穿戴' : '未持有')}</small>
        </button>`;
      }).join('');
      $$('#mcCosSlots [data-cyccos]').forEach(b => b.addEventListener('click', () => {
        sfx('click'); const sl = b.dataset.cyccos;
        const pool = [null, ...S.cosmetics.owned.filter(id => COSM_M[id] && COSM_M[id].slot === sl)];
        const curIdx = pool.indexOf(S.cosmetics.equip[sl]);
        S.cosmetics.equip[sl] = pool[(curIdx + 1) % pool.length];
        EB.save(); renderMcAvatar(); refreshVisibleScreens();
      }));
    }
  }

  const renderCards = EB.renderCards = function renderCards() {
    const S = EB.S, ch = CHM[S.ch];
    $('#coinN2').textContent = S.coins; $('#coinN3').textContent = S.coins;
    $$('#cTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === CV.tab));
    renderMcAvatar();
    if (CV.sel != null && !S.cards.some(c => c.id === CV.sel)) CV.sel = null;

    let h = '';
    if (CV.tab === 'eq') {
      const eq = EB.equipped();
      // 上排左：4 個裝備卡槽（魔/武/防/寵，點已裝備槽直接卸下）＋ 上排右：4 屬性精靈計數 ＋ 合成按鈕
      h += `<div class="eb-mc-top">
        <div class="eb-mc-eqwrap">
          <div class="eb-mc-sttl">裝備</div>
          <div class="eb-mc-eqslots">${UI_SLOT_ORDER.map(slotIdx => {
            const c = eq[slotIdx], rate = c ? `${EB.actRate(c, ch, eq)}%` : '×';
            return `<button class="eb-mc-eqslot ${c ? 'on' : ''}" data-unslot="${slotIdx}" title="${c ? '點擊卸下 ' + EB.cardName(c) : UI_SLOT_LBL[slotIdx] + ' 空槽'}">
              ${c ? cardImgHTML(c) : `<span>${UI_SLOT_LBL[slotIdx].slice(0, 1)}</span>`}
              <small>${rate}</small>
            </button>`;
          }).join('')}</div>
        </div>
        <div class="eb-mc-spwrap">
          <div class="eb-mc-sttl">精靈卡片</div>
          <div class="eb-mc-sprow">
            ${['water', 'fire', 'earth', 'wind'].map(e => `<div class="eb-sp-cell el-${e}" title="${EL[e].name}精靈白卡：${S.white[e] || 0} 張"><i>${EL[e].name}</i><b>${S.white[e] || 0}</b></div>`).join('')}
            <button class="btn b2 eb-btn-xs" data-act="fuse" title="開啟合成工坊">${EB.ico('sparkle')} 合成</button>
          </div>
        </div>
      </div>`;

      // 中段篩選膠囊
      h += `<div class="eb-mc-filtrow"><div class="seg cfilter eb-seg-sm">${[['all', '全部'], ['wpn', '武器'], ['arm', '防具'], ['mag', '魔法'], ['pet', '寵物']].map(([k, n]) => `<button data-f="${k}" class="${CV.filt === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>`;

      // 中段 6×4 = 24 格卡片格（空位顯示華麗卡背，點擊未裝備卡直接裝備）
      if (CV.page >= S.invPages) {
        h += `<div class="cbon" style="padding:28px 10px">呢頁擴充欄仲未解鎖（現有容量 ${EB.invCapacity()} / 84 格）<br><button class="btn" id="bUnlockPage" style="margin-top:10px" ${S.coins < 250 ? 'disabled' : ''}>解鎖多 21 格 ${EB.ico('coin')}250</button></div>`;
      } else {
        const list = S.cards.filter(c => CV.filt === 'all' || KIND[c.k].cat === CV.filt)
          .sort((a, b) => (b.gold ? 1 : 0) - (a.gold ? 1 : 0) || b.lv - a.lv || KINDS.indexOf(a.k) - KINDS.indexOf(b.k));
        const pageSlice = list.slice(CV.page * 21, (CV.page + 1) * 21);
        const backUrl = EB.renderCardBackArt ? EB.renderCardBackArt() : '';
        const cells = [];
        for (let i = 0; i < 24; i++) {
          const c = pageSlice[i];
          if (c) cells.push(cardHTML(c, c.id === CV.sel ? 'sel' : ''));
          else cells.push(`<div class="eb-mc-back" style="background-image:url('${backUrl}')"></div>`);
        }
        h += `<div class="eb-mc-grid">${cells.join('')}</div>`;
      }

      const sel = S.cards.find(c => c.id === CV.sel);
      if (sel) {
        const on = S.equip.includes(sel.id);
        h += `<div class="eb-mc-selbar">
          <span><b>${escHTML(EB.cardName(sel))} Lv${sel.lv}</b>${sel.k !== 'pet' ? ` · ${EB.skillText(sel.s1, sel)}` : ''}</span>
          <div class="eb-mc-selacts">
            <button class="btn eb-btn-xs" data-act="eq">${on ? '卸下' : '裝備'}</button>
            <button class="btn b2 eb-btn-xs" data-act="fuse">合成</button>
            <button class="btn b3 eb-btn-xs" data-act="break" ${on ? 'disabled' : ''}>分解 +${sel.lv}</button>
          </div>
        </div>`;
      }

      h += `<div class="eb-mc-foot">
        <div class="eb-mc-slotcap"><small>SLOT</small><b>${S.cards.length}/${EB.invCapacity()}</b></div>
        <div class="eb-mc-pgtabs">${['基本', '擴充欄 1', '擴充欄 2', '擴充欄 3'].map((nm, i) => `<button data-pg="${i}" class="${CV.page === i ? 'on' : ''}">${i < S.invPages ? nm : `${EB.ico('lock')} ${nm}`}</button>`).join('')}</div>
      </div>`;
    } else if (CV.tab === 'fuse') {
      const whites = `<div class="wrow">${EL_IDS.map(e => whiteChip(e, '白卡 ' + (S.white[e] || 0))).join('')}</div>`;
      h += `<div class="eb-mc-subhdr"><button class="btn b2 eb-btn-xs" data-act="backeq">← 返回卡片格</button><b>${EB.ico('sparkle')} 合成工坊</b></div>` + whites;
      const sel = S.cards.find(c => c.id === CV.sel);
      if (!sel) {
        h += `<div class="cbon">揀一張卡進行升級、洗技能或者金卡充能</div><div class="inv">${S.cards.map(c => cardHTML(c)).join('')}</div>`;
      } else {
        const fc = EB.fuseCost(sel), w = S.white[sel.el] || 0, maxed = sel.lv >= CARD_MAX;
        const canL = !maxed && w >= fc.white && S.coins >= fc.coins;
        const canS = sel.k !== 'pet' && w >= SKILL_COST.white && S.coins >= SKILL_COST.coins;
        const prot = S.buffs.synthProtect || 0;
        h += `<div class="cdet2" id="fuseCard">${cardHTML(sel)}<div class="tx">${cardInfo(sel)}<div class="bt"><button class="btn b2 eb-btn-xs" data-act="pick">換第張卡</button></div></div></div>
        <div class="fz">
          <div class="op"><div class="tx"><b>等級合成</b>　Lv${sel.lv} → Lv${sel.lv + 1}<br>${maxed ? '已經最高級' : `要 ${whiteChip(sel.el, '白卡 ×' + fc.white)} ${EB.ico('coin')}${fc.coins} · 成功率 <b>${EB.fuseRate(sel)}%</b><br>${prot > 0 ? `<button class="btn b2 eb-btn-xs" data-act="togprot">${CV.protect ? `${EB.ico('check')} 已開保護符` : `${EB.ico('shield')} 用合成保護符`}</button>（剩 ${prot}）` : '失敗會隨機換走技能，材料唔退'}`}</div><button class="btn" data-act="lv" ${canL ? '' : 'disabled'}>升級</button></div>`;
        if (sel.k !== 'pet') {
          h += `<div class="op"><div class="tx"><b>技能合成</b>　更換指定技能格（100% 成功）<br>要 ${whiteChip(sel.el, '白卡 ×' + SKILL_COST.white)} ${EB.ico('coin')}${SKILL_COST.coins}</div><div style="display:flex;flex-direction:column;gap:6px"><button class="btn eb-btn-xs" data-act="sk1" ${canS ? '' : 'disabled'}>技能1</button><button class="btn eb-btn-xs" data-act="sk2" ${canS && sel.s2 ? '' : 'disabled'}>技能2</button></div></div>`;
          h += `<div class="op"><div class="tx"><b>精密技能合成卡</b>（消耗持有卡免費重抽，商店可購）<div class="eb-synth-grid">${SYNTH_CARDS.map(sc => {
            const cnt = (S.synthCards && S.synthCards[sc.id]) || 0;
            const ok = cnt > 0 && (sc.id === 'free_all' || (['free_s1', 'reroll_s1_val'].includes(sc.id) && sel.s1) || (['free_s2', 'reroll_s2_val', 'reroll_s2_rate'].includes(sc.id) && sel.s2 && (sc.id !== 'reroll_s2_rate' || FXD[sel.s2.id])));
            return `<button class="eb-synth-btn" data-usesynth="${sc.id}" ${ok ? '' : 'disabled'}><i>${EB.ico(sc.icon)}</i><div><b>${sc.name}（×${cnt}）</b><span>${sc.desc}</span></div></button>`;
          }).join('')}</div></div></div>`;
        }
        h += `<div class="op"><div class="tx"><b>黃金充能</b>　將卡片變成 15 場金卡（發動率+10%・合成率×2）<br>需要 ${EB.ico('coin')}380</div><button class="btn" data-act="gold" ${sel.gold >= GOLD_GAMES || S.coins < 380 ? 'disabled' : ''}>充能</button></div></div>`;
      }
    } else {
      h += `<div class="eb-mc-subhdr"><button class="btn b2 eb-btn-xs" data-act="backeq">← 返回卡片格</button><b>${EB.ico('scroll')} 戰術卷軸配置</b></div>`;
      h += `<div class="cbon">配置對戰中按 <b>Q / W / E</b> 使用嘅三格戰術卷軸（商店可補貨）</div>`;
      h += `<div class="shop">${S.scrollEquip.map((sid, i) => {
        const sc = SCROLLM[sid];
        return `<button data-setsc="${i}"><i>${EB.ico(sc ? sc.icon : 'question')}</i><b>快捷鍵 ${['Q', 'W', 'E'][i]}：${sc ? sc.name : '空'}</b><small>持有 ${S.scrolls[sid] || 0} 個 · 點更換</small></button>`;
      }).join('')}</div>`;
    }

    $('#cBody').innerHTML = h;
    const tip = $('#mcTip');
    $$('#cBody [data-cid]').forEach(d => {
      d.addEventListener('click', () => {
        sfx('cardflip');
        const cid = +d.dataset.cid, c = S.cards.find(x => x.id === cid);
        CV.sel = cid;
        if (CV.tab === 'eq' && c) {
          const idx = CATS.indexOf(KIND[c.k].cat);
          S.equip[idx] = c.id; // 單擊卡片格直接裝備（對照原作「我的卡片」）
          EB.save();
          refreshVisibleScreens();
        }
        renderCards();
      });
      d.addEventListener('mouseenter', e => {
        const c = S.cards.find(x => x.id === +d.dataset.cid);
        if (!c || !tip) return;
        tip.textContent = `${EB.cardName(c)} · 等級 ${c.lv}`;
        const r = d.getBoundingClientRect();
        tip.style.left = Math.round(r.left + r.width / 2) + 'px';
        tip.style.top = Math.round(r.top - 8) + 'px';
        tip.classList.add('on');
      });
      d.addEventListener('mouseleave', () => { if (tip) tip.classList.remove('on'); });
    });
    $$('#cBody [data-unslot]').forEach(b => b.addEventListener('click', () => {
      const slotIdx = +b.dataset.unslot;
      if (S.equip[slotIdx] == null) return;
      sfx('click'); S.equip[slotIdx] = null; EB.save(); renderCards(); refreshVisibleScreens();
    }));
    $$('#cBody .cfilter button').forEach(b => b.addEventListener('click', () => { sfx('click'); CV.filt = b.dataset.f; CV.page = 0; renderCards(); }));
    $$('#cBody [data-pg]').forEach(b => b.addEventListener('click', () => { sfx('click'); CV.page = +b.dataset.pg; renderCards(); }));
    $$('#cBody [data-act]').forEach(b => b.addEventListener('click', () => cardAct(b.dataset.act)));
    $$('#cBody [data-usesynth]').forEach(b => b.addEventListener('click', () => useSynthCard(b.dataset.usesynth)));
    $$('#cBody [data-setsc]').forEach(b => b.addEventListener('click', () => { sfx('click'); EB.openScrollPick(+b.dataset.setsc); }));
    const upg = $('#bUnlockPage');
    if (upg) upg.addEventListener('click', () => {
      if (S.coins < 250 || S.invPages >= 4) return;
      S.coins -= 250; S.invPages++; EB.save(); sfx('coin'); toast('倉庫容量擴充 +21 格！'); renderCards(); refreshVisibleScreens();
    });
  };

  function cardAct(a) {
    if (a === 'backeq') { sfx('click'); CV.tab = 'eq'; renderCards(); return; }
    if (a === 'fuse') { sfx('click'); CV.tab = 'fuse'; renderCards(); return; }
    const S = EB.S, c = S.cards.find(x => x.id === CV.sel); if (!c || CV.busy) return;
    const i = CATS.indexOf(KIND[c.k].cat);
    if (a === 'eq') { sfx('click'); S.equip[i] = S.equip[i] === c.id ? null : c.id; EB.save(); renderCards(); refreshVisibleScreens(); return; }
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
        S.buffs.synthProtect--; if (S.buffs.synthProtect <= 0) CV.protect = false;
        msg = '合成失敗，但保護符保住原有技能！';
      } else if (c.k !== 'pet') {
        const slot = c.s2 && Math.random() < 0.5 ? 2 : 1, key = 's' + slot;
        c[key] = EB.rollSkill(c, slot, c[key] && c[key].id);
        msg = `失敗…技能${slot}變咗「${EB.skillText(c[key], c)}」`;
      } else msg = '寵物強化失敗，再接再厲！';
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
    if (sid === 'free_all') { c.s1 = EB.rollSkill(c, 1); c.s2 = EB.rollSkill(c, 2); msg = `雙技重置：${EB.skillText(c.s1, c)} / ${EB.skillText(c.s2, c)}`; }
    else if (sid === 'free_s1') { c.s1 = EB.rollSkill(c, 1, c.s1 && c.s1.id); msg = `技能1：${EB.skillText(c.s1, c)}`; }
    else if (sid === 'free_s2') { if (!c.s2) return; c.s2 = EB.rollSkill(c, 2, c.s2 && c.s2.id); msg = `技能2：${EB.skillText(c.s2, c)}`; }
    else if (sid === 'reroll_s1_val') { if (!EB.rerollSkillVal(c, 1)) return; msg = `技能1 強度重抽：${EB.skillText(c.s1, c)}`; }
    else if (sid === 'reroll_s2_val') { if (!EB.rerollSkillVal(c, 2)) return; msg = `技能2 強度重抽：${EB.skillText(c.s2, c)}`; }
    else if (sid === 'reroll_s2_rate') { if (!EB.rerollSkillRate(c, 2)) return; msg = `技能2 發動率：${EB.skillText(c.s2, c)}`; }
    else return;
    S.synthCards[sid]--; EB.save(); fuseShow(true, msg);
  }
  function fuseShow(ok, msg) {
    CV.busy = true;
    const el = $('#fuseCard .bk');
    if (el) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08) rotate(-3deg)' }, { transform: 'scale(1.08) rotate(3deg)' }, { transform: 'scale(1)', filter: 'brightness(2.2)' }], { duration: 680, easing: 'ease-in-out' });
    sfx('skill');
    setTimeout(() => { CV.busy = false; sfx(ok ? 'win' : 'lose'); toast(msg, 2200); renderCards(); const n = $('#fuseCard .bk'); if (n) n.classList.add('flip'); }, 700);
  }

  /* ---------- 7. 卡片商店（5×2 金光展示台 ＋ 單擊選取 ＋ 查看詳情 CARD INFO ＋ 購買） ---------- */
  const SH = { tab: 'black', elFilt: 'fire', cosFilt: 'all', page: 0, selIdx: 0 };
  const SHOP_TABS = [['guide', '指南'], ['gold', '金卡'], ['silver', '銀卡'], ['black', '黑卡'], ['pet', '寵物卡'], ['scroll', '卷軸/白卡'], ['cosmetic', '形象']];

  function shopItemsForTab() {
    const S = EB.S;
    if (SH.tab === 'black' || SH.tab === 'gold') {
      const isG = SH.tab === 'gold', el = SH.elFilt || 'fire', mul = isG ? 3 : 1;
      const list = SHOP_BLACK_ORDER.map(k => ({
        kind: 'card', k, el, gold: isG ? GOLD_GAMES : 0,
        name: `${EL[el].name}${KIND[k].name}`,
        price: (KIND_BASE_PRICE[k] || 180) * mul,
        badge: isG ? '金卡Lv1' : '等級1',
        desc: `${EL[el].name}屬性${KIND[k].name}${isG ? '金卡（15 場雙被動 +10% 發動）' : '黑卡（永久裝備，可升級至 Lv9）'}。`,
        imgHTML: cardImgHTML({ el, k, gold: isG ? GOLD_GAMES : 0 }, 'ic-img'),
      }));
      list.push({
        kind: 'white', el, name: `${EL[el].name}白卡 ×3`, price: 90, badge: '白卡 ×3',
        desc: `3 張${EL[el].name}元素精靈白卡，合成必備素材。`,
        imgHTML: `<span class="eb-sh-white el-${el}">${EL[el].name}<i>×3</i></span>`,
      });
      return list;
    }
    if (SH.tab === 'pet') {
      return PETS.map(p => ({
        kind: 'pet', petId: p.id, el: p.el, name: petName(p), price: p.price, badge: `${EL[p.el].name}寵`,
        desc: p.desc, imgHTML: cardImgHTML({ k: 'pet', petId: p.id }, 'ic-img'),
      }));
    }
    if (SH.tab === 'silver') {
      return [
        ...SILVER.map(sv => ({
          kind: 'silver', svId: sv.id, name: sv.name, price: sv.price, badge: '功能',
          desc: sv.id === 'inv_expand' && S.invPages >= 4 ? '倉庫已達 84 格上限' : sv.desc,
          imgHTML: `<i>${EB.ico(sv.icon)}</i>`, disabled: sv.id === 'inv_expand' && S.invPages >= 4,
        })),
        ...SYNTH_CARDS.map(sc => ({
          kind: 'synth', scId: sc.id, name: `${sc.name}`, price: sc.price,
          badge: `持有 ${(S.synthCards && S.synthCards[sc.id]) || 0}`, desc: sc.desc, imgHTML: `<i>${EB.ico(sc.icon)}</i>`,
        })),
      ];
    }
    if (SH.tab === 'scroll') {
      return [
        ...SCROLLS.map(sc => ({
          kind: 'scroll', scId: sc.id, name: sc.name, price: sc.price,
          badge: `持有 ${S.scrolls[sc.id] || 0}`, desc: sc.desc, imgHTML: `<i>${EB.ico(sc.icon)}</i>`,
        })),
        { kind: 'white', el: 'any', name: '隨機白卡 ×3', price: 80, badge: '白卡 ×3', desc: '隨機抽出 3 張元素白卡（每日登入亦會送 3 張）。', imgHTML: `<i>${EB.ico('whitecard')}</i>` },
        ...EL_IDS.map(el => ({
          kind: 'white', el, name: `${EL[el].name}白卡 ×3`, price: 90, badge: '指定白卡', desc: `指定屬性${EL[el].name}精靈合成白卡 3 張。`,
          imgHTML: `<span class="eb-sh-white el-${el}">${EL[el].name}<i>×3</i></span>`,
        })),
      ];
    }
    if (SH.tab === 'cosmetic') {
      return COSMETICS.filter(c => SH.cosFilt === 'all' || c.slot === SH.cosFilt).map(c => {
        const own = S.cosmetics && S.cosmetics.owned.includes(c.id);
        return {
          kind: 'cos', cosId: c.id, slot: c.slot, name: c.name, price: c.price,
          badge: own ? (S.cosmetics.equip[c.slot] === c.id ? '已裝備' : '已擁有') : COS_SLOT_N[c.slot],
          desc: `${COS_SLOT_N[c.slot]}外觀：${c.desc}`, imgHTML: `<i>${EB.ico(c.ic)}</i>`,
        };
      });
    }
    return [];
  }

  function buyShopItem(it) {
    const S = EB.S;
    if (!it) return false;
    if (it.kind === 'cos') {
      const c = COSM_M[it.cosId]; if (!c) return false;
      const own = S.cosmetics.owned.includes(c.id);
      if (own) {
        S.cosmetics.equip[c.slot] = S.cosmetics.equip[c.slot] === c.id ? null : c.id;
        EB.save(); sfx('click'); toast(S.cosmetics.equip[c.slot] === c.id ? `已穿戴 ${c.name}` : `已卸下 ${c.name}`);
      } else {
        if (S.coins < c.price) { toast('金幣唔夠！'); return false; }
        S.coins -= c.price; S.cosmetics.owned.push(c.id); S.cosmetics.equip[c.slot] = c.id;
        EB.save(); sfx('win'); toast('購買成功！');
      }
      renderShop(); refreshVisibleScreens(); return true;
    }
    if (S.coins < it.price) { sfx('lose'); toast('金幣唔夠！'); return false; }
    if (it.kind === 'card' || it.kind === 'pet') {
      if (S.cards.length >= EB.invCapacity()) { toast(`倉庫已滿（${EB.invCapacity()} 格），請先分解或擴充！`); return false; }
      S.coins -= it.price;
      const card = it.kind === 'pet'
        ? EB.newPetCard({ petId: it.petId })
        : EB.newCard({ el: it.el, k: it.k, gold: it.gold || 0 });
      S.cards.push(card); CV.sel = card.id;
      if (it.kind === 'pet' && S.equip[3] == null) S.equip[3] = card.id;
      EB.save(); sfx(it.kind === 'pet' ? 'pet' : 'win');
      toast(`購買成功！獲得 ${EB.cardName(card)}`);
    } else if (it.kind === 'white') {
      S.coins -= it.price;
      const got = it.el === 'any' ? [pick(EL_IDS), pick(EL_IDS), pick(EL_IDS)] : [it.el, it.el, it.el];
      got.forEach(e => EB.addWhite(e, 1));
      EB.save(); sfx('coin'); toast('購買成功！獲得白卡：' + got.map(e => EL[e].name).join('、'));
    } else if (it.kind === 'silver') {
      S.coins -= it.price;
      if (it.svId === 'super_silver') S.buffs.superSilver = (S.buffs.superSilver || 0) + 3;
      else if (it.svId === 'master_card') S.buffs.masterCard = (S.buffs.masterCard || 0) + 5;
      else if (it.svId === 'char_ticket') {
        const locked = CH.filter(c => !S.unlocked.includes(c.id));
        if (locked.length) S.unlocked.push(pick(locked).id); else S.coins += 180;
      } else if (it.svId === 'gold_charge') {
        const tg = S.cards.find(c => c.id === CV.sel) || S.cards.find(c => !c.gold);
        if (tg) tg.gold = GOLD_GAMES; else S.coins += it.price;
      } else if (it.svId === 'inv_expand') S.invPages = Math.min(4, (S.invPages || 1) + 1);
      else if (it.svId === 'double_reward') S.buffs.doubleMatch = (S.buffs.doubleMatch || 0) + 5;
      else if (it.svId === 'synth_protect') S.buffs.synthProtect = (S.buffs.synthProtect || 0) + 1;
      EB.save(); sfx('win'); toast(`購買成功！${it.name}`);
    } else if (it.kind === 'synth') {
      S.coins -= it.price; S.synthCards[it.scId] = (S.synthCards[it.scId] || 0) + 1;
      EB.save(); sfx('coin'); toast(`購買成功！${it.name}`);
    } else if (it.kind === 'scroll') {
      S.coins -= it.price; S.scrolls[it.scId] = (S.scrolls[it.scId] || 0) + 1;
      EB.save(); sfx('coin'); toast(`購買成功！${it.name}`);
    }
    renderShop(); refreshVisibleScreens(); return true;
  }

  let curInfoItem = null;
  function openCardInfo(it) {
    if (!it) return;
    curInfoItem = it;
    const S = EB.S;
    let body = `<div class="eb-ci-top"><div class="eb-sh-led small"><span>GOLD</span><b>${S.coins}</b></div></div>`;
    if (it.kind === 'card') {
      const sample = EB.newCard({ el: it.el, k: it.k, gold: it.gold || 0 }); sample.id = 0;
      const stats = EB.cardStats(sample), fc = EB.fuseCost(sample);
      body += `<div class="eb-ci-main">
        <div class="eb-ci-pv">${it.imgHTML}<span>等級 1</span></div>
        <table class="eb-ci-tbl">
          <tr><td>名稱</td><td>${it.gold ? '金' : '黑'} - 等級 1 ${escHTML(it.name)}</td></tr>
          <tr><td>屬性</td><td>${EL[it.el].name}</td></tr>
          <tr><td>限制頻道</td><td>新手或更高</td></tr>
          <tr><td>黃金力量</td><td>${it.gold ? '15 場' : '0 天'}</td></tr>
          <tr><td>價格</td><td><b>${it.price} 金幣</b></td></tr>
        </table>
      </div>
      <div class="eb-ci-sec"><b>${EB.ico('book')} 基本特性</b><p>${escHTML(it.desc)}</p></div>
      <div class="eb-ci-sec"><b>${EB.ico('chart')} 詳細數值</b><p>${stats.map((s, i) => `${i + 1}. ${escHTML(s)}`).join('<br>')}<br>5. 技能1：${escHTML(EB.skillText(sample.s1, sample))}${sample.s2 ? '<br>6. 技能2：' + escHTML(EB.skillText(sample.s2, sample)) : ''}</p></div>
      <div class="eb-ci-sec"><b>${EB.ico('sparkle')} 合成條件（下一級）</b><p>升級：${fc.white} 個${EL[it.el].name}精靈，${fc.coins} 金幣<br>技能升級：${SKILL_COST.white} 個${EL[it.el].name}精靈，${SKILL_COST.coins} 金幣</p></div>`;
    } else {
      body += `<div class="eb-ci-main">
        <div class="eb-ci-pv">${it.imgHTML}<span>${escHTML(it.badge)}</span></div>
        <table class="eb-ci-tbl">
          <tr><td>名稱</td><td>${escHTML(it.name)}</td></tr>
          <tr><td>類型</td><td>${escHTML(it.kind === 'pet' ? '寵物卡' : it.kind === 'cos' ? '形象飾品' : '商城道具')}</td></tr>
          <tr><td>價格</td><td><b>${it.kind === 'cos' && S.cosmetics.owned.includes(it.cosId) ? '已擁有（點穿戴／卸下）' : it.price + ' 金幣'}</b></td></tr>
        </table>
      </div>
      <div class="eb-ci-sec"><b>${EB.ico('book')} 商品說明</b><p>${escHTML(it.desc)}</p></div>`;
    }
    $('#ciBody').innerHTML = body;
    const buyBtn = $('#bCiBuy');
    if (buyBtn) {
      const ownCos = it.kind === 'cos' && S.cosmetics.owned.includes(it.cosId);
      buyBtn.textContent = ownCos ? (S.cosmetics.equip[it.slot] === it.cosId ? '卸下外觀' : '穿戴外觀') : '購買';
      buyBtn.disabled = !ownCos && (it.disabled || S.coins < it.price);
    }
    openOl('#olCardInfo');
  }

  const renderShop = EB.renderShop = function renderShop() {
    const S = EB.S;
    if (!S.cosmetics) S.cosmetics = { owned: [], equip: { hat: null, cape: null, aura: null } };
    $('#coinN3').textContent = S.coins;
    if ($('#shOwnedN')) $('#shOwnedN').textContent = S.cards.length;

    $('#shTabs').innerHTML = SHOP_TABS.map(([k, n]) => `<button data-sh="${k}" class="${SH.tab === k ? 'on' : ''}">${n}</button>`).join('');
    $$('#shTabs button').forEach(b => b.addEventListener('click', () => {
      sfx('click'); SH.tab = b.dataset.sh; SH.page = 0; SH.selIdx = 0; renderShop();
    }));

    const sub = $('#shSubTabs');
    if (sub) {
      if (SH.tab === 'black' || SH.tab === 'gold') {
        sub.innerHTML = [['earth', '土'], ['wind', '風'], ['water', '水'], ['fire', '火']]
          .map(([k, n]) => `<button data-shel="${k}" class="el-${k} ${SH.elFilt === k ? 'on' : ''}">${n}</button>`).join('');
        $$('#shSubTabs [data-shel]').forEach(b => b.addEventListener('click', () => { sfx('click'); SH.elFilt = b.dataset.shel; SH.page = 0; SH.selIdx = 0; renderShop(); }));
      } else if (SH.tab === 'cosmetic') {
        sub.innerHTML = [['all', '全部'], ['hat', '頭飾'], ['cape', '披風'], ['aura', '光環']]
          .map(([k, n]) => `<button data-scos="${k}" class="${SH.cosFilt === k ? 'on' : ''}">${n}</button>`).join('');
        $$('#shSubTabs [data-scos]').forEach(b => b.addEventListener('click', () => { sfx('click'); SH.cosFilt = b.dataset.scos; SH.page = 0; SH.selIdx = 0; renderShop(); }));
      } else {
        sub.innerHTML = `<span class="eb-sh-subtxt">${SH.tab === 'guide' ? '卡片與強化全指南' : SH.tab === 'pet' ? '16 款元素精靈寵物（可領養帶入戰場）' : '點擊任一卡片揀選並「查看詳情」'}</span>`;
      }
    }

    const body = $('#shBody');
    if (SH.tab === 'guide') {
      body.classList.remove('is-stage');
      body.innerHTML = `<div class="eb-guide-grid">
        <div class="eb-guide-card"><b>${EB.ico('card')} 黑卡 vs ${EB.ico('star')} 金卡</b>黑卡永久可用並可升級至 Lv9；金卡有效 15 場對戰，內建雙被動技能及 +10% 發動率，到期安全退回黑卡。</div>
        <div class="eb-guide-card"><b>${EB.ico('sparkle')} 合成工坊與保護符</b>消耗對應屬性元素白卡可提升卡片等級，配合「合成保護符」保證失敗唔降級；「精密合成卡」可重抽指定技能。</div>
        <div class="eb-guide-card"><b>${EB.ico('crystal')} 場地精靈與白卡</b>對戰期間地圖會出現元素精靈，觸碰或派寵物自動拾取可補 MP/BP 並於完場送白卡。</div>
        <div class="eb-guide-card"><b>${EB.ico('crown')} 形象飾品（純外觀）</b>分為「頭飾」「披風」「光環」三個部位，金幣購買一次永久持有並喺戰鬥內實時顯示。</div>
      </div>`;
      return;
    }

    body.classList.add('is-stage');
    const items = shopItemsForTab();
    const totalPages = Math.max(1, Math.ceil(items.length / 10));
    SH.page = clamp(SH.page, 0, totalPages - 1);
    const slice = items.slice(SH.page * 10, (SH.page + 1) * 10);
    if (SH.selIdx >= slice.length) SH.selIdx = 0;
    const cur = slice[SH.selIdx] || slice[0];

    body.innerHTML = `<div class="eb-sh-grid">${slice.map((it, i) => `
      <button class="eb-sh-card ${i === SH.selIdx ? 'on' : ''}" data-sidx="${i}">
        <div class="eb-sh-cimg">${it.imgHTML}</div>
        <div class="eb-sh-clv">${escHTML(it.badge)}</div>
        <div class="eb-sh-cprice"><i class="eb-sh-coin">C</i>${it.price}</div>
      </button>`).join('')}</div>
      <div class="eb-sh-info">
        <button class="btn b2 eb-sh-detbtn" id="bShDetail" ${cur ? '' : 'disabled'}>查看詳情</button>
        <div class="eb-sh-blurb">${cur ? `<b>${escHTML(cur.name)}</b>　${escHTML(cur.desc)}` : ''}</div>
      </div>`;

    $$('#shBody [data-sidx]').forEach(b => {
      b.addEventListener('click', () => { sfx('click'); SH.selIdx = +b.dataset.sidx; renderShop(); });
      b.addEventListener('dblclick', () => { sfx('click'); openCardInfo(slice[+b.dataset.sidx]); });
    });
    if ($('#bShDetail') && cur) $('#bShDetail').addEventListener('click', () => { sfx('click'); openCardInfo(cur); });
    if ($('#bShPrev')) { $('#bShPrev').disabled = SH.page <= 0; $('#bShPrev').onclick = () => { if (SH.page > 0) { sfx('click'); SH.page--; SH.selIdx = 0; renderShop(); } }; }
    if ($('#bShNext')) { $('#bShNext').disabled = SH.page >= totalPages - 1; $('#bShNext').onclick = () => { if (SH.page < totalPages - 1) { sfx('click'); SH.page++; SH.selIdx = 0; renderShop(); } }; }
  };

  /* ---------- 重播、設定、階級、幫助、自訂資源包、骷髏升級 ---------- */
  const renderReplays = EB.renderReplays = async function renderReplays() {
    $('#repList').innerHTML = '<div style="text-align:center;padding:18px;color:var(--ink2)">載入中…</div>';
    const list = await EB.REPLAY_DB.list();
    const tb = `<div class="eb-rep-toolbar"><span style="font-size:13px;color:var(--ink2)">最多自動保存最近 10 場 · 支援 JSON 分享備份</span><button class="btn b2 eb-btn-xs" id="bRepImp">${EB.ico('save')} 匯入 JSON</button></div>`;
    if (!list.length) $('#repList').innerHTML = tb + '<div style="text-align:center;padding:24px;color:var(--ink2)">暫未有對戰重播。打完任何對戰後會自動保存喺本機。</div>';
    else {
      $('#repList').innerHTML = tb + list.map(r => {
        const dt = new Date(r.at), tstr = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        return `<div class="eb-reprow"><div class="eb-rep-meta"><b>${escHTML(r.title)} ${r.win ? EB.ico('trophy') : ''}</b><small>${tstr} · 時長 ${r.dur} 秒</small></div>
          <button class="btn eb-btn-xs" data-watch="${r.id}">${EB.ico('play')} 觀看</button><button class="btn b2 eb-btn-xs" data-rex="${r.id}">${EB.ico('save')} 匯出</button><button class="btn b3 eb-btn-xs" data-rdel="${r.id}">刪</button></div>`;
      }).join('');
      $$('#repList [data-watch]').forEach(b => b.addEventListener('click', () => watchReplay(+b.dataset.watch)));
      $$('#repList [data-rex]').forEach(b => b.addEventListener('click', async () => {
        const id = +b.dataset.rex, txt = await EB.REPLAY_DB.exportJSON(id);
        if (!txt) { toast('匯出失敗'); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = `eb-replay-${id}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500); toast('已匯出重播 JSON！');
      }));
      $$('#repList [data-rdel]').forEach(b => b.addEventListener('click', async () => { await EB.REPLAY_DB.remove(+b.dataset.rdel); renderReplays(); }));
    }
    if ($('#bRepImp')) $('#bRepImp').addEventListener('click', () => { sfx('click'); $('#repImpFile').value = ''; $('#repImpFile').click(); });
  };

  const watchReplay = EB.watchReplay = async function watchReplay(id) {
    const rec = await EB.REPLAY_DB.get(id); if (!rec) { toast('搵唔到重播資料'); return; }
    $$('.ol.on').forEach(o => o.classList.remove('on'));
    if (!EB.PLAY.start(rec)) return;
    EB.inMatch = true; showScreen('hud'); $('#ctrl').classList.remove('on'); HUD.setup(); EB.camUpdate(0, true); EB.BGM.play('battle');
  };

  let listeningKey = null;
  const renderSet = EB.renderSet = function renderSet() {
    const st = EB.S.set, sv = st.sfxVol ?? 80, bv = st.bgmVol ?? 70;
    const kb = EB.keyBindings ? EB.keyBindings() : st.customKeys;
    $('#setBody').innerHTML = `
      <div class="row"><span>${EB.ico('sound')} 音效</span><button class="tg ${st.sfx ? 'on' : ''}" data-set="sfx"></button></div>
      <div class="eb-vol-row"><span>${EB.ico('sound')} 音效音量</span><input type="range" id="slSfxVol" min="0" max="100" value="${sv}"><b id="vSfxVol">${sv}%</b></div>
      <div class="row"><span>${EB.ico('music')} 背景音樂</span><button class="tg ${st.bgm ? 'on' : ''}" data-set="bgm"></button></div>
      <div class="eb-vol-row"><span>${EB.ico('music')} 音樂音量</span><input type="range" id="slBgmVol" min="0" max="100" value="${bv}"><b id="vBgmVol">${bv}%</b></div>
      <div class="row"><span>${EB.ico('target')} 瞄準輔助</span><button class="tg ${st.assist ? 'on' : ''}" data-set="assist"></button></div>
      <div class="row"><span>${EB.ico('refresh')} 按住攻擊連續出招</span><button class="tg ${st.autoAtk ? 'on' : ''}" data-set="autoAtk"></button></div>
      <div class="row"><span>${EB.ico('chart')} 顯示對戰 FPS</span><button class="tg ${st.showFps ? 'on' : ''}" data-set="showFps"></button></div>
      <div class="row"><span>${EB.ico('bolt')} 流暢模式（舊機用）</span><button class="tg ${st.lite ? 'on' : ''}" data-set="lite"></button></div>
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
    $('#slBgmVol').addEventListener('input', e => { st.bgmVol = +e.target.value; $('#vBgmVol').textContent = st.bgmVol + '%'; EB.AU.apply(); if (st.bgm && st.bgmVol > 0) { EB.AU.ensure(); EB.BGM.resync(); } });
    $('#slBgmVol').addEventListener('change', EB.save);
    $$('#setBody .tg').forEach(t => t.addEventListener('click', () => {
      const k = t.dataset.set; st[k] = !st[k]; EB.save(); renderSet(); EB.AU.apply();
      if (k === 'lite') { document.documentElement.classList.toggle('lite', st.lite); if (EB.resize) EB.resize(); }
      if (k === 'showFps' && $('#hFps')) $('#hFps').classList.toggle('on', !!st.showFps);
      if (k === 'bgm' && st.bgm) { EB.AU.ensure(); EB.BGM.resync(); }
      sfx('click');
    }));
    $$('#setBody .seg button').forEach(b => b.addEventListener('click', () => {
      sfx('click'); const k = b.parentNode.dataset.seg; st[k] = b.dataset.v;
      if (k === 'keyPreset' && KEY_PRESETS[st.keyPreset]) st.customKeys = Object.assign({}, KEY_PRESETS[st.keyPreset]);
      EB.save(); renderSet();
    }));
    $$('#setBody [data-rebind]').forEach(b => b.addEventListener('click', () => {
      sfx('click'); listeningKey = b.dataset.rebind; renderSet();
      const onK = ev => {
        ev.preventDefault(); ev.stopPropagation(); window.removeEventListener('keydown', onK, true);
        st.keyPreset = 'custom'; st.customKeys[listeningKey] = ev.key.toLowerCase(); listeningKey = null; EB.save(); renderSet();
      };
      window.addEventListener('keydown', onK, true);
    }));
    $('#bReset').addEventListener('click', () => {
      const btn = $('#bReset');
      if (!btn.dataset.sure) { btn.dataset.sure = '1'; btn.textContent = '再撳一次清空進度'; setTimeout(() => { delete btn.dataset.sure; btn.textContent = '重設存檔'; }, 3000); return; }
      localStorage.removeItem(EB.SAVE_KEY); EB.loadSave(); EB.S.daily = todayKey(); EB.save();
      listeningKey = null; renderSet(); refreshVisibleScreens(); toast('存檔已經重設');
    });
  };

  EB.renderRanks = function renderRanks() {
    const S = EB.S, cur = rankOf(S.rp), nxt = nextRankOf(S.rp);
    const strip = `<div class="eb-rank-strip">${RANKS.map(r => `<button class="eb-rank-pick ${r.idx === cur.idx ? 'cur' : ''}" data-rjump="${r.idx}" title="${escHTML(rankName(r))}"><img src="${EB.renderRankIcon(r.idx)}" alt=""><span>${escHTML(rankName(r))}</span></button>`).join('')}</div>`;
    const gapTxt = nxt ? `距離 <b>${escHTML(rankName(nxt))}</b> 還差 <b>${Math.max(0, nxt.minRp - (S.rp || 0))} RP</b>` : `${EB.ico('crown')} 已達最高階級！`;
    const head = `<div class="eb-rank-head"><img class="eb-rk-img" style="width:36px;height:36px" src="${EB.renderRankIcon(cur.idx)}" alt=""><div><div style="font-size:17px;font-weight:700;color:#ffd34d">${escHTML(rankName(cur))}　<span style="color:#fff">${S.rp || 0} RP</span></div><div style="font-size:13px;color:var(--ink2)">${gapTxt}</div></div></div>`;
    const rows = RANKS.map(r => `<tr class="${r.idx === cur.idx ? 'cur' : ''}" data-rrow="${r.idx}">
      <td>${r.idx}</td><td><img class="eb-rk-img" src="${EB.renderRankIcon(r.idx)}" alt=""> ${escHTML(rankName(r))}${r.king ? ` ${EB.ico('crown')}` : ''}</td>
      <td>${r.minRp.toLocaleString()} RP</td><td style="color:var(--ink2)">${r.refExp.toLocaleString()}</td></tr>`).join('');
    $('#ranksBody').innerHTML = `${head}${strip}<table class="eb-rank-tbl"><thead><tr><th>#</th><th>階級名稱</th><th>本機段位需求</th><th>參考累積經驗</th></tr></thead><tbody>${rows}</tbody></table>`;
    $$('#ranksBody [data-rjump]').forEach(b => b.addEventListener('click', () => { sfx('click'); const tr = $(`#ranksBody [data-rrow="${b.dataset.rjump}"]`); if (tr) tr.scrollIntoView({ block: 'center', behavior: 'smooth' }); }));
  };

  EB.renderHelp = function renderHelp() {
    $('#helpBody').innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.55">
      <div style="text-align:center">${EB.elemCycleSVG ? EB.elemCycleSVG(190) : ''}<div>水剋火 → 火剋風 → 風剋土 → 土剋水（剋制 +25% · 被剋 -20%）</div></div>
      <div class="sk"><b>基礎操作（可喺設定隨時切換）</b><br>
      • <b>型別 2（預設）</b>：←→ 轉向、↑ 前進、↓ 緩退；A 奔跑、S 近攻、D 遠攻、空白鍵 防禦、R 魔法、F 必殺技<br>
      • <b>防禦後撤</b>：按住「防禦」同時按「後退」，或者連按兩下防禦鍵，即可向後閃避！<br>
      • <b>卷軸熱鍵</b>：對戰中按 <b>Q / W / E</b>，並可使用 <b>Tab 房間情報</b> 及 <b>F1–F10</b> 快捷功能列</div>
      <div class="sk"><b>房間操作與快捷揀卡</b><br>
      • 點擊左側英雄卡槽即場展開 12 人橫向選角條；點擊「換色」循環切換配色<br>
      • 點擊右側 4 張裝備卡槽直接向左展開持有的卡片進行單擊裝備或「取消裝備」</div>
    </div>`;
  };

  const RES = { tab: 'art', filt: 'char' };
  let artTarget = null, artImgTarget = null, audioTarget = null;
  const renderArt = EB.renderArt = function renderArt() {
    $$('#artTabs button').forEach(b => b.classList.toggle('on', b.dataset.at === RES.tab));
    const S = EB.S;
    if (RES.tab === 'art') {
      const extUrl = localStorage.getItem('eb_ext_art_url') || '';
      const filtSeg = `<div class="seg eb-seg-sm" id="artFilt" style="flex:1;min-width:220px">${[['char', '角色(12)'], ['pet', '寵物(16)'], ['card', '卡片(36)'], ['rank', '階級(33)'], ['mon', '怪物(12)'], ['fx', '特效']].map(([k, n]) => `<button data-af="${k}" class="${RES.filt === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      const toolbar = `<div class="eb-res-toolbar">${filtSeg}<button class="btn eb-btn-sm" id="bArtBulk">${EB.ico('bag')} 批量匯入多張圖</button><button class="btn b2 eb-btn-sm" id="bArtDir">${EB.ico('bag')} 匯入整個資料夾</button><button class="btn b3 eb-btn-sm" id="bArtResetAll">還原全部</button></div>`;
      const help = `<div class="arthelp">全部只儲存於你本機瀏覽器（IndexedDB）。支援單圖、多張或成個資料夾自動配對（例：<code>blaze.png</code>、<code>fire_sword.png</code>、<code>pet_fox.png</code>、<code>rank_12.png</code>）。</div>
        <div class="eb-res-ext"><b>${EB.ico('sliders')} 外部圖包根網址（僅存於本機選填）</b>
          <div class="eb-res-extrow"><input id="inExtArtUrl" class="eb-inp" type="url" placeholder="https://your-cors-host.example/art/" value="${escHTML(extUrl)}"><button class="btn b2 eb-btn-xs" id="bExtArtSave">套用</button>${extUrl ? '<button class="btn b3 eb-btn-xs" id="bExtArtClr">清除</button>' : ''}</div>
          <small>提示：Google Drive 一般分享連結因瀏覽器跨網域（CORS）安全限制無法直接畫入 Canvas，自訂或商用圖包建議下載至本機後用上方「匯入整個資料夾」。</small>
        </div>`;
      let rows = '';
      if (RES.filt === 'char' || RES.filt === 'mon' || RES.filt === 'fx') {
        rows = EB.ART_SLOTS().filter(sl => sl.kind === RES.filt).map(sl => {
          const pk = sl.id === 'fx' ? EB.ART.fx : EB.ART.packs[sl.id], ik = sl.kind === 'char' ? 'char:' + sl.id : sl.kind === 'mon' ? 'mon:' + sl.id : '', sImg = ik ? EB.ART.imgUrls[ik] : '';
          const st = pk ? (pk.src === 'local' ? '<span class="st local">本機 Sheet</span>' : '<span class="st repo">GitHub</span>') : sImg ? '<span class="st local">本機單圖</span>' : '<span class="st">內置</span>';
          return `<div class="artrow"><span class="nm">${sImg ? `<img class="eb-slot-thumb" src="${sImg}" alt="">` : ''}${escHTML(sl.name)} <small style="color:var(--ink2)">(${sl.id})</small></span>${st}
            <button class="btn b2" data-ex="${sl.id}">匯出範本</button><button class="btn b2" data-im="${sl.id}">Sheet匯入</button>${ik ? `<button class="btn" data-img="${ik}">單圖匯入</button>` : ''}${(pk && pk.src === 'local') || sImg ? `<button class="btn b3" data-rmpack="${sl.id}" data-rmimg="${ik}">還原</button>` : ''}</div>`;
        }).join('');
      } else if (RES.filt === 'pet') {
        rows = PETS.map(p => { const ik = 'pet:' + p.id, sImg = EB.ART.imgUrls[ik]; return `<div class="artrow"><span class="nm"><img class="eb-slot-thumb" src="${EB.renderCardArt({ k: 'pet', petId: p.id })}" alt="">${escHTML(petName(p))}</span>${sImg ? '<span class="st local">自訂單圖</span>' : '<span class="st">內置</span>'}<button class="btn" data-img="${ik}">單圖匯入</button>${sImg ? `<button class="btn b3" data-rmimg="${ik}">還原</button>` : ''}</div>`; }).join('');
      } else if (RES.filt === 'card') {
        rows = EL_IDS.flatMap(el => KINDS.map(k => { const ik = `card:${el}:${k}`, sImg = EB.ART.imgUrls[ik]; return `<div class="artrow"><span class="nm"><img class="eb-slot-thumb" src="${EB.renderCardArt({ el, k })}" alt="">${EL[el].name} ${KIND[k].name}</span>${sImg ? '<span class="st local">自訂單圖</span>' : '<span class="st">內置</span>'}<button class="btn" data-img="${ik}">單圖匯入</button>${sImg ? `<button class="btn b3" data-rmimg="${ik}">還原</button>` : ''}</div>`; })).join('');
      } else {
        rows = RANKS.map(r => { const ik = 'rank:' + r.idx, sImg = EB.ART.imgUrls[ik]; return `<div class="artrow"><span class="nm"><img class="eb-slot-thumb" src="${EB.renderRankIcon(r.idx)}" alt="">#${r.idx} ${escHTML(rankName(r))}</span>${sImg ? '<span class="st local">自訂徽章</span>' : '<span class="st">內置</span>'}<button class="btn" data-img="${ik}">單圖匯入</button>${sImg ? `<button class="btn b3" data-rmimg="${ik}">還原</button>` : ''}</div>`; }).join('');
      }
      $('#artB').innerHTML = `${help}${toolbar}${rows}`;
      $$('#artFilt button').forEach(b => b.addEventListener('click', () => { sfx('click'); RES.filt = b.dataset.af; renderArt(); }));
      $('#bArtBulk').addEventListener('click', () => { sfx('click'); $('#artBulkFile').value = ''; $('#artBulkFile').click(); });
      if ($('#bArtDir')) $('#bArtDir').addEventListener('click', () => { sfx('click'); $('#artDirFile').value = ''; $('#artDirFile').click(); });
      if ($('#bExtArtSave')) $('#bExtArtSave').addEventListener('click', () => {
        sfx('click'); let u = ($('#inExtArtUrl').value || '').trim();
        if (u && !/\/$/.test(u)) u += '/';
        if (u) localStorage.setItem('eb_ext_art_url', u); else localStorage.removeItem('eb_ext_art_url');
        if (EB.BUILTIN && EB.BUILTIN.reload) EB.BUILTIN.reload();
        refreshVisibleScreens(); renderArt(); toast(u ? '已套用本機外部圖包網址' : '已清除外部圖包網址');
      });
      if ($('#bExtArtClr')) $('#bExtArtClr').addEventListener('click', () => {
        sfx('click'); localStorage.removeItem('eb_ext_art_url');
        if (EB.BUILTIN && EB.BUILTIN.reload) EB.BUILTIN.reload();
        refreshVisibleScreens(); renderArt(); toast('已還原內置圖包來源');
      });
      $('#bArtResetAll').addEventListener('click', async e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '再撳確認全部還原'; setTimeout(() => { delete b.dataset.sure; b.textContent = '還原全部'; }, 3000); return; } await EB.artClearAll(); renderArt(); toast('已還原全部原創美術'); });
      $$('#artB [data-ex]').forEach(b => b.addEventListener('click', () => artExport(b.dataset.ex)));
      $$('#artB [data-im]').forEach(b => b.addEventListener('click', () => { artTarget = b.dataset.im; $('#artFile').value = ''; $('#artFile').click(); }));
      $$('#artB [data-img]').forEach(b => b.addEventListener('click', () => { artImgTarget = b.dataset.img; $('#artImgFile').value = ''; $('#artImgFile').click(); }));
      $$('#artB [data-rmpack], #artB [data-rmimg]').forEach(b => b.addEventListener('click', async () => { if (b.dataset.rmpack) await EB.artLocalDel(b.dataset.rmpack).catch(() => {}); if (b.dataset.rmimg) await EB.artImageDel(b.dataset.rmimg).catch(() => {}); await EB.loadArt(); renderArt(); toast('已還原為內置美術'); }));
    } else if (RES.tab === 'audio') {
      const toolbar = `<div class="eb-res-toolbar"><span class="arthelp" style="margin:0;flex:1">支援 MP3 / WAV / OGG / M4A 等瀏覽器音訊檔，匯入後會取代對應合成音效／BGM。</span><button class="btn b3 eb-btn-sm" id="bAudioResetAll">還原全部音效</button></div>`;
      $('#artB').innerHTML = toolbar + EB.AUDIO_SLOTS.map(sl => {
        const cn = EB.AUDIO_PACK.names[sl.id];
        return `<div class="artrow"><span class="nm"><b>${sl.cat === 'bgm' ? `${EB.ico('music')} BGM` : `${EB.ico('sound')} SFX`}</b> ${sl.name}</span>${cn ? `<span class="st local">自訂：${escHTML(cn)}</span>` : '<span class="st">內置合成</span>'}<button class="btn b2" data-atest="${sl.id}">${EB.ico('play')} 試聽</button><button class="btn" data-aim="${sl.id}">匯入音檔</button>${cn ? `<button class="btn b3" data-arm="${sl.id}">還原</button>` : ''}</div>`;
      }).join('');
      $('#bAudioResetAll').addEventListener('click', async e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '再撳確認還原'; setTimeout(() => { delete b.dataset.sure; b.textContent = '還原全部音效'; }, 3000); return; } await EB.audioLocalClear(); renderArt(); toast('已還原全部合成音效與音樂'); });
      $$('#artB [data-atest]').forEach(b => b.addEventListener('click', () => EB.testAudioSlot(b.dataset.atest)));
      $$('#artB [data-aim]').forEach(b => b.addEventListener('click', () => { audioTarget = b.dataset.aim; $('#audioFile').value = ''; $('#audioFile').click(); }));
      $$('#artB [data-arm]').forEach(b => b.addEventListener('click', async () => { await EB.audioLocalDel(b.dataset.arm); renderArt(); toast('已還原音效'); }));
    } else {
      const cn = S.customNames || { ch: {}, pet: {}, rank: {} };
      const mkGrid = (title, items, kind) => `<div class="eb-sec-hdr" style="margin:8px 0 6px">${title}</div><div class="eb-name-grid">${items.map(([id, defNm]) => `<label class="eb-name-item"><span>${escHTML(defNm)}</span><input type="text" maxlength="20" placeholder="${escHTML(defNm)}" value="${escHTML((cn[kind] && cn[kind][id]) || '')}" data-nmtype="${kind}" data-nmid="${id}"></label>`).join('')}</div>`;
      $('#artB').innerHTML = `<div class="arthelp">留空即使用原創名稱；輸入後即實時儲存於本機瀏覽器。</div><div class="eb-res-toolbar"><button class="btn b2 eb-btn-sm" id="bNameExp">${EB.ico('save')} 匯出名稱 JSON</button><button class="btn eb-btn-sm" id="bNameImp">${EB.ico('bag')} 匯入名稱 JSON</button><button class="btn b3 eb-btn-sm" id="bNameResetAll">還原原創名稱</button></div>`
        + mkGrid('12 位角色名稱', CH.map(c => [c.id, c.name]), 'ch') + mkGrid('16 款寵物名稱', PETS.map(p => [p.id, p.name]), 'pet') + mkGrid('33 個階級名稱', RANKS.map(r => [String(r.idx), r.name]), 'rank');
      $$('#artB [data-nmtype]').forEach(inp => inp.addEventListener('input', () => {
        const tp = inp.dataset.nmtype, id = inp.dataset.nmid, v = inp.value.trim();
        S.customNames = S.customNames || { ch: {}, pet: {}, rank: {} }; S.customNames[tp] = S.customNames[tp] || {};
        if (v) S.customNames[tp][id] = v; else delete S.customNames[tp][id];
        EB.save(); refreshVisibleScreens();
      }));
      $('#bNameExp').addEventListener('click', () => { sfx('click'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S.customNames || {}, null, 2)], { type: 'application/json' })); a.download = 'element-brawl-names.json'; document.body.appendChild(a); a.click(); a.remove(); });
      $('#bNameImp').addEventListener('click', () => { sfx('click'); $('#nameJsonFile').value = ''; $('#nameJsonFile').click(); });
      $('#bNameResetAll').addEventListener('click', e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '再撳確認還原'; setTimeout(() => { delete b.dataset.sure; b.textContent = '還原原創名稱'; }, 3000); return; } S.customNames = { ch: {}, pet: {}, rank: {} }; EB.save(); renderArt(); toast('已還原全部原創名稱'); });
    }
  };
  async function artExport(id) {
    sfx('click'); const { canvas, atlas } = EB.artTemplate(id), png = await new Promise(ok => canvas.toBlob(ok, 'image/png')), json = new Blob([JSON.stringify(atlas, null, 1)], { type: 'application/json' });
    const files = [new File([png], `${id}-sheet.png`, { type: 'image/png' }), new File([json], `${id}-atlas.json`, { type: 'application/json' })];
    try { if (navigator.canShare && navigator.canShare({ files })) { await navigator.share({ files }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); await new Promise(r => setTimeout(r, 400)); }
  }
  $('#artFile').addEventListener('change', async e => {
    const fs = Array.from(e.target.files || []), id = artTarget, pngF = fs.find(f => /png$/i.test(f.type) || /\.png$/i.test(f.name)), jsonF = fs.find(f => /json/i.test(f.type) || /\.json$/i.test(f.name));
    if (!pngF || !jsonF) { toast('要同時揀 PNG 同 atlas.json 兩個檔'); return; }
    let atlas; try { atlas = JSON.parse(await jsonF.text()); } catch (er) { toast('atlas.json 格式錯誤'); return; }
    const bad = EB.validAtlas(atlas); if (bad) { toast(bad, 3000); return; }
    try { await EB.artLocalPut({ id, atlas, blob: pngF }); } catch (er) { toast('瀏覽器唔俾存 IndexedDB'); return; }
    await EB.loadArt(); renderArt(); sfx('win'); toast('換咗新美術 Sheet！');
  });
  $('#artImgFile').addEventListener('change', async e => { const f = e.target.files && e.target.files[0]; if (!f || !artImgTarget) return; try { await EB.artImagePut(artImgTarget, f, f.name); renderArt(); sfx('win'); toast('圖片已在本機替換！'); } catch (er) { toast('匯入圖片失敗'); } });
  async function importBulkFiles(fs) {
    if (!fs.length) return;
    let ok = 0, skip = 0;
    for (const f of fs) {
      if (!f.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif)$/i.test(f.name)) continue;
      const k = EB.matchArtFilename(f.name);
      if (k) { try { await EB.artImagePut(k, f, f.name); ok++; } catch (er) { skip++; } } else skip++;
    }
    renderArt(); sfx(ok ? 'win' : 'lose'); toast(`批量匯入完成：成功 ${ok} 張` + (skip ? `（未配對 ${skip} 張）` : ''));
  }
  $('#artBulkFile').addEventListener('change', e => importBulkFiles(Array.from(e.target.files || [])));
  if ($('#artDirFile')) $('#artDirFile').addEventListener('change', e => importBulkFiles(Array.from(e.target.files || [])));
  $('#audioFile').addEventListener('change', async e => { const f = e.target.files && e.target.files[0]; if (!f || !audioTarget) return; try { await EB.audioLocalPut(audioTarget, f, f.name); renderArt(); sfx('win'); toast('已替換音效/音樂（本機）！'); } catch (er) { toast('匯入音檔失敗'); } });
  $('#nameJsonFile').addEventListener('change', async e => { const f = e.target.files && e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); EB.S.customNames = { ch: Object.assign({}, d.ch || {}), pet: Object.assign({}, d.pet || {}), rank: Object.assign({}, d.rank || {}) }; EB.save(); renderArt(); sfx('win'); toast('已匯入自訂名稱！'); } catch (er) { toast('名稱 JSON 格式錯誤'); } });

  EB.openSkelUp = function openSkelUp() {
    const opts = EB.shuffle(SKEL_BUFFS).slice(0, 3);
    $('#skelOpts').innerHTML = opts.map(b => `<button class="eb-skel-card" data-sb="${b.id}"><i>${EB.ico(b.icon)}</i><b>${b.name}</b><span>${b.desc}</span></button>`).join('');
    $$('#skelOpts [data-sb]').forEach(b => b.addEventListener('click', () => { sfx('coin'); closeOl('#olSkelUp'); EB.applySkelBuff(b.dataset.sb); }));
    openOl('#olSkelUp');
  };

  /* ---------- 8. 對戰 HUD（底部條＋TAB 房間情報＋EXP＋四卡＋F1–F10） ---------- */
  function renderTabBoard() {
    const G = EB.G, tb = $('#tabBoard'); if (!G || !tb) return;
    const mdef = MODES[G.mode] || {};
    const list = G.fighters.filter(f => !f.def.mon).slice().sort((a, b) => (b.kills - a.kills) || (b.dmgDone - a.dmgDone));
    const sec = Math.max(0, Math.ceil(G.time || 0));
    const tStr = mdef.time ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : (G.stage ? `Stage ${G.stage}` : `Wave ${G.wave || 1}`);
    const scLine = (G.mdef && G.mdef.teamMode)
      ? `<div class="eb-tb-score"><b class="tA">${Math.round(G.score[0])}</b> <span>VS</span> <b class="tB">${Math.round(G.score[1])}</b></div>`
      : `<div class="eb-tb-score"><span>時間</span> <b>${tStr}</b></div>`;
    tb.innerHTML = `<div class="eb-tb-hdr"><b>${escHTML(mdef.name || G.mode)}</b><small>${escHTML(G.map ? G.map.name : '')}</small></div>
      ${scLine}
      <div class="eb-tb-sub">K.O 排行（放開 Tab 關閉）</div>
      <div class="eb-tb-list">${list.map((f, i) => `
        <div class="eb-tb-row ${f.player ? 'me' : ''}">
          <span class="eb-tb-rk">${i + 1}</span>
          <span class="elb e-${f.def.el}">${EL[f.def.el].name}</span>
          <b>${escHTML(f.name)}</b>
          <u>${f.kills} KO</u>
        </div>`).join('')}</div>`;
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
      const rk = rankOf(EB.S.rp), nxt = nextRankOf(EB.S.rp);
      if (p) {
        $('#hEl').className = 'elb e-' + (p.def.el || 'fire'); $('#hEl').textContent = EL[p.def.el || 'fire'].name;
        $('#hName').textContent = chName(p.def);
      }
      $('#hRank').innerHTML = `<img class="eb-rk-img" style="width:15px;height:15px" src="${EB.renderRankIcon(rk.idx)}" alt="">`;
      const pct = nxt ? clamp(((EB.S.rp || 0) - rk.minRp) / Math.max(1, nxt.minRp - rk.minRp), 0, 1) * 100 : 100;
      if ($('#hExpFill')) $('#hExpFill').style.width = `${Math.round(pct)}%`;
      if ($('#hExpPct')) $('#hExpPct').textContent = `${Math.round(pct)}%`;

      const tc = $('#hud .tc');
      tc.style.display = m === 'tut' ? 'none' : 'flex';
      const hideScore = ['surv', 'skel_surv', 'tower'].includes(m) || m.startsWith('quest_');
      $('#hSA').style.display = hideScore ? 'none' : '';
      $('#hSB').style.display = hideScore ? 'none' : '';
      $('#hSA').className = 'sc' + (G.mdef && G.mdef.teamMode ? ' a' : '');
      $('#hSB').className = 'sc' + (G.mdef && G.mdef.teamMode ? ' b' : '');
      $('#hFeed').innerHTML = '';
      const actMap = new Map((G.act || []).map(a => [CATS.indexOf(KIND[a.c.k].cat), a]));
      $('#hCards').innerHTML = UI_SLOT_ORDER.map((slotIdx, i) => {
        const a = actMap.get(slotIdx);
        if (!a) return `<span class="empty" title="${UI_SLOT_LBL[slotIdx]}"></span>`;
        return `<span class="${a.on ? '' : 'off'}" style="animation-delay:${0.3 + i * 0.15}s">${cardImgHTML(a.c)}</span>`;
      }).join('');

      const hideCtrl = (m === 'tut' || G.replay);
      if ($('#mm')) $('#mm').style.display = m === 'tut' ? 'none' : 'block';
      if ($('#hudBar')) { $('#hudBar').style.display = hideCtrl ? 'none' : 'flex'; $('#hudBar').classList.remove('folded'); }
      if ($('#emotePop')) {
        $('#emotePop').classList.remove('on');
        $('#emotePop').innerHTML = (EMOTES || []).map((em, i) => `<button data-em="${i}"><span>${EB.ico(em.ic)}</span><span>${em.txt}</span><small>F${i + 1}</small></button>`).join('');
        $$('#emotePop button').forEach(b => b.addEventListener('click', () => { EB.sayEmote(+b.dataset.em); $('#emotePop').classList.remove('on'); }));
      }
      if ($('#tabBoard')) $('#tabBoard').classList.remove('on');
      if ($('#hBossBar')) $('#hBossBar').classList.remove('on');
      if ($('#hFps')) $('#hFps').classList.toggle('on', !!(EB.S && EB.S.set && EB.S.set.showFps));
      const bSkip = $('#bSkip'); bSkip.classList.toggle('on', m === 'tut'); bSkip.classList.remove('sure'); delete bSkip.dataset.sure; bSkip.innerHTML = EB.ico('skip');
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
        btn.querySelector('.eb-sci').innerHTML = EB.ico(sc ? sc.icon : 'question');
        btn.querySelector('.eb-scc').textContent = cnt;
        const cdPct = p && sc && p.scrollCd ? clamp(p.scrollCd[i] / sc.cd, 0, 1) : 0;
        btn.querySelector('.eb-sccd').style.transform = `scaleY(${cdPct})`;
      }
    },
    update(dt) {
      this.acc += dt; if (this.acc < 1 / 30 || !EB.G) return; this.acc = 0;
      const G = EB.G, p = G.player;
      if (G.replay) this.updateReplayUI();
      if (p) {
        $('#hHp').style.transform = `scaleX(${clamp(p.hp / p.maxHp, 0, 1)})`;
        $('#hMp').style.transform = `scaleX(${clamp(p.mp / 100, 0, 1)})`;
        $('#hBp').style.transform = `scaleX(${clamp(p.bp / 100, 0, 1)})`;
        $('#knob').classList.toggle('run', !!p.running);
        $('#bMagic').classList.toggle('cd', G.meleeOnly || !p.mods.magic || p.cdG > 0 || p.mp < 40 * p.mods.mpCost);
        const bs = $('#bSkill'); bs.style.setProperty('--p', Math.floor(p.sp)); bs.classList.toggle('rdy', p.sp >= 100);
        $('#bGuard').classList.toggle('cd', p.bp < 6);
        $('#bShot').classList.toggle('cd', G.meleeOnly || (G.mode !== 'snowball' && G.mode !== 'dodgeball' && p.mp < (p.def.shot.mp || 10) * p.mods.mpCost));
      }
      if (!G.replay) this.updateScrollBar();

      const m = G.mode;
      if (m === 'surv') { if (G.wave !== this.lastSec) { this.lastSec = G.wave; $('#hTime').textContent = G.wave ? `第 ${G.wave} 波` : '準備'; } }
      else if (m.startsWith('quest_')) { if (G.stage !== this.lastSec) { this.lastSec = G.stage; $('#hTime').textContent = `第 ${G.stage}/3 關`; } }
      else if (m === 'tower') { if (G.floor !== this.lastSec) { this.lastSec = G.floor; $('#hTime').textContent = `塔 ${G.floor}/50`; } }
      else if (m === 'skel_surv') { const sec = Math.floor(G.t); if (sec !== this.lastSec) { this.lastSec = sec; $('#hTime').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; } }
      else if (m !== 'tut') {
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
      if (m === 'skel_surv') sub = `${EB.ico('skull')} Lv${G.skelLv} (${G.skelXp}/${G.skelNext} EXP) · 擊殺 ${G.monKills}`;
      else if (m === 'symbol') sub = `佔點進度：${G.symbols.map(s => EB.ico(s.owner === 0 ? 'dotb' : s.owner === 1 ? 'dotr' : 'dotn')).join(' ')}`;
      else if (m === 'crystal') sub = `${EB.ico('crystal')} 先奪 30 水晶 · 藍 ${Math.round(G.score[0])} : 紅 ${Math.round(G.score[1])}`;
      else if (m === 'lucky3') sub = `${EB.ico('clover')} 極速搶殺 · 先 3 KO 勝`;
      else if (m === 'dodgeball') sub = `${EB.ico('ball')} 免 MP 躲避球 · 近戰可彈返！`;
      else if (m.startsWith('quest_')) sub = `${EB.ico('sword')} 任務 Lv.${G.questLv || 1} · 第 ${G.stage}/3 階段`;
      else if (m === 'king') sub = `先擊倒敵方王者 3 次勝利`;
      else if (m === 'duel') sub = `第 ${G.roundNo} 回合（三戰兩勝）`;
      if (sub !== this.lastSub) { this.lastSub = sub; const hs = $('#hSub'); hs.innerHTML = sub; hs.classList.toggle('on', !!sub); }

      const boss = G.fighters.find(f => !f.dead && (f.def.boss || (m === 'king' && f.isKing && (!p || f.team !== p.team))));
      const bb = $('#hBossBar');
      if (bb) { bb.classList.toggle('on', !!boss); if (boss) { $('#hBossNm').innerHTML = (boss.isKing ? `${EB.ico('crown')} 敵方王者：` : `${EB.ico('warn')} `) + escHTML(boss.name); $('#hBossFill').style.transform = `scaleX(${clamp(boss.hp / boss.maxHp, 0, 1)})`; } }
      if ($('#tabBoard') && $('#tabBoard').classList.contains('on')) renderTabBoard();
      if (p && (m === 'surv' || m.startsWith('quest_'))) { if (p.lives !== this.lastLives) { this.lastLives = p.lives; $('#hLives').innerHTML = EB.ico('heart').repeat(Math.max(0, p.lives)); } }
      else if (this.lastLives !== 0) { this.lastLives = 0; $('#hLives').innerHTML = ''; }
      if (this.feedDirty) { this.feedDirty = false; $('#hFeed').innerHTML = G.feed.map(f => `<div style="${f.me ? 'color:#ffe38a' : ''}">${escHTML(f.n)}</div>`).join(''); }
    },
    updateReplayUI() {
      const PL = EB.PLAY; if (!PL.rec) return;
      const tot = Math.max(1, PL.rec.frames.length - 1);
      $('#rpPlay').innerHTML = EB.ico(PL.paused ? 'play' : 'pause');
      $('#rpSpd').textContent = PL.spd + 'x';
      $('#rpFill').style.width = `${Math.round(PL.idx / tot * 100)}%`;
      const s = Math.floor(EB.G.t || 0); $('#rpTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    },
  };

  /* ---------- 開始 / 暫停 / 結算 ---------- */
  EB.startGame = function startGame(mode, opts = {}) {
    EB.AU.ensure(); $$('.ol.on').forEach(o => o.classList.remove('on'));
    EB.newMatch(mode, opts); EB.lastStart = { mode, opts }; EB.inMatch = true;
    showScreen('hud'); HUD.setup(); if (EB.resetInput) EB.resetInput(); EB.camUpdate(0, true);
    const bgm = (MODES[mode] && MODES[mode].cat === 'enjoy') ? 'enjoy' : (mode.startsWith('quest_') || mode === 'tower') ? 'boss' : 'battle';
    EB.BGM.play(bgm); if (EB.requestWake) EB.requestWake();
  };
  EB.quitMatch = function quitMatch() { EB.PLAY.rec = null; EB.G = null; EB.inMatch = false; EB.tutHide(); $('#bSkip').classList.remove('on'); goLobby(); };
  EB.pauseGame = function pauseGame() {
    const G = EB.G; if (!G || G.over || G.paused || G.mode === 'tut' || G.replay) return;
    G.paused = true; if (EB.resetInput) EB.resetInput();
    const isT1 = EB.S.set.ctrlMode === 'type1';
    $('#bPauseCtrlToggle').textContent = `切換操控：目前「${isT1 ? '型別 1 八方向' : '型別 2 經典轉身'}」`;
    openOl('#olPause');
  };

  EB.onMatchEnd = function showResult() {
    if ($('#tabBoard')) $('#tabBoard').classList.remove('on');
    if ($('#emotePop')) $('#emotePop').classList.remove('on');
    const G = EB.G, R = G.reward, m = G.mode;
    let title = R.win ? '勝利！' : '戰敗…', cls = R.win ? 'win' : 'lose';
    if (m === 'ffa' || m === 'lucky3' || m === 'race') { title = R.rank === 1 ? '第 1 名！' : `第 ${R.rank} 名`; cls = R.rank <= 2 ? 'win' : 'lose'; }
    else if (m === 'surv') { const w = Math.max(0, G.wave - (G.waveState === 'fight' ? 1 : 0)); title = `頂到第 ${w} 波`; cls = w >= 5 ? 'win' : 'lose'; }
    else if (m === 'skel_surv') { title = `生存 ${Math.floor(G.t)} 秒 (Lv${G.skelLv})`; cls = G.t >= 60 ? 'win' : 'lose'; }
    else if (m === 'tower') { title = `通關至第 ${G.floor} 層`; cls = R.win ? 'win' : 'lose'; }
    let rows = '';
    if (m === 'surv' || m === 'skel_surv' || m === 'tower' || m.startsWith('quest_')) {
      rows = `<tr><td colspan="4">擊倒敵人 <b>${G.monKills}</b> 隻 · 最高紀錄：${Math.max(EB.S.st.best || 0, EB.S.towerBest || 0)}</td></tr>`;
    } else {
      const list = (m === 'ffa' || m === 'lucky3') ? EB.rankFFA() : G.fighters.slice().sort((a, b) => (a.team - b.team) || (b.kills - a.kills));
      rows = `<tr><td></td><td>角色</td><td>${(m === 'soccer' || m === 'hockey') ? '入波' : 'KO'}</td><td>倒下</td></tr>` + list.map((f, i) =>
        `<tr class="${f.player ? 'me' : ''}"><td>${(m === 'ffa' || m === 'lucky3') ? i + 1 : `<span class="${f.team ? 'tB' : 'tA'}">●</span>`}</td><td>${elBadge(f.def.el)} ${escHTML(f.name)}${f.player ? `（${escHTML(chName(f.def))}）` : ''}</td><td>${(m === 'soccer' || m === 'hockey') ? f.goals : f.kills}</td><td>${f.deaths}</td></tr>`).join('');
    }
    const score = (G.mdef && G.mdef.teamMode) ? `<div style="text-align:center;font-size:26px;font-weight:700;margin-bottom:6px"><span style="color:#7fb2ff">${Math.round(G.score[0])}</span> : <span style="color:#ff8a9a">${Math.round(G.score[1])}</span></div>` : '';
    const mParts = [];
    if (R.chMul > 1) mParts.push(`頻道 ×${R.chMul}`); if (R.superS > 1) mParts.push(`超銀 ×${R.superS}`); else if (R.masterC > 1) mParts.push(`大師 ×${R.masterC}`);
    if (R.dbl > 1) mParts.push('雙倍券 ×2'); if (R.qMul > 1) mParts.push(`寵物 ×${R.qMul}`); if (R.spiritCount > 0) mParts.push(`精靈 +${R.spiritCount}`);
    const rkUp = R.rankUp ? `<div style="text-align:center;color:#ffd34d;font-weight:700;margin-bottom:6px">${EB.ico('trophy')} 晉升段位：${rkBadgeHTML(R.rankUp)}！</div>` : '';
    $('#resB').innerHTML = `<div class="rhead"><div><div class="rtitle ${cls}">${title}</div>${score}</div>
      <div class="rew"><div><div class="gold">${EB.ico('coin')} +${R.coins}　${EB.ico('star')} +${R.rp} RP</div>${mParts.length ? `<div style="font-size:12px;color:#ffd77a">${mParts.join(' · ')}</div>` : ''}</div><div class="wl">${R.white.map(e => whiteChip(e, '+1')).join('')}</div>${R.card ? `<div class="flip">${cardHTML(R.card)}</div>` : ''}</div></div>
      ${rkUp}${R.expired && R.expired.length ? `<div style="text-align:center;margin-bottom:6px">${EB.ico('timer')} ${R.expired.map(c => EB.cardName(c)).join('、')} 金卡到期，變返黑卡</div>` : ''}<table class="rt">${rows}</table>`;
    $('#bWatchRep').style.display = EB.lastReplayId ? 'inline-flex' : 'none';
    openOl('#result'); sfx('coin');
  };

  function dailyGift() {
    const S = EB.S, k = todayKey(); if (S.daily === k) return;
    S.daily = k; const got = [pick(EL_IDS), pick(EL_IDS), pick(EL_IDS)];
    got.forEach(e => EB.addWhite(e, 1)); EB.save();
    setTimeout(() => toast('每日登入：白卡 ×3（' + got.map(e => EL[e].name).join('、') + '）', 2600), 400);
  }

  function openOnboard() {
    const st = EB.S.set;
    const drawOb = () => {
      $('#obBody').innerHTML = `<div class="eb-ob-opt"><b style="color:#ffd77a">1. 鍵盤按鍵配置（設定內隨時可改）</b>
          ${segHTML('obKey', [['classic', '經典鍵位（方向鍵 + A/S/D/R/F）'], ['wasd', 'WASD（WASD + J/K/L/U/I）']], st.keyPreset === 'wasd' ? 'wasd' : 'classic')}</div>
        <div class="eb-ob-opt"><b style="color:#ffd77a">2. 移動操控型別</b>
          ${segHTML('obCtrl', [['type2', '型別 2：經典轉身前進'], ['type1', '型別 1：八方向直接移動']], st.ctrlMode === 'type1' ? 'type1' : 'type2')}</div>
        <div class="sk">${EB.ico('gamepad')} 對戰中可按 <b>F1–F4</b> 發送表情氣泡、<b>Tab</b> 查看戰況表、<b>Esc</b> 切換操控。</div>`;
      $$('#obBody .seg button').forEach(b => b.addEventListener('click', () => {
        sfx('click'); const k = b.parentNode.dataset.seg;
        if (k === 'obKey') { st.keyPreset = b.dataset.v; st.customKeys = Object.assign({}, KEY_PRESETS[st.keyPreset]); }
        if (k === 'obCtrl') st.ctrlMode = b.dataset.v; EB.save(); drawOb();
      }));
    };
    drawOb(); openOl('#olOnboard');
  }

  /* ---------- 按鈕綁定 ---------- */
  $('#bQuickStart').addEventListener('click', () => { EB.AU.ensure(); sfx('click'); if (!EB.S.onboarded) { openOnboard(); return; } if (!EB.S.tut) EB.startGame('tut'); else goLobby(); });
  if ($('#bObGo')) $('#bObGo').addEventListener('click', () => { sfx('click'); EB.S.onboarded = true; EB.save(); closeOl('#olOnboard'); if (!EB.S.tut) EB.startGame('tut'); else goLobby(); });
  if ($('#bObSkip')) $('#bObSkip').addEventListener('click', () => { sfx('click'); EB.S.onboarded = true; EB.save(); closeOl('#olOnboard'); goLobby(); });
  $('#bEnterLobby').addEventListener('click', () => { EB.AU.ensure(); sfx('click'); EB.goChannel(); });
  $('#bTitleTut').addEventListener('click', () => { EB.AU.ensure(); sfx('click'); EB.startGame('tut'); });

  // 頻道選擇鈕
  $('#bChBackTitle').addEventListener('click', () => { sfx('click'); EB.goTitle(); });
  if ($('#bChArt')) $('#bChArt').addEventListener('click', () => { sfx('click'); renderArt(); openOl('#olArt'); });
  $('#bChChangeChar').addEventListener('click', () => { sfx('click'); CS.sel = EB.S.ch; renderChars(); openOl('#olChars'); });
  if ($('#bChCards')) $('#bChCards').addEventListener('click', () => { sfx('click'); CV.tab = 'eq'; CV.filt = 'all'; renderCards(); openOl('#olCards'); });
  if ($('#bChEnterLobby')) $('#bChEnterLobby').addEventListener('click', () => { sfx('click'); goLobby(); });

  // 大廳按鈕
  $('#bSwitchCh').addEventListener('click', () => { sfx('click'); EB.goChannel(); });
  if ($('#bRoomSort')) $('#bRoomSort').addEventListener('click', () => { sfx('click'); LB.sort = (LB.sort + 1) % 5; LB.page = 0; renderLobby(); });
  if ($('#bPgFirst')) $('#bPgFirst').addEventListener('click', () => { sfx('click'); LB.page = 0; renderLobby(); });
  if ($('#bPgPrev')) $('#bPgPrev').addEventListener('click', () => { sfx('click'); LB.page = Math.max(0, LB.page - 1); renderLobby(); });
  if ($('#bPgNext')) $('#bPgNext').addEventListener('click', () => { sfx('click'); LB.page = Math.min(1, LB.page + 1); renderLobby(); });
  if ($('#bPgLast')) $('#bPgLast').addEventListener('click', () => { sfx('click'); LB.page = 1; renderLobby(); });
  $('#bCreateRoom').addEventListener('click', () => { sfx('click'); openCreateRoom(false); });

  // 房間準備互動鈕
  $('#bLeaveRoom').addEventListener('click', () => { sfx('click'); goLobby(); });
  if ($('#rmCharCard')) $('#rmCharCard').addEventListener('click', e => { e.stopPropagation(); sfx('click'); RM.charOpen = !RM.charOpen; RM.cardSlot = null; renderRoom(); });
  if ($('#bRmPalCycle')) $('#bRmPalCycle').addEventListener('click', e => {
    e.stopPropagation(); sfx('click'); const ch = CHM[EB.S.ch] || CH[0]; const len = (ch.palettes || []).length || 1;
    EB.S.palettes[ch.id] = ((EB.S.palettes[ch.id] || 0) + 1) % len; EB.save(); renderRoom();
  });
  if ($('#rmModeName')) $('#rmModeName').addEventListener('click', () => { sfx('click'); openCreateRoom(true); });
  if ($('#bRmModeMap')) $('#bRmModeMap').addEventListener('click', () => { sfx('click'); openCreateRoom(true); });
  if ($('#bRmBots')) $('#bRmBots').addEventListener('click', () => {
    sfx('click'); const R = EB.curRoom, mdef = MODES[R.mode] || { maxSlots: 6 };
    if (R.bots.length > 0) openBotPick(0);
    else if (R.bots.length < mdef.maxSlots - 1) { R.bots.push({ ch: pick(CH.filter(c => c.id !== EB.S.ch)).id, team: mdef.teamMode ? 1 : 1, diff: R.diff, lv: 0 }); renderRoom(); }
    else toast('已達此模式人數上限');
  });
  if ($('#bRmDiff')) $('#bRmDiff').addEventListener('click', () => {
    sfx('click'); const ks = ['easy', 'normal', 'hard'], R = EB.curRoom;
    R.diff = ks[(ks.indexOf(R.diff || 'normal') + 1) % ks.length]; EB.S.diff = R.diff; EB.save(); renderRoom();
  });
  if ($('#bRmSet')) $('#bRmSet').addEventListener('click', () => { sfx('click'); listeningKey = null; renderSet(); openOl('#olSet'); });
  if ($('#bRmScrolls')) $('#bRmScrolls').addEventListener('click', () => { sfx('click'); CV.tab = 'scroll'; renderCards(); openOl('#olCards'); });
  if ($('#bRmSnap')) $('#bRmSnap').addEventListener('click', () => {
    sfx('click'); const cvR = $('#rmStageCv'); if (!cvR) return;
    const a = document.createElement('a'); a.href = cvR.toDataURL('image/png'); a.download = 'element-brawl-room.png'; a.click();
    toast('已儲存房間截圖！');
  });
  if ($('#bRmCards')) $('#bRmCards').addEventListener('click', () => { sfx('click'); CV.tab = 'eq'; CV.filt = 'all'; renderCards(); openOl('#olCards'); });
  if ($('#rmStageCv')) $('#rmStageCv').addEventListener('click', e => {
    if (RM.charOpen || RM.cardSlot !== null) { RM.charOpen = false; RM.cardSlot = null; renderRoom(); return; }
    const cvR = $('#rmStageCv'), rect = cvR.getBoundingClientRect();
    const cx = (e.clientX - rect.left) * (cvR.width / Math.max(1, rect.width));
    const cy = (e.clientY - rect.top) * (cvR.height / Math.max(1, rect.height));
    const hit = (EB._roomPadHits || []).find(h => Math.hypot(cx - h.x, cy - h.y) <= h.r);
    if (!hit) return;
    sfx('click'); const R = EB.curRoom, mdef = MODES[R.mode] || {};
    if (hit.kind === 'player' && mdef.teamMode) { R.playerTeam = 1 - (R.playerTeam || 0); renderRoom(); }
    else if (hit.kind === 'bot') openBotPick(hit.idx);
    else if (hit.kind === 'empty' && R.bots.length < (mdef.maxSlots || 6) - 1) {
      R.bots.push({ ch: pick(CH.filter(c => c.id !== EB.S.ch)).id, team: mdef.teamMode ? ((R.bots.length % 2 === 0) ? 1 : 0) : R.bots.length + 1, diff: R.diff, lv: 0 });
      renderRoom();
    }
  });
  $('#scrRoom').addEventListener('click', e => {
    if (e.target === $('#scrRoom')) {
      if (RM.charOpen || RM.cardSlot !== null) { RM.charOpen = false; RM.cardSlot = null; renderRoom(); }
    }
  });

  $('#bCrConfirm').addEventListener('click', () => {
    sfx('click'); closeOl('#olCreateRoom');
    if (!CR.pickedMode) return;
    const mdef = MODES[CR.mode], t = (CR.title || '').trim() || `${mdef.name} 自訂房`;
    goRoom({ slotNo: CR._slotNo || (EB.curRoom && EB.curRoom.slotNo) || 10, title: t, mode: CR.mode, map: CR.map, size: CR.size, allies: CR.allies, diff: CR.diff, questLv: CR.questLv, noPickups: CR.noPickups, noDebuff: CR.noDebuff });
  });
  $('#bRmStart').addEventListener('click', () => {
    sfx('click'); const R = EB.curRoom;
    EB.startGame(R.mode, { map: R.map, diff: R.diff, size: R.size, allies: R.allies, floor: R.floor, questLv: R.questLv, noPickups: R.noPickups, noDebuff: R.noDebuff, bots: R.bots, playerTeam: R.playerTeam, channel: EB.S.channel });
  });

  $('#bChars').addEventListener('click', () => { sfx('click'); CS.sel = EB.S.ch; renderChars(); openOl('#olChars'); });
  $('#bCards').addEventListener('click', () => { sfx('click'); CV.tab = 'eq'; CV.filt = 'all'; renderCards(); openOl('#olCards'); });
  $('#bShop').addEventListener('click', () => { sfx('click'); renderShop(); openOl('#olShop'); });
  if ($('#bShShowCards')) $('#bShShowCards').addEventListener('click', () => { sfx('click'); closeOl('#olShop'); CV.tab = 'eq'; CV.filt = 'all'; renderCards(); openOl('#olCards'); });
  if ($('#bCiBuy')) $('#bCiBuy').addEventListener('click', () => { if (curInfoItem && buyShopItem(curInfoItem)) closeOl('#olCardInfo'); });
  $('#bFuse').addEventListener('click', () => { sfx('click'); CV.tab = 'fuse'; renderCards(); openOl('#olCards'); });
  $('#bTut').addEventListener('click', () => { sfx('click'); EB.startGame('tut'); });
  $('#bReplays').addEventListener('click', () => { sfx('click'); renderReplays(); openOl('#olReplays'); });
  if ($('#repImpFile')) $('#repImpFile').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    const res = await EB.REPLAY_DB.importJSON(await file.text());
    toast(res && res.ok ? '已成功匯入對戰重播！' : (res && res.err) || '重播格式錯誤'); renderReplays();
  });
  $('#bArt').addEventListener('click', () => { sfx('click'); renderArt(); openOl('#olArt'); });
  $$('#artTabs button').forEach(b => b.addEventListener('click', () => { sfx('click'); RES.tab = b.dataset.at; renderArt(); }));
  $('#chRankBadge').addEventListener('click', () => { sfx('click'); EB.renderRanks(); openOl('#olRanks'); });
  $('#lbRankBadge').addEventListener('click', () => { sfx('click'); EB.renderRanks(); openOl('#olRanks'); });
  $('#bHelp').addEventListener('click', () => { sfx('click'); EB.renderHelp(); openOl('#olHelp'); });
  $('#bSet').addEventListener('click', () => { sfx('click'); listeningKey = null; renderSet(); openOl('#olSet'); });

  $$('#cTabs button').forEach(b => b.addEventListener('click', () => { sfx('click'); CV.tab = b.dataset.t; renderCards(); }));
  EB.drawActiveOverlayPortrait = function drawActiveOverlayPortrait(t) {
    if ($('#olChars') && $('#olChars').classList.contains('on')) {
      const ch = CHM[CS.sel] || CH[0];
      EB.drawPortrait($('#cvCharDet'), ch, EB.S.palettes[ch.id] || 0, t, null, { transparent: true, auraGlow: true });
    } else if ($('#olCards') && $('#olCards').classList.contains('on')) {
      const ch = CHM[EB.S.ch] || CH[0];
      EB.drawPortrait($('#cvMyCardChar'), ch, EB.S.palettes[ch.id] || 0, t, EB.S.cosmetics ? EB.S.cosmetics.equip : null, { transparent: true });
    }
  };

  $$('[data-close]').forEach(b => b.addEventListener('click', () => {
    sfx('click'); listeningKey = null; closeOl('#' + b.closest('.ol').id); refreshVisibleScreens();
    if (EB.inMatch && EB.G && !anyOl()) EB.G.paused = false;
  }));

  $('#bSkip').addEventListener('click', e => {
    sfx('click'); const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.classList.add('sure'); b.textContent = '再撳略過'; clearTimeout(b._tm); b._tm = setTimeout(() => { delete b.dataset.sure; b.classList.remove('sure'); b.innerHTML = EB.ico('skip'); }, 3000); return; }
    delete b.dataset.sure; b.classList.remove('sure'); b.innerHTML = EB.ico('skip'); if (EB.G && EB.G.mode === 'tut') EB.tutFinish();
  });

  // HUD 底部快捷按鈕列
  if ($('#bBoard')) $('#bBoard').addEventListener('click', () => { sfx('click'); EB.toggleBoard(); });
  if ($('#bHudChat')) $('#bHudChat').addEventListener('click', () => { sfx('click'); if ($('#emotePop')) $('#emotePop').classList.toggle('on'); });
  if ($('#bEmote')) $('#bEmote').addEventListener('click', () => { sfx('click'); if ($('#emotePop')) $('#emotePop').classList.toggle('on'); });
  if ($('#bHudFold')) $('#bHudFold').addEventListener('click', () => {
    sfx('click'); const hb = $('#hudBar'); if (!hb) return;
    hb.classList.toggle('folded');
    $('#bHudFold').innerHTML = EB.ico(hb.classList.contains('folded') ? 'up' : 'down');
  });
  $$('#hFnBar [data-hf]').forEach(b => b.addEventListener('click', () => {
    const fn = +b.dataset.hf;
    if (fn === 7) return; // #bEmote 已獨立綁定
    if (EB.hudFn) EB.hudFn(fn);
  }));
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

  $('#rpPlay').addEventListener('click', () => { sfx('click'); EB.PLAY.paused = !EB.PLAY.paused; HUD.updateReplayUI(); });
  $('#rpSpd').addEventListener('click', () => { sfx('click'); const s = [0.5, 1, 2]; EB.PLAY.spd = s[(s.indexOf(EB.PLAY.spd) + 1) % s.length]; HUD.updateReplayUI(); });
  $('#rpTrack').addEventListener('click', e => { const PL = EB.PLAY; if (!PL.rec) return; const r = $('#rpTrack').getBoundingClientRect(), pct = clamp((e.clientX - r.left) / r.width, 0, 1); PL.idx = Math.floor(pct * (PL.rec.frames.length - 1)); PL.applyFrame(PL.idx); HUD.updateReplayUI(); });
  $('#rpCam').addEventListener('click', () => { sfx('click'); EB.PLAY.camIdx++; EB.PLAY.applyFrame(EB.PLAY.idx); });
  $('#rpExit').addEventListener('click', () => { EB.quitMatch(); });

  for (let i = 0; i < 3; i++) {
    const btn = $('#scBtn' + i);
    if (btn) btn.addEventListener('pointerdown', e => { e.preventDefault(); EB.AU.ensure(); EB.IN.scrollQ = i; });
  }
})();