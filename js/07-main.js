/* ============================================================
   元素亂鬥 — 觸控搖桿、雙操控鍵盤輸入、螢幕鎖、自動更新、主迴圈與平衡模擬器
   ============================================================ */
(function () {
  'use strict';
  const EB = window.EB = window.EB || {};
  const { $, $$, hyp, CH, CHM, KEY_PRESETS } = EB;

  const cv = $('#cv');
  let wake = null, pendingVer = null;
  EB.needDraw = true;

  /* ---------- 視窗縮放與 iPhone 全螢幕定位修正（WEB-06） ---------- */
  EB.resize = function resize() {
    EB.W = window.innerWidth; EB.H = window.innerHeight;
    document.documentElement.style.setProperty('--app-h', EB.H + 'px');
    const lite = EB.S && EB.S.set && EB.S.set.lite;
    EB.DPR = Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 2);
    cv.width = Math.round(EB.W * EB.DPR); cv.height = Math.round(EB.H * EB.DPR);
    cv.style.width = EB.W + 'px'; cv.style.height = EB.H + 'px';
    const pv = $('#pv');
    if (pv) {
      const r = pv.getBoundingClientRect();
      pv.width = Math.max(1, Math.round(r.width * EB.DPR));
      pv.height = Math.max(1, Math.round(r.height * EB.DPR));
    }
    const tl = $('#hud .tl');
    if (tl && EB.HUD) EB.HUD.topInset = parseFloat(getComputedStyle(tl).top) || 0;
    EB.needDraw = true;
    [60, 250, 600, 1200].forEach(t => setTimeout(() => window.scrollTo(0, 0), t));
  };

  /* ---------- 鍵位表 ---------- */
  const keyBindings = EB.keyBindings = function keyBindings() {
    const st = EB.S && EB.S.set;
    if (!st) return KEY_PRESETS.classic;
    if (st.keyPreset === 'classic') return KEY_PRESETS.classic;
    if (st.keyPreset === 'wasd') return KEY_PRESETS.wasd;
    return st.customKeys || KEY_PRESETS.classic;
  };

  /* ---------- 搖桿、動作鍵與鍵盤 ---------- */
  const JOY = { id: null, x0: 0, y0: 0 };
  const KEYS = EB.KEYS = new Set();

  const resetInput = EB.resetInput = function resetInput() {
    const IN = EB.IN;
    IN.jx = IN.jy = IN.kTurn = IN.kFwd = IN.kMX = IN.kMY = 0;
    IN.kBack = false;
    IN.atk = IN.atkTap = IN.shot = IN.shotTap = IN.guard = IN.guardTap = false;
    IN.skillQ = IN.magicQ = false; IN.scrollQ = -1;
    IN.kRun = IN.kAtk = IN.kShot = IN.kGuard = false;
    IN.atkBuf = IN.shotBuf = 0;
    KEYS.clear();
    JOY.id = null;
    const j = $('#joy'); if (j) j.classList.remove('on');
    $$('.cb').forEach(b => b.classList.remove('dn'));
  };

  cv.addEventListener('pointerdown', e => {
    EB.AU.ensure();
    if (!EB.inMatch || !EB.G || EB.G.paused || EB.G.replay) return;
    if (e.pointerType === 'mouse') {
      if (e.button === 0) { EB.IN.shot = true; EB.IN.shotTap = true; }
      else if (e.button === 2) { EB.IN.atk = true; EB.IN.atkTap = true; }
      return;
    }
    if (JOY.id !== null || e.clientX > EB.W * 0.6) return;
    JOY.id = e.pointerId; JOY.x0 = e.clientX; JOY.y0 = e.clientY;
    const j = $('#joy'); j.style.left = e.clientX + 'px'; j.style.top = e.clientY + 'px'; j.classList.add('on');
    $('#knob').style.transform = 'translate(0,0)';
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' || e.pointerId !== JOY.id) return;
    let dx = e.clientX - JOY.x0, dy = e.clientY - JOY.y0;
    const L = hyp(dx, dy), R = 52;
    if (L > R) {
      JOY.x0 += dx / L * (L - R); JOY.y0 += dy / L * (L - R);
      dx = dx / L * R; dy = dy / L * R;
      const j = $('#joy'); j.style.left = JOY.x0 + 'px'; j.style.top = JOY.y0 + 'px';
    }
    EB.IN.jx = dx / R; EB.IN.jy = dy / R;
    $('#knob').style.transform = `translate(${dx}px,${dy}px)`;
  });
  function joyEnd(e) {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) EB.IN.shot = false;
      else if (e.button === 2) EB.IN.atk = false;
      return;
    }
    if (e.pointerId !== JOY.id) return;
    JOY.id = null; EB.IN.jx = EB.IN.jy = 0; $('#joy').classList.remove('on');
  }
  cv.addEventListener('pointerup', joyEnd);
  cv.addEventListener('pointercancel', joyEnd);
  cv.addEventListener('contextmenu', e => e.preventDefault());

  function holdBtn(sel, on, off) {
    const b = $(sel); if (!b) return;
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); EB.AU.ensure(); b.classList.add('dn');
      try { b.setPointerCapture(e.pointerId); } catch (er) {}
      on();
    });
    const up = () => { b.classList.remove('dn'); if (off) off(); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  }
  holdBtn('#bAtk', () => { EB.IN.atk = true; EB.IN.atkTap = true; }, () => EB.IN.atk = false);
  holdBtn('#bShot', () => { EB.IN.shot = true; EB.IN.shotTap = true; }, () => EB.IN.shot = false);
  holdBtn('#bSkill', () => EB.IN.skillQ = true);
  holdBtn('#bGuard', () => { EB.IN.guard = true; EB.IN.guardTap = true; }, () => EB.IN.guard = false);
  holdBtn('#bMagic', () => EB.IN.magicQ = true);

  function keyVec() {
    const kb = keyBindings(), IN = EB.IN;
    IN.kTurn = (KEYS.has(kb.right) ? 1 : 0) - (KEYS.has(kb.left) ? 1 : 0);
    IN.kFwd = KEYS.has(kb.up) ? 1 : 0;
    IN.kBack = KEYS.has(kb.down);
    IN.kMX = (KEYS.has(kb.right) ? 1 : 0) - (KEYS.has(kb.left) ? 1 : 0);
    IN.kMY = (KEYS.has(kb.down) ? 1 : 0) - (KEYS.has(kb.up) ? 1 : 0);
    IN.kRun = KEYS.has(kb.run);
    IN.kAtk = KEYS.has(kb.melee);
    IN.kShot = KEYS.has(kb.shot);
    IN.kGuard = KEYS.has(kb.guard);
  }

  EB.hudFn = function hudFn(fn) {
    if (!EB.inMatch || !EB.G) return;
    if (fn === 1) { EB.G.paused = true; if (EB.renderHelp) EB.renderHelp(); EB.openOl('#olHelp'); }
    else if (fn === 2) { EB.G.paused = true; if (EB.renderSet) EB.renderSet(); EB.openOl('#olSet'); }
    else if (fn === 3) {
      EB.S.set.ctrlMode = EB.S.set.ctrlMode === 'type1' ? 'type2' : 'type1'; EB.save();
      EB.toast(`操控已切換：${EB.S.set.ctrlMode === 'type1' ? '型別 1（八方向）' : '型別 2（經典轉身）'}`);
    } else if (fn === 4) { if (EB.toggleBoard) EB.toggleBoard(); }
    else if (fn === 5) {
      const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'element-brawl-battle.png'; a.click();
      EB.toast('已儲存對戰截圖！');
    } else if (fn === 6) {
      EB.S.set.sfx = !EB.S.set.sfx; EB.S.set.bgm = EB.S.set.sfx; EB.save(); EB.AU.apply();
      EB.toast(EB.S.set.sfx ? '🔊 已開啟音效與音樂' : '🔇 已靜音');
    } else if (fn === 7) { const ep = $('#emotePop'); if (ep) ep.classList.toggle('on'); }
    else if (fn === 8) { EB.toast('對戰中無法開啟我的卡片'); }
    else if (fn === 9) { if (EB.lastStart && !EB.G.replay) EB.startGame(EB.lastStart.mode, EB.lastStart.opts); }
    else if (fn === 10) { EB.pauseGame(); }
  };

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0'].includes(k)) { e.preventDefault(); return; }
    const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    if (typing) return;

    // 彈窗開啟時按 Escape 關閉頂層彈窗
    if (EB.anyOl()) {
      if (k === 'escape') {
        const ols = $$('.ol.on'); const top = ols[ols.length - 1];
        if (top && !top.querySelector('[data-close]') && top.id !== 'olPause') return;
        e.preventDefault();
        if (top.id === 'olPause') { EB.closeOl('#olPause'); if (EB.G) EB.G.paused = false; }
        else { EB.closeOl('#' + top.id); if (EB.inMatch && EB.G && !EB.anyOl()) EB.G.paused = false; }
      }
      return;
    }

    // 房間準備熱鍵（F12 準備、F2-F8 快捷列、Esc 離開）
    if (!EB.inMatch && $('#scrRoom') && $('#scrRoom').classList.contains('on')) {
      const rmMap = { f12: '#bRmStart', f2: '#bRmSet', f3: '#bRmModeMap', f4: '#bRmScrolls', f5: '#bRmSnap', f6: '#bRmBots', f7: '#bRmDiff', f8: '#bRmCards' };
      if (rmMap[k]) { e.preventDefault(); const b = $(rmMap[k]); if (b) b.click(); return; }
      if (k === 'escape') {
        e.preventDefault();
        const openPop = $('#rmCharStrip.open, #rmCardPicker.open');
        if (openPop && $('#rmStageCv')) $('#rmStageCv').click();
        else { const lb = $('#bLeaveRoom'); if (lb) lb.click(); }
        return;
      }
    }

    if (!EB.inMatch || !EB.G) return;
    if (EB.G.replay) {
      if (k === ' ') { e.preventDefault(); EB.PLAY.paused = !EB.PLAY.paused; EB.HUD.updateReplayUI(); }
      if (k === 'escape') EB.quitMatch();
      return;
    }
    if (k === 'escape' || k === 'p') { EB.pauseGame(); return; }
    if (k === 'tab') { e.preventDefault(); if (!e.repeat && EB.toggleBoard) EB.toggleBoard(true); return; }
    if (/^f([1-9]|10)$/.test(k)) {
      e.preventDefault();
      if (!e.repeat) EB.hudFn(+k.slice(1));
      return;
    }
    const kb = keyBindings();
    const matchHeld = [kb.up, kb.down, kb.left, kb.right, kb.run, kb.melee, kb.shot, kb.guard];
    if (matchHeld.includes(k)) {
      if (!e.repeat) {
        if (k === kb.melee) EB.IN.atkTap = true;
        if (k === kb.shot) EB.IN.shotTap = true;
        if (k === kb.guard) EB.IN.guardTap = true;
      }
      KEYS.add(k); keyVec(); e.preventDefault();
    }
    if (!e.repeat) {
      if (k === kb.magic) EB.IN.magicQ = true;
      if (k === kb.skill) EB.IN.skillQ = true;
      if (k === kb.sc1) EB.IN.scrollQ = 0;
      if (k === kb.sc2) EB.IN.scrollQ = 1;
      if (k === kb.sc3) EB.IN.scrollQ = 2;
    }
  });
  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    if (k === 'tab') { e.preventDefault(); if (EB.toggleBoard) EB.toggleBoard(false); }
    KEYS.delete(k); keyVec();
  });
  window.addEventListener('blur', resetInput);

  // WEB-26：擋縮放與選字（允許輸入框正常選字、貼上與雙擊）
  const isField = e => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => { if (!isField(e)) e.preventDefault(); });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  document.addEventListener('selectstart', e => { if (!isField(e)) e.preventDefault(); });
  document.addEventListener('contextmenu', e => { if (!isField(e)) e.preventDefault(); });
  ['pointerdown', 'touchend', 'keydown'].forEach(ev => window.addEventListener(ev, () => {
    if (EB.AU.ctx && EB.AU.needReset) EB.AU.make();
  }, true));

  /* ---------- 螢幕長亮 & 版本自動檢查 ---------- */
  EB.requestWake = async function requestWake() {
    try {
      if ('wakeLock' in navigator && !wake) {
        wake = await navigator.wakeLock.request('screen');
        wake.addEventListener('release', () => { wake = null; });
      }
    } catch (e) { wake = null; }
  };
  EB.releaseWake = function releaseWake() { try { if (wake) wake.release(); } catch (e) {} wake = null; };

  EB.verCheck = function verCheck() {
    if (EB.VER === 'dev' || location.protocol === 'file:') return;
    fetch(location.pathname + '?vcheck=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => {
      const m = t.match(/__EB_VER='([0-9A-Za-z-]+)'/);
      if (m && m[1] !== EB.VER) { pendingVer = m[1]; EB.tryReload(); }
    }).catch(() => {});
  };
  EB.tryReload = function tryReload() {
    if (!pendingVer || EB.inMatch || EB.anyOl()) return;
    try {
      const k = 'eb_rl_' + pendingVer, t = +sessionStorage.getItem(k) || 0;
      if (Date.now() - t < 120000) return;
      sessionStorage.setItem(k, String(Date.now()));
    } catch (e) {}
    EB.save();
    location.replace(location.pathname + '?v=' + pendingVer);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { EB.AU.hiddenAt = performance.now(); EB.save(); EB.pauseGame(); resetInput(); }
    else {
      if (performance.now() - EB.AU.hiddenAt > 1500) EB.AU.needReset = true;
      EB.resize(); EB.verCheck(); if (EB.inMatch) EB.requestWake();
    }
  });
  window.addEventListener('pageshow', e => { if (e.persisted) { EB.AU.needReset = true; EB.resize(); } });
  window.addEventListener('pagehide', EB.save);
  window.addEventListener('resize', EB.resize);
  window.addEventListener('orientationchange', () => setTimeout(EB.resize, 120));

  /* ---------- 主迴圈 ---------- */
  let lastT = performance.now(), workAvg = 0, slowT = 0, fpsCnt = 0, fpsLast = performance.now();
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000)); lastT = t; EB.NOW = t / 1000;
    const t0 = performance.now(), G = EB.G;
    fpsCnt++;
    if (t - fpsLast >= 500) {
      const hf = $('#hFps');
      if (hf && EB.inMatch && EB.S && EB.S.set && EB.S.set.showFps) {
        hf.textContent = Math.round(fpsCnt * 1000 / (t - fpsLast)) + ' FPS';
        hf.classList.add('on');
      } else if (hf && hf.classList.contains('on')) hf.classList.remove('on');
      fpsCnt = 0; fpsLast = t;
    }

    if (EB.inMatch && G) {
      if (G.replay) {
        EB.PLAY.step(dt);
        EB.camUpdate(dt);
        EB.HUD.update(dt);
        EB.render();
      } else {
        let gdt = dt;
        if (G.hs > 0) { G.hs -= dt; gdt = 0; }
        else if (G.slowT > 0) { G.slowT -= dt; gdt = dt * 0.3; }
        if (gdt > 1 / 45) { EB.update(gdt / 2); EB.update(gdt / 2); }
        else if (gdt > 0) EB.update(gdt);
        if (!EB.G) return;
        EB.camUpdate(dt);
        EB.HUD.update(dt);
        const hide = EB.anyOl() && performance.now() - EB.olAt > 450; // GAME-21
        if (!hide || EB.needDraw) { EB.render(); EB.needDraw = false; }
      }
    } else if (!EB.anyOl()) {
      const ch = CHM[EB.S.ch] || CH[0], pal = EB.S.palettes[ch.id] || 0;
      if ($('#pv') && $('#scrLobby') && $('#scrLobby').classList.contains('on')) EB.drawPortrait($('#pv'), ch, pal, EB.NOW);
      else if ($('#cvChPv') && $('#scrChannel') && $('#scrChannel').classList.contains('on')) EB.drawPortrait($('#cvChPv'), ch, pal, EB.NOW, null, { transparent: true });
      else if ($('#scrRoom') && $('#scrRoom').classList.contains('on')) {
        if ($('#cvRoomChar')) EB.drawPortrait($('#cvRoomChar'), ch, pal, EB.NOW, null, { transparent: true });
        if (EB.renderRoomDiorama && $('#rmStageCv') && EB.curRoom) EB.renderRoomDiorama($('#rmStageCv'), EB.MAPM[EB.curRoom.map] || EB.MAPS[0], EB.curRoom, EB.NOW);
      }
    } else if (EB.drawActiveOverlayPortrait) {
      EB.drawActiveOverlayPortrait(EB.NOW);
    }

    const work = performance.now() - t0;
    workAvg = workAvg * 0.94 + work * 0.06;
    if (G && EB.inMatch && workAvg > 13 && G.q > 0.35) {
      slowT += dt;
      if (slowT > 1.2) { G.q = Math.max(0.35, G.q * 0.7); slowT = 0; }
    } else slowT = 0;
  }

  /* ---------- 平衡模擬器（GAME-06） ---------- */
  EB.sim = function sim(mode, n = 10, secs = 180, extra = {}) {
    const res = {};
    for (let i = 0; i < n; i++) {
      // 輪流揀全部角色參與模擬
      const opts = Object.assign({ headless: true }, extra);
      if ((mode === 'ffa' || mode === 'lucky3') && !extra.roster) {
        const offset = (i * 6) % CH.length;
        opts.roster = Array.from({ length: 6 }, (_, k) => CH[(offset + k) % CH.length]);
      }
      EB.newMatch(mode, opts);
      const dt = 1 / 30; let t = 0;
      while (!EB.G.over && t < secs + 5) { EB.update(dt); t += dt; }
      for (const f of EB.G.fighters) {
        if (f.def.mon) continue;
        const r = res[f.def.id] = res[f.def.id] || { n: 0, ko: 0, dead: 0, dmg: 0, win: 0 };
        r.n++; r.ko += f.kills; r.dead += f.deaths; r.dmg += f.dmgDone;
      }
      if (mode === 'ffa' || mode === 'lucky3') { const w = EB.rankFFA()[0]; if (w) res[w.def.id].win++; }
      if (mode === 'surv') res._wave = (res._wave || 0) + EB.G.wave;
      if (mode === 'soccer' || mode === 'hockey') res._goals = (res._goals || 0) + EB.G.score[0] + EB.G.score[1];
      if (['symbol', 'king', 'duel', 'dodgeball', 'crystal'].includes(mode)) {
        res._s0 = (res._s0 || 0) + Math.round(EB.G.score[0]);
        res._s1 = (res._s1 || 0) + Math.round(EB.G.score[1]);
      }
    }
    EB.G = null;
    return res;
  };

  /* ---------- 開機啟動 ---------- */
  EB.loadSave();
  if (EB.applySkyBackdrop) EB.applySkyBackdrop();
  document.documentElement.classList.toggle('lite', !!(EB.S.set && EB.S.set.lite));
  $$('[data-ver]').forEach(e => e.textContent = 'v' + EB.VER);
  EB.resize();
  requestAnimationFrame(frame);
  EB.verCheck();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { EB.needDraw = true; });
  EB.loadArt();
  if (EB.loadAudioPack) EB.loadAudioPack();
})();
