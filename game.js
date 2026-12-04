// Sprout Runner — an endless runner.
// Character images are loaded from ./images (see README.md). Any missing image
// falls back to the next option, and finally to a drawn placeholder.
(() => {
  'use strict';

  // ---------- Config ----------
  const W = 800, H = 260, GROUND = 222;
  const PLAYER_X = 70, PLAYER_W = 60, PLAYER_H = 60, DUCK_H = 38;
  const GRAVITY = 2500, JUMP_V = -760, HOLD_GRAVITY_SCALE = 0.5, FAST_FALL = 5000;
  const HOLD_TIME = 0.12; // holding jump only boosts this long, so the highest jump stays on screen
  const START_SPEED = 380, MAX_SPEED = 950, ACCEL = 7;
  const JUMP_BUFFER = 0.13;      // seconds a jump press is remembered before landing
  const BERRY_POINTS = 10, STREAK_BONUS = 50, STREAK_LEN = 5;
  const CLOSE_CALL_PX = 14, CLOSE_CALL_POINTS = 5, SHIELD_MIN_SCORE = 250;
  const FLIP_IMAGES = true; // images face left; flip so the character runs right

  // ---------- Canvas ----------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.imageSmoothingEnabled = true;
  }
  resize(); window.addEventListener('resize', resize);

  // ---------- Images ----------
  // Character "skins". Folder skins are local files (git-ignored, so they only exist when
  // playing from your own computer). "custom" is a character loaded into this browser
  // (saved on the device only; never uploaded). "sprout" is the built-in drawn placeholder.
  const FRAMES = ['character', 'run1', 'run2', 'jump', 'duck', 'dead'];
  const SHEET_CELL_RATIO = 280 / 220; // sprite sheet: 6 cells in a row, each 280x220
  const FOLDER_SKINS = [
    { id: 'teal', label: 'Teal', dir: 'characters/teal/' },
    { id: 'pink', label: 'Pink', dir: 'characters/pink/' },
    { id: 'classic', label: 'Classic', dir: 'images/' },
  ];
  const SKIN_ORDER = ['teal', 'pink', 'classic', 'custom', 'sprout'];
  const SKIN_LABELS = { teal: 'Teal', pink: 'Pink', classic: 'Classic', custom: 'My upload', sprout: 'Sprout' };
  const skins = { teal: {}, pink: {}, classic: {}, custom: {}, sprout: {} };
  const custom = skins.custom;
  let selectedSkin = null;
  try { selectedSkin = localStorage.getItem('bulba-skin'); } catch (e) {}
  const skinReady = id => id === 'sprout' || Object.keys(skins[id] || {}).length > 0;
  function activeSkin() {
    if (selectedSkin && skinReady(selectedSkin)) return selectedSkin;
    return SKIN_ORDER.find(skinReady);
  }
  for (const s of FOLDER_SKINS) {
    for (const name of FRAMES) {
      const i = new Image();
      i.onload = () => { skins[s.id][name] = i; scheduleUi(); };
      i.src = s.dir + name + '.png';
    }
  }
  const pick = (...names) => {
    const set = skins[activeSkin()];
    for (const n of names) if (set[n]) return set[n];
    return null;
  };
  function selectSkin(id) {
    selectedSkin = id;
    try { localStorage.setItem('bulba-skin', id); } catch (e) {}
    refreshUi();
  }

  // Crop a region to its non-transparent bounds so every frame is scaled the same way.
  function trimmed(src, sx, sy, sw, sh) {
    const c = document.createElement('canvas'); c.width = sw; c.height = sh;
    const g = c.getContext('2d'); g.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    const d = g.getImageData(0, 0, sw, sh).data;
    let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      if (d[(y * sw + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
    o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
    return o;
  }
  function applyCustom(dataUrl) {
    return new Promise(resolve => {
      const i = new Image();
      i.onload = () => {
        for (const k of Object.keys(custom)) delete custom[k];
        const cells = Math.round(i.width / (i.height * SHEET_CELL_RATIO));
        if (cells === FRAMES.length) {
          const cw = i.width / cells;
          FRAMES.forEach((n, idx) => { const f = trimmed(i, idx * cw, 0, cw, i.height); if (f) custom[n] = f; });
        } else {
          const f = trimmed(i, 0, 0, i.width, i.height); // any single picture becomes the character
          if (f) custom.character = f;
        }
        resolve(true);
      };
      i.onerror = () => resolve(false);
      i.src = dataUrl;
    });
  }
  try { const saved = localStorage.getItem('bulba-character'); if (saved) applyCustom(saved); } catch (e) {}

  const picker = document.getElementById('char-file');
  const resetBtn = document.getElementById('char-reset');
  const status = document.getElementById('char-status');
  const skinBar = document.getElementById('skin-picker');
  const setStatus = msg => { if (status) status.textContent = msg; };
  let uiTimer = 0;
  function scheduleUi() { clearTimeout(uiTimer); uiTimer = setTimeout(refreshUi, 50); }
  function refreshUi() {
    const has = Object.keys(custom).length > 0;
    if (resetBtn) resetBtn.hidden = !has;
    setStatus(has ? 'Your upload is saved in this browser only.' : '');
    if (!skinBar) return;
    const available = SKIN_ORDER.filter(skinReady);
    const active = activeSkin();
    skinBar.hidden = available.length < 2;
    const key = available.join(',');
    if (skinBar.dataset.skins !== key) { // rebuild only when the set of characters changes
      skinBar.dataset.skins = key;
      skinBar.replaceChildren(...available.map(id => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = SKIN_LABELS[id]; b.dataset.skin = id;
        b.addEventListener('click', () => { selectSkin(id); b.blur(); });
        return b;
      }));
    }
    for (const b of skinBar.children) b.setAttribute('aria-pressed', String(b.dataset.skin === active));
  }
  if (picker) picker.addEventListener('change', () => {
    const file = picker.files && picker.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const ok = await applyCustom(reader.result);
      if (!ok) { setStatus('That file could not be read as an image.'); return; }
      try { localStorage.setItem('bulba-character', reader.result); selectSkin('custom'); }
      catch (e) { selectSkin('custom'); setStatus('Loaded, but too big to save. It will reset when you reload.'); }
      picker.value = ''; picker.blur();
    };
    reader.readAsDataURL(file);
  });
  if (resetBtn) resetBtn.addEventListener('click', () => {
    for (const k of Object.keys(custom)) delete custom[k];
    try { localStorage.removeItem('bulba-character'); } catch (e) {}
    refreshUi(); resetBtn.blur();
  });
  setTimeout(refreshUi, 300);

  // ---------- Audio ----------
  let actx = null, muted = false;
  try { muted = localStorage.getItem('bulba-muted') === '1'; } catch (e) {}
  function beep(freq, dur, type = 'square', vol = 0.06, slide = 0) {
    if (muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
    } catch (e) {}
  }
  const sfx = {
    jump: () => beep(520, 0.12, 'square', 0.05, 1.6),
    point: () => { beep(880, 0.08); setTimeout(() => beep(1320, 0.12), 80); },
    berry: n => beep(700 + n * 90, 0.07, 'triangle', 0.07, 1.3),
    streak: () => { [660, 880, 1100, 1320].forEach((f, i) => setTimeout(() => beep(f, 0.08, 'triangle', 0.06), i * 60)); },
    hit: () => beep(220, 0.35, 'sawtooth', 0.08, 0.3),
    best: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.12, 'triangle', 0.07), 350 + i * 90)); },
  };

  // ---------- State ----------
  let hi = 0, bestDist = 0;
  try { hi = +localStorage.getItem('bulba-hi') || 0; bestDist = +localStorage.getItem('bulba-bestdist') || 0; } catch (e) {}
  let state, player, obstacles, berries, particles, popups, clouds, hills, mountains;
  let nextSpawn, speed, dist, bonus, streak, t, flash, nightT, shake, newBest, jumpBuffer;
  let stats, passedBest, invuln, shields;
  const keys = { jump: false, down: false };
  const score = () => Math.floor(dist / 40) + bonus;

  function reset() {
    state = state === undefined ? 'title' : 'play';
    player = { y: 0, vy: 0, ducking: false, onGround: true, anim: 0, shield: false };
    obstacles = []; berries = []; particles = []; popups = [];
    speed = START_SPEED; dist = 0; bonus = 0; streak = 0; t = 0; flash = 0; nightT = 0;
    shake = 0; newBest = false; jumpBuffer = 0;
    stats = { berries: 0, close: 0 }; passedBest = false; invuln = 0; shields = [];
    nextSpawn = 500;
    clouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 190 + Math.random() * 80, y: 25 + Math.random() * 60, s: 0.6 + Math.random() * 0.6 }));
    mountains = Array.from({ length: 7 }, (_, i) => ({ x: i * 150, h: 50 + Math.random() * 50, w: 160 + Math.random() * 80 }));
    hills = Array.from({ length: 6 }, (_, i) => ({ x: i * 180, h: 30 + Math.random() * 40, w: 160 + Math.random() * 120 }));
  }
  reset();

  // ---------- Input ----------
  function tryJump() {
    if (player.onGround && !player.ducking) {
      player.vy = JUMP_V; player.onGround = false; player.air = 0; jumpBuffer = 0; sfx.jump();
      return true;
    }
    return false;
  }
  function pressJump() {
    if (state === 'title') state = 'play';
    else if (state === 'paused') { state = 'play'; return; }
    else if (state === 'over') { if (t > 0.6) reset(); return; }
    keys.jump = true;
    if (!tryJump()) jumpBuffer = JUMP_BUFFER;
  }
  function togglePause() {
    if (state === 'play') state = 'paused';
    else if (state === 'paused') state = 'play';
  }
  function pauseIfPlaying() { if (state === 'play') state = 'paused'; keys.jump = keys.down = false; }

  window.addEventListener('keydown', e => {
    if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); if (!e.repeat) pressJump(); else keys.jump = true; }
    if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); keys.down = true; }
    if (e.code === 'KeyM') { muted = !muted; try { localStorage.setItem('bulba-muted', muted ? '1' : '0'); } catch (err) {} }
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  });
  window.addEventListener('keyup', e => {
    if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) keys.jump = false;
    if (['ArrowDown', 'KeyS'].includes(e.code)) keys.down = false;
  });
  // Touch/mouse: hold the left third of the game to duck, tap anywhere else to jump.
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const onDuckZone = (e.clientX - r.left) / r.width < 1 / 3;
    if (onDuckZone && state === 'play') keys.down = true;
    else pressJump();
  });
  const release = () => { keys.jump = false; keys.down = false; };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('blur', pauseIfPlaying);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseIfPlaying(); });

  // ---------- Spawning ----------
  function spawn() {
    const r = Math.random();
    if (speed > 520 && r < 0.28) {
      // flying beetle: high (run under), mid (duck), low (jump)
      const lvl = [GROUND - 92, GROUND - 58, GROUND - 26][Math.floor(Math.random() * 3)];
      obstacles.push({ kind: 'bug', x: W + 20, y: lvl - 24, w: 40, h: 24, phase: Math.random() * 6 });
    } else {
      const big = Math.random() < 0.4;
      const n = 1 + Math.floor(Math.random() * (speed > 600 ? 3 : 2));
      const w = big ? 34 : 26, h = big ? 52 : 38;
      for (let i = 0; i < n; i++) {
        obstacles.push({ kind: big ? 'thorn' : 'rock', x: W + 20 + i * (w - 4), y: GROUND - h + (i % 2 ? 4 : 0), w, h: h - (i % 2 ? 4 : 0) });
      }
    }
    const minGap = 260 + speed * 0.45;
    nextSpawn = minGap + Math.random() * (minGap * 0.9);

    // rare shield power-up
    if (score() > SHIELD_MIN_SCORE && !player.shield && shields.length === 0 && Math.random() < 0.06) {
      shields.push({ x: W + 20 + nextSpawn * 0.5, y: GROUND - 70, bob: 0 });
      return;
    }
    // berries in the gap before the next obstacle, either low (run through) or in a jump arc
    if (Math.random() < 0.45) {
      const startX = W + 20 + nextSpawn * 0.35;
      if (Math.random() < 0.5) {
        for (let i = 0; i < 3; i++) berries.push({ x: startX + i * 32, y: GROUND - 26, bob: i });
      } else {
        for (let i = 0; i < 5; i++) berries.push({ x: startX + i * 30, y: GROUND - 60 - Math.sin((i / 4) * Math.PI) * 60, bob: i });
      }
    }
  }

  // ---------- Update ----------
  function hitbox() {
    const h = player.ducking ? DUCK_H : PLAYER_H;
    const top = GROUND - h + player.y;
    return { x: PLAYER_X + 12, y: top + 8, w: PLAYER_W - 24, h: h - 12 }; // forgiving inset
  }
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function update(dt) {
    t += dt;
    shake = Math.max(0, shake - dt);
    for (const c of clouds) { c.x -= (state === 'play' ? speed : 40) * 0.08 * c.s * dt; if (c.x < -80) { c.x = W + Math.random() * 100; c.y = 25 + Math.random() * 60; } }
    for (const p of popups) { p.y -= 30 * dt; p.life -= dt; }
    popups = popups.filter(p => p.life > 0);
    if (state === 'paused') return;
    if (state !== 'play') { updateParticles(dt); return; }

    speed = Math.min(MAX_SPEED, speed + ACCEL * dt);
    const before = score();
    dist += speed * dt;
    if (Math.floor(score() / 100) > Math.floor(before / 100)) { sfx.point(); flash = 1; }
    flash = Math.max(0, flash - dt * 1.5);
    const wantNight = Math.floor(score() / 700) % 2 === 1;
    nightT += ((wantNight ? 1 : 0) - nightT) * Math.min(1, dt * 1.2);

    for (const m of mountains) { m.x -= speed * 0.1 * dt; if (m.x + m.w < 0) { m.x += 7 * 150; m.h = 50 + Math.random() * 50; } }
    for (const hl of hills) { hl.x -= speed * 0.25 * dt; if (hl.x + hl.w < 0) { hl.x += 6 * 180; hl.h = 30 + Math.random() * 40; } }

    if (AUTOPLAY) autoplay();

    // player physics
    jumpBuffer = Math.max(0, jumpBuffer - dt);
    player.ducking = keys.down && player.onGround;
    if (!player.onGround) {
      let g = GRAVITY;
      player.air += dt;
      if (keys.jump && player.vy < 0 && player.air < HOLD_TIME) g *= HOLD_GRAVITY_SCALE;
      if (keys.down) g = FAST_FALL;
      player.vy += g * dt;
      player.y += player.vy * dt;
      if (player.y >= 0) {
        player.y = 0; player.vy = 0; player.onGround = true;
        dust(6);
        if (jumpBuffer > 0 && !keys.down) tryJump();
      }
    }
    player.anim += dt * speed / 40;
    if (player.onGround && Math.random() < dt * 12) dust(1);

    // obstacles
    nextSpawn -= speed * dt;
    if (nextSpawn <= 0) spawn();
    for (const o of obstacles) { o.x -= speed * dt * (o.kind === 'bug' ? 1.08 : 1); if (o.phase !== undefined) o.phase += dt * 30; }
    obstacles = obstacles.filter(o => o.x + o.w > -20 && !o.dead);
    invuln = Math.max(0, invuln - dt);

    // passing your best distance
    if (!passedBest && bestDist > 0 && dist > bestDist) {
      passedBest = true; sfx.streak();
      popups.push({ x: W / 2, y: 70, text: 'YOU PASSED YOUR BEST!', life: 1.6, big: true });
    }

    // berries
    const pb = hitbox();
    for (const b of berries) {
      b.x -= speed * dt; b.bob += dt * 4;
      if (!b.got && overlap(pb, { x: b.x - 9, y: b.y - 9, w: 18, h: 18 })) collect(b);
    }
    berries = berries.filter(b => !b.got && b.x > -20);
    for (const s of shields) {
      s.x -= speed * dt; s.bob += dt * 3;
      if (!s.got && overlap(pb, { x: s.x - 12, y: s.y - 12, w: 24, h: 24 })) {
        s.got = true; player.shield = true; sfx.streak();
        popups.push({ x: s.x, y: s.y - 20, text: 'SHIELD!', life: 1, big: true });
      }
    }
    shields = shields.filter(s => !s.got && s.x > -30);

    for (const o of obstacles) {
      const ob = o.kind === 'bug' ? { x: o.x + 4, y: o.y + 4, w: o.w - 8, h: o.h - 8 } : { x: o.x + 4, y: o.y + 6, w: o.w - 8, h: o.h - 6 };
      if (overlap(pb, ob)) {
        if (invuln > 0) continue;
        if (player.shield) { breakShield(o); continue; }
        gameOver(); break;
      }
      // close calls: track the tightest vertical clearance while horizontally overlapping
      if (pb.x < ob.x + ob.w && pb.x + pb.w > ob.x) {
        const gap = o.kind === 'bug' ? Math.min(Math.abs(ob.y - (pb.y + pb.h)), Math.abs(pb.y - (ob.y + ob.h))) : ob.y - (pb.y + pb.h);
        o.minGap = Math.min(o.minGap === undefined ? 1e9 : o.minGap, gap);
      } else if (o.minGap !== undefined && !o.judged && ob.x + ob.w < pb.x) {
        o.judged = true;
        if (o.minGap >= 0 && o.minGap < CLOSE_CALL_PX && invuln === 0) {
          stats.close++; bonus += CLOSE_CALL_POINTS;
          beep(1200, 0.05, 'triangle', 0.05, 1.4);
          popups.push({ x: PLAYER_X + 30, y: pb.y - 14, text: 'CLOSE! +' + CLOSE_CALL_POINTS, life: 0.7 });
        }
      }
    }
    updateParticles(dt);
  }

  function breakShield(o) {
    player.shield = false; invuln = 1.2; shake = 0.2; o.dead = true;
    beep(330, 0.25, 'triangle', 0.08, 0.5);
    popups.push({ x: PLAYER_X + 30, y: GROUND - PLAYER_H - 10, text: 'SAVED!', life: 1, big: true });
    for (let i = 0; i < 16; i++) particles.push({ x: o.x + o.w / 2, y: o.y + o.h / 2, vx: (Math.random() - .3) * 400, vy: -Math.random() * 300, life: 0.6, spark: true });
  }

  // Test helper: add ?autoplay to the URL and a simple bot plays (used to exercise features).
  const AUTOPLAY = /[?&]autoplay\b/.test(location.search);
  function autoplay() {
    const next = obstacles.find(o => o.x + o.w > PLAYER_X + 10);
    keys.down = false; keys.jump = false;
    if (!next) return;
    const lead = next.x - (PLAYER_X + PLAYER_W);
    const reach = speed * 0.16;
    if (next.kind === 'bug' && next.y + next.h <= GROUND - PLAYER_H + 8) return; // high bug: run under
    if (next.kind === 'bug' && next.y + next.h <= GROUND - DUCK_H + 4) { if (lead < reach * 1.4) keys.down = true; return; }
    if (lead < reach && lead > -10 && player.onGround) { keys.jump = true; tryJump(); }
    else if (!player.onGround && player.vy < 0 && lead < reach * 2) keys.jump = true;
  }

  function collect(b) {
    b.got = true;
    stats.berries++;
    streak++;
    bonus += BERRY_POINTS;
    sfx.berry(streak % STREAK_LEN);
    popups.push({ x: b.x, y: b.y - 12, text: '+' + BERRY_POINTS, life: 0.6 });
    for (let i = 0; i < 5; i++) particles.push({ x: b.x, y: b.y, vx: (Math.random() - .5) * 160, vy: -Math.random() * 160, life: 0.35, spark: true });
    if (streak % STREAK_LEN === 0) {
      bonus += STREAK_BONUS;
      sfx.streak();
      popups.push({ x: PLAYER_X + 30, y: GROUND - PLAYER_H - 20 + player.y, text: 'STREAK +' + STREAK_BONUS, life: 1, big: true });
    }
  }

  function gameOver() {
    state = 'over'; t = 0; shake = 0.35; sfx.hit();
    const s = score();
    if (dist > bestDist) { bestDist = dist; try { localStorage.setItem('bulba-bestdist', Math.round(bestDist)); } catch (e) {} }
    if (s > hi) {
      newBest = hi > 0; hi = s;
      try { localStorage.setItem('bulba-hi', hi); } catch (e) {}
      if (newBest) sfx.best();
    }
    for (let i = 0; i < 14; i++) particles.push({ x: PLAYER_X + 30, y: GROUND - 30 + player.y, vx: (Math.random() - .5) * 300, vy: -Math.random() * 300, life: 0.8, leaf: true });
  }

  function dust(n) {
    for (let i = 0; i < n; i++) particles.push({ x: PLAYER_X + 14 + Math.random() * 10, y: GROUND - 2, vx: -60 - Math.random() * 80, vy: -Math.random() * 60, life: 0.4 + Math.random() * 0.3 });
  }
  function updateParticles(dt) {
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.leaf ? 500 : p.spark ? 300 : 200) * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
  }

  // ---------- Drawing ----------
  const lerp = (a, b, k) => a + (b - a) * k;
  function mix(c1, c2, k) {
    const a = c1.match(/\w\w/g).map(h => parseInt(h, 16)), b = c2.match(/\w\w/g).map(h => parseInt(h, 16));
    return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], k))).join(',')})`;
  }

  function drawBackground() {
    const k = nightT;
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, mix('#bfe3f2', '#1d2547', k));
    sky.addColorStop(1, mix('#f7f1dc', '#3c3a66', k));
    ctx.fillStyle = sky; ctx.fillRect(-20, -20, W + 40, H + 40);

    // sun / moon
    ctx.fillStyle = mix('#ffd36b', '#f1eedb', k);
    ctx.beginPath(); ctx.arc(660, 52, 22, 0, Math.PI * 2); ctx.fill();
    if (k > 0.05) {
      ctx.fillStyle = mix('#ffd36b', '#1d2547', k);
      ctx.beginPath(); ctx.arc(670, 46, 20 * k, 0, Math.PI * 2); ctx.fill(); // crescent
      ctx.fillStyle = `rgba(255,255,240,${k})`;
      for (let i = 0; i < 30; i++) { const sx = (i * 137) % W, sy = (i * 71) % 120; const tw = 0.5 + 0.5 * Math.sin(t * 2 + i); ctx.globalAlpha = k * tw; ctx.fillRect(sx, sy, 2, 2); }
      ctx.globalAlpha = 1;
    }

    // clouds
    ctx.fillStyle = `rgba(255,255,255,${lerp(0.9, 0.25, k)})`;
    for (const c of clouds) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 26 * c.s, 10 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 16 * c.s, c.y - 6 * c.s, 16 * c.s, 10 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - 14 * c.s, c.y - 3 * c.s, 12 * c.s, 8 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // distant mountains
    ctx.fillStyle = mix('#c7dccf', '#2a3358', k);
    for (const m of mountains) {
      ctx.beginPath(); ctx.moveTo(m.x, GROUND); ctx.lineTo(m.x + m.w / 2, GROUND - m.h - 20); ctx.lineTo(m.x + m.w, GROUND); ctx.fill();
    }

    // hills
    ctx.fillStyle = mix('#a9d39a', '#2c4a45', k);
    for (const hl of hills) {
      ctx.beginPath(); ctx.ellipse(hl.x + hl.w / 2, GROUND, hl.w / 2, hl.h, 0, Math.PI, 0); ctx.fill();
    }

    // ground
    ctx.fillStyle = mix('#7cbf5a', '#2f5a3a', k);
    ctx.fillRect(-20, GROUND, W + 40, 8);
    ctx.fillStyle = mix('#c9a86b', '#4a3f3a', k);
    ctx.fillRect(-20, GROUND + 8, W + 40, H - GROUND + 12);
    ctx.fillStyle = mix('#b08f55', '#3a312e', k);
    const off = dist % 60;
    for (let x = -off; x < W; x += 60) { ctx.fillRect(x + 10, GROUND + 18, 14, 3); ctx.fillRect(x + 40, GROUND + 28, 8, 3); }
    ctx.fillStyle = mix('#5ea845', '#244a30', k);
    const goff = dist % 23;
    for (let x = -goff; x < W; x += 23) { ctx.fillRect(x, GROUND - 3, 2, 3); ctx.fillRect(x + 4, GROUND - 5, 2, 5); }
  }

  // foreground grass tufts drawn over the player's feet for depth
  function drawForeground() {
    ctx.fillStyle = mix('#4f9a3c', '#1f3f29', nightT);
    const off = (dist * 1.15) % 130;
    for (let x = -off; x < W + 20; x += 130) {
      for (let j = 0; j < 4; j++) {
        const bx = x + j * 5, h = 7 + (j % 2) * 4;
        ctx.beginPath(); ctx.moveTo(bx, GROUND + 4); ctx.lineTo(bx + 2, GROUND + 4 - h); ctx.lineTo(bx + 4, GROUND + 4); ctx.fill();
      }
    }
  }

  function drawImageFit(im, x, y, w, h) {
    const s = Math.min(w / im.width, h / im.height);
    const dw = im.width * s, dh = im.height * s;
    const dx = x + (w - dw) / 2, dy = y + h - dh; // bottom-aligned
    if (FLIP_IMAGES) {
      ctx.save(); ctx.translate(dx + dw, dy); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, dw, dh); ctx.restore();
    } else ctx.drawImage(im, dx, dy, dw, dh);
  }

  function drawPlayer() {
    const ducking = player.ducking, dead = state === 'over';
    const frame = Math.floor(player.anim) % 2;
    const running = player.onGround && state === 'play';
    let w = PLAYER_W, h = ducking ? DUCK_H : PLAYER_H;
    let im;
    if (dead) im = pick('dead', 'jump', 'run1', 'character');
    else if (!player.onGround) im = pick('jump', 'run1', 'character');
    else if (ducking) im = pick('duck');
    else im = frame ? pick('run2', 'run1', 'character') : pick('run1', 'character');

    let x = PLAYER_X, y = GROUND - h + player.y;
    // procedural motion so even a single image feels alive
    let bob = 0, sx = 1, sy = 1;
    if (running && !ducking) { bob = Math.abs(Math.sin(player.anim * Math.PI)) * -4; sy = 1 + Math.sin(player.anim * Math.PI * 2) * 0.03; sx = 2 - sy; }
    if (!player.onGround) { const s = Math.max(-0.08, Math.min(0.08, player.vy / 9000)); sy = 1 - s; sx = 1 + s; }

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.15)';
    const shScale = 1 - Math.min(0.6, -player.y / 200);
    ctx.beginPath(); ctx.ellipse(x + w / 2, GROUND + 1, 22 * shScale, 4 * shScale, 0, 0, Math.PI * 2); ctx.fill();

    if (player.shield) {
      ctx.strokeStyle = `rgba(90,180,240,${0.55 + Math.sin(t * 6) * 0.2})`; ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(120,200,255,.15)';
      ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2 + bob, w * 0.62, h * 0.62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.save();
    ctx.translate(x + w / 2, y + h + bob);
    ctx.scale(sx, sy);
    if (dead) ctx.globalAlpha = 0.85;
    else if (invuln > 0 && Math.floor(invuln * 12) % 2) ctx.globalAlpha = 0.35;
    const base = pick('run1', 'character');
    if (ducking && !im && base) {
      // no duck image: stretch the standing image wide and low
      ctx.drawImage(base, -w * 0.65, -h, w * 1.3, h);
    } else if (im) {
      drawImageFit(im, -w / 2, -h, w, h);
    } else {
      drawPlaceholder(-w / 2, -h, w, h, frame, dead);
    }
    ctx.restore();
  }

  // Simple original placeholder: a round green seedling creature.
  function drawPlaceholder(x, y, w, h, frame, dead) {
    const cx = x + w / 2;
    ctx.fillStyle = '#4c8f5c';
    // smooth leg cycle instead of two hard frames
    const f = state === 'play' && player.onGround ? Math.sin(player.anim * Math.PI) * 4 : 0;
    ctx.beginPath(); ctx.ellipse(cx - 12 + f, y + h - 4, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 12 - f, y + h - 4, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6cc085';
    ctx.beginPath(); ctx.ellipse(cx, y + h * 0.6, w * 0.42, h * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3f7d45'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - 4, y + h * 0.26); ctx.quadraticCurveTo(cx - 6, y + h * 0.1, cx - 2, y + 2); ctx.stroke();
    ctx.fillStyle = '#8fd65e';
    ctx.beginPath(); ctx.ellipse(cx + 6, y + 4, 9, 4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx - 10, y + 7, 7, 3.5, 0.6, 0, Math.PI * 2); ctx.fill();
    const ex = cx + 10, ey = y + h * 0.52;
    if (dead) {
      ctx.strokeStyle = '#223'; ctx.lineWidth = 2;
      for (const dx of [0, 12]) { ctx.beginPath(); ctx.moveTo(ex + dx - 3, ey - 3); ctx.lineTo(ex + dx + 3, ey + 3); ctx.moveTo(ex + dx + 3, ey - 3); ctx.lineTo(ex + dx - 3, ey + 3); ctx.stroke(); }
    } else {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, 5, 0, Math.PI * 2); ctx.arc(ex + 12, ey, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#223';
      ctx.beginPath(); ctx.arc(ex + 1.5, ey, 2.5, 0, Math.PI * 2); ctx.arc(ex + 13.5, ey, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,120,140,.5)';
    ctx.beginPath(); ctx.ellipse(ex + 6, ey + 8, 4, 2, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawObstacle(o) {
    const k = nightT;
    if (o.kind === 'rock') {
      ctx.fillStyle = mix('#8b8f99', '#4d5063', k);
      ctx.beginPath();
      ctx.moveTo(o.x, o.y + o.h);
      ctx.lineTo(o.x + 3, o.y + o.h * 0.35);
      ctx.lineTo(o.x + o.w * 0.45, o.y);
      ctx.lineTo(o.x + o.w - 2, o.y + o.h * 0.3);
      ctx.lineTo(o.x + o.w, o.y + o.h);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = mix('#a9adb6', '#646880', k);
      ctx.beginPath(); ctx.moveTo(o.x + 6, o.y + o.h * 0.4); ctx.lineTo(o.x + o.w * 0.45, o.y + 4); ctx.lineTo(o.x + o.w * 0.55, o.y + o.h * 0.5); ctx.fill();
    } else if (o.kind === 'thorn') {
      ctx.fillStyle = mix('#6b4a8a', '#3d2c52', k);
      ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, o.y + o.h * 0.6, o.w / 2, o.h * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(o.x + o.w / 2 - 3, o.y + o.h * 0.7, 6, o.h * 0.3);
      ctx.fillStyle = mix('#e9e2f5', '#a99cc4', k);
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI + (i / 6) * Math.PI, r = o.w / 2;
        const px = o.x + o.w / 2 + Math.cos(a) * r, py = o.y + o.h * 0.6 + Math.sin(a) * o.h * 0.45;
        ctx.beginPath(); ctx.moveTo(px - 3, py + 2); ctx.lineTo(px + Math.cos(a) * 7, py + Math.sin(a) * 7); ctx.lineTo(px + 3, py + 2); ctx.fill();
      }
      ctx.fillStyle = mix('#ff7aa8', '#c25a80', k);
      ctx.beginPath(); ctx.arc(o.x + o.w * 0.35, o.y + o.h * 0.5, 3, 0, Math.PI * 2); ctx.arc(o.x + o.w * 0.65, o.y + o.h * 0.65, 3, 0, Math.PI * 2); ctx.fill();
    } else {
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2 + Math.sin(o.phase * 0.2) * 2;
      ctx.fillStyle = 'rgba(220,240,255,.7)';
      const wf = Math.sin(o.phase) * 6;
      ctx.beginPath(); ctx.ellipse(cx + 2, cy - 8 - wf * 0.5, 12, 5 + Math.abs(wf) * 0.5, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = mix('#e0693b', '#a3462a', k);
      ctx.beginPath(); ctx.ellipse(cx + 3, cy, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = mix('#2b2b33', '#16161c', k);
      ctx.beginPath(); ctx.arc(cx - 12, cy, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(cx + 2, cy - 10, 2, 20);
      ctx.beginPath(); ctx.arc(cx + 9, cy - 3, 2.5, 0, Math.PI * 2); ctx.arc(cx - 2, cy + 4, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx - 15, cy - 2, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBestFlag() {
    if (!bestDist || state === 'title') return;
    const x = PLAYER_X + PLAYER_W / 2 + (bestDist - dist);
    if (x < -20 || x > W + 20) return;
    ctx.fillStyle = mix('#7a5a3a', '#c9b89a', nightT);
    ctx.fillRect(x, GROUND - 56, 3, 56);
    const wave = Math.sin(t * 6) * 3;
    ctx.fillStyle = '#e8723a';
    ctx.beginPath(); ctx.moveTo(x + 3, GROUND - 56); ctx.lineTo(x + 30, GROUND - 49 + wave); ctx.lineTo(x + 3, GROUND - 40); ctx.fill();
    text('BEST', x + 14, GROUND - 64, 10, 'center', mix('#7a5a3a', '#e8e6f5', nightT));
  }

  function drawShieldItem(s) {
    const y = s.y + Math.sin(s.bob) * 4;
    ctx.fillStyle = 'rgba(120,200,255,.25)';
    ctx.beginPath(); ctx.arc(s.x, y, 15 + Math.sin(s.bob * 2) * 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4fb3e8';
    ctx.beginPath(); ctx.moveTo(s.x, y - 11); ctx.lineTo(s.x + 9, y - 6); ctx.lineTo(s.x + 7, y + 5); ctx.lineTo(s.x, y + 11); ctx.lineTo(s.x - 7, y + 5); ctx.lineTo(s.x - 9, y - 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillRect(s.x - 1.5, y - 6, 3, 12); ctx.fillRect(s.x - 5, y - 1.5, 10, 3);
  }

  function drawBerry(b) {
    const y = b.y + Math.sin(b.bob) * 2.5;
    ctx.fillStyle = 'rgba(255,240,200,.35)';
    ctx.beginPath(); ctx.arc(b.x, y, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = mix('#e8413f', '#c8343a', nightT);
    ctx.beginPath(); ctx.arc(b.x - 3, y + 1, 6, 0, Math.PI * 2); ctx.arc(b.x + 3, y + 2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.arc(b.x - 5, y - 1, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4e9b3a';
    ctx.beginPath(); ctx.ellipse(b.x + 2, y - 6, 5, 2.2, -0.5, 0, Math.PI * 2); ctx.fill();
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      if (p.leaf) { ctx.fillStyle = '#7cc25b'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 5, 2.5, p.x * 0.05, 0, Math.PI * 2); ctx.fill(); }
      else if (p.spark) { ctx.fillStyle = '#ffd36b'; ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
      else { ctx.fillStyle = mix('#d8c08e', '#5a4e48', nightT); ctx.fillRect(p.x, p.y, 3, 3); }
    }
    ctx.globalAlpha = 1;
  }

  function text(str, x, y, size, align = 'center', color) {
    ctx.font = `700 ${size}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = color || mix('#3b4a3a', '#e8e6f5', nightT);
    ctx.fillText(str, x, y);
  }

  function drawPopups() {
    for (const p of popups) {
      ctx.globalAlpha = Math.min(1, p.life * 2.5);
      text(p.text, p.x, p.y, p.big ? 16 : 13, 'center', p.big ? '#e8723a' : mix('#c23b3b', '#ff9a9a', nightT));
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    const pad = n => String(n).padStart(5, '0');
    const show = !(flash > 0 && Math.floor(flash * 8) % 2);
    if (show) text(pad(score()), W - 20, 24, 20, 'right');
    if (hi) text('HI ' + pad(hi), W - 110, 24, 20, 'right', mix('#7d8a7c', '#9c99b8', nightT));
    if (muted) text('MUTED', 20, 24, 12, 'left', mix('#7d8a7c', '#9c99b8', nightT));

    const overlay = () => { ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(0, 0, W, H); };
    if (state === 'title') {
      text('Sprout Runner', W / 2, 80, 32);
      text('Press Space or tap to start', W / 2, 118, 16);
      text('Grab berries · clear obstacles by a hair for bonus · find the rare shield', W / 2, 142, 13, 'center', mix('#7d8a7c', '#9c99b8', nightT));
    } else if (state === 'paused') {
      overlay();
      text('PAUSED', W / 2, 90, 28);
      text('Press P or tap to resume', W / 2, 124, 15);
    } else if (state === 'over') {
      text('G A M E   O V E R', W / 2, 74, 28);
      if (newBest) {
        const s = 1 + Math.sin(t * 8) * 0.05;
        ctx.save(); ctx.translate(W / 2, 108); ctx.scale(s, s); text('NEW BEST!', 0, 0, 20, 'center', '#e8723a'); ctx.restore();
      }
      const sy0 = newBest ? 136 : 110;
      text(`Berries ${stats.berries}   ·   Close calls ${stats.close}`, W / 2, sy0, 13, 'center', mix('#7d8a7c', '#9c99b8', nightT));
      if (t > 0.6) text('Press Space or tap to run again', W / 2, sy0 + 26, 15);
    }
  }

  // ---------- Loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    update(dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (shake > 0) {
      const m = shake * 18;
      ctx.translate((Math.random() - .5) * m, (Math.random() - .5) * m);
    }
    drawBackground();
    drawBestFlag();
    for (const b of berries) drawBerry(b);
    for (const s of shields) drawShieldItem(s);
    for (const o of obstacles) drawObstacle(o);
    drawPlayer();
    drawForeground();
    drawParticles();
    drawPopups();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawHUD();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
