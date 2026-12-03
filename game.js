// Bulbasaur Runner — an endless runner.
// Character images are loaded from ./images (see README.md). Any missing image
// falls back to the next option, and finally to a drawn placeholder.
(() => {
  'use strict';

  // ---------- Config ----------
  const W = 800, H = 260, GROUND = 222;
  const PLAYER_X = 70, PLAYER_W = 60, PLAYER_H = 60, DUCK_H = 38;
  const GRAVITY = 2500, JUMP_V = -760, HOLD_GRAVITY_SCALE = 0.5, FAST_FALL = 5000;
  const START_SPEED = 380, MAX_SPEED = 950, ACCEL = 7;
  const FLIP_IMAGES = true; // images face left; flip so the character runs right

  // ---------- Canvas ----------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }
  resize(); window.addEventListener('resize', resize);

  // ---------- Images ----------
  const img = {};
  function load(name) {
    return new Promise(res => {
      const i = new Image();
      i.onload = () => { img[name] = i; res(); };
      i.onerror = () => res();
      i.src = 'images/' + name + '.png';
    });
  }
  ['character', 'run1', 'run2', 'jump', 'duck', 'dead'].forEach(load);
  const pick = (...names) => { for (const n of names) if (img[n]) return img[n]; return null; };

  // ---------- Audio ----------
  let actx = null, muted = false;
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
    hit: () => beep(220, 0.35, 'sawtooth', 0.08, 0.3),
  };

  // ---------- State ----------
  let hi = 0; try { hi = +localStorage.getItem('bulba-hi') || 0; } catch (e) {}
  let state, player, obstacles, particles, clouds, hills, nextSpawn, speed, dist, t, flash, nightT;
  const keys = { jump: false, down: false };

  function reset() {
    state = state === undefined ? 'title' : 'play';
    player = { y: 0, vy: 0, ducking: false, onGround: true, anim: 0 };
    obstacles = []; particles = [];
    speed = START_SPEED; dist = 0; t = 0; flash = 0; nightT = 0;
    nextSpawn = 500;
    clouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 190 + Math.random() * 80, y: 25 + Math.random() * 60, s: 0.6 + Math.random() * 0.6 }));
    hills = Array.from({ length: 6 }, (_, i) => ({ x: i * 180, h: 30 + Math.random() * 40, w: 160 + Math.random() * 120 }));
  }
  reset();

  // ---------- Input ----------
  function pressJump() {
    if (state === 'title') { state = 'play'; }
    else if (state === 'over') { if (t > 0.5) reset(); return; }
    keys.jump = true;
    if (player.onGround && !player.ducking) {
      player.vy = JUMP_V; player.onGround = false; sfx.jump();
    }
  }
  window.addEventListener('keydown', e => {
    if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); if (!e.repeat) pressJump(); else keys.jump = true; }
    if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); keys.down = true; }
    if (e.code === 'KeyM') muted = !muted;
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

  // ---------- Obstacles ----------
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
  }

  // ---------- Update ----------
  function hitbox() {
    const h = player.ducking ? DUCK_H : PLAYER_H;
    const top = GROUND - h + player.y;
    // forgiving inset
    return { x: PLAYER_X + 12, y: top + 8, w: PLAYER_W - 24, h: h - 12 };
  }
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  function update(dt) {
    t += dt;
    for (const c of clouds) { c.x -= (state === 'play' ? speed : 40) * 0.08 * c.s * dt; if (c.x < -80) { c.x = W + Math.random() * 100; c.y = 25 + Math.random() * 60; } }
    if (state !== 'play') { updateParticles(dt); return; }

    speed = Math.min(MAX_SPEED, speed + ACCEL * dt);
    const prevScore = Math.floor(dist / 40);
    dist += speed * dt;
    const score = Math.floor(dist / 40);
    if (Math.floor(score / 100) > Math.floor(prevScore / 100)) { sfx.point(); flash = 1; }
    flash = Math.max(0, flash - dt * 1.5);
    const wantNight = Math.floor(score / 700) % 2 === 1;
    nightT += ((wantNight ? 1 : 0) - nightT) * Math.min(1, dt * 1.2);

    for (const hl of hills) { hl.x -= speed * 0.25 * dt; if (hl.x + hl.w < 0) { hl.x += 6 * 180; hl.h = 30 + Math.random() * 40; } }

    // player physics
    player.ducking = keys.down && player.onGround;
    if (!player.onGround) {
      let g = GRAVITY;
      if (keys.jump && player.vy < 0) g *= HOLD_GRAVITY_SCALE;
      if (keys.down) g = FAST_FALL;
      player.vy += g * dt;
      player.y += player.vy * dt;
      if (player.y >= 0) {
        player.y = 0; player.vy = 0; player.onGround = true;
        dust(6);
      }
    }
    player.anim += dt * speed / 40;
    if (player.onGround && Math.random() < dt * 12) dust(1);

    // obstacles
    nextSpawn -= speed * dt;
    if (nextSpawn <= 0) spawn();
    for (const o of obstacles) { o.x -= speed * dt * (o.kind === 'bug' ? 1.08 : 1); if (o.phase !== undefined) o.phase += dt * 30; }
    obstacles = obstacles.filter(o => o.x + o.w > -20);

    const pb = hitbox();
    for (const o of obstacles) {
      const ob = o.kind === 'bug' ? { x: o.x + 4, y: o.y + 4, w: o.w - 8, h: o.h - 8 } : { x: o.x + 4, y: o.y + 6, w: o.w - 8, h: o.h - 6 };
      if (overlap(pb, ob)) { gameOver(); break; }
    }
    updateParticles(dt);
  }

  function gameOver() {
    state = 'over'; t = 0; sfx.hit();
    const score = Math.floor(dist / 40);
    if (score > hi) { hi = score; try { localStorage.setItem('bulba-hi', hi); } catch (e) {} }
    for (let i = 0; i < 14; i++) particles.push({ x: PLAYER_X + 30, y: GROUND - 30 + player.y, vx: (Math.random() - .5) * 300, vy: -Math.random() * 300, life: 0.8, leaf: true });
  }

  function dust(n) {
    for (let i = 0; i < n; i++) particles.push({ x: PLAYER_X + 14 + Math.random() * 10, y: GROUND - 2, vx: -60 - Math.random() * 80, vy: -Math.random() * 60, life: 0.4 + Math.random() * 0.3 });
  }
  function updateParticles(dt) {
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.leaf ? 500 : 200) * dt; p.life -= dt; }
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
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    // sun / moon
    ctx.fillStyle = mix('#ffd36b', '#f1eedb', k);
    ctx.beginPath(); ctx.arc(660, 52, 22, 0, Math.PI * 2); ctx.fill();
    if (k > 0.05) {
      ctx.fillStyle = `rgba(255,255,240,${k})`;
      for (let i = 0; i < 30; i++) { const sx = (i * 137) % W, sy = (i * 71) % 120; ctx.fillRect(sx, sy, 2, 2); }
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

    // hills
    ctx.fillStyle = mix('#a9d39a', '#2c4a45', k);
    for (const hl of hills) {
      ctx.beginPath(); ctx.ellipse(hl.x + hl.w / 2, GROUND, hl.w / 2, hl.h, 0, Math.PI, 0); ctx.fill();
    }

    // ground
    ctx.fillStyle = mix('#7cbf5a', '#2f5a3a', k);
    ctx.fillRect(0, GROUND, W, 8);
    ctx.fillStyle = mix('#c9a86b', '#4a3f3a', k);
    ctx.fillRect(0, GROUND + 8, W, H - GROUND - 8);
    ctx.fillStyle = mix('#b08f55', '#3a312e', k);
    const off = dist % 60;
    for (let x = -off; x < W; x += 60) { ctx.fillRect(x + 10, GROUND + 18, 14, 3); ctx.fillRect(x + 40, GROUND + 28, 8, 3); }
    ctx.fillStyle = mix('#5ea845', '#244a30', k);
    const goff = dist % 23;
    for (let x = -goff; x < W; x += 23) { ctx.fillRect(x, GROUND - 3, 2, 3); ctx.fillRect(x + 4, GROUND - 5, 2, 5); }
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

    ctx.save();
    ctx.translate(x + w / 2, y + h + bob);
    ctx.scale(sx, sy);
    if (dead) ctx.globalAlpha = 0.85;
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
    // feet
    ctx.fillStyle = '#4c8f5c';
    const f = state === 'play' && player.onGround ? (frame ? 3 : -3) : 0;
    ctx.beginPath(); ctx.ellipse(cx - 12 + f, y + h - 4, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 12 - f, y + h - 4, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
    // body
    ctx.fillStyle = '#6cc085';
    ctx.beginPath(); ctx.ellipse(cx, y + h * 0.6, w * 0.42, h * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    // sprout
    ctx.strokeStyle = '#3f7d45'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - 4, y + h * 0.26); ctx.quadraticCurveTo(cx - 6, y + h * 0.1, cx - 2, y + 2); ctx.stroke();
    ctx.fillStyle = '#8fd65e';
    ctx.beginPath(); ctx.ellipse(cx + 6, y + 4, 9, 4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx - 10, y + 7, 7, 3.5, 0.6, 0, Math.PI * 2); ctx.fill();
    // face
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
      // thorny bramble bush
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
      // beetle with buzzing wings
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

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.fillStyle = p.leaf ? '#7cc25b' : mix('#d8c08e', '#5a4e48', nightT);
      if (p.leaf) { ctx.beginPath(); ctx.ellipse(p.x, p.y, 5, 2.5, p.x * 0.05, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(p.x, p.y, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  function text(str, x, y, size, align = 'center', color) {
    ctx.font = `700 ${size}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = color || mix('#3b4a3a', '#e8e6f5', nightT);
    ctx.fillText(str, x, y);
  }

  function drawHUD() {
    const score = Math.floor(dist / 40);
    const pad = n => String(n).padStart(5, '0');
    const show = !(flash > 0 && Math.floor(flash * 8) % 2);
    if (show) text(pad(score), W - 20, 24, 20, 'right');
    if (hi) text('HI ' + pad(hi), W - 110, 24, 20, 'right', mix('#7d8a7c', '#9c99b8', nightT));
    if (muted) text('🔇', 24, 24, 16, 'left');

    if (state === 'title') {
      text('Bulbasaur Runner', W / 2, 80, 32);
      text('Press Space or tap to start', W / 2, 118, 16);
    } else if (state === 'over') {
      text('G A M E   O V E R', W / 2, 80, 28);
      text(t > 0.5 ? 'Press Space or tap to run again' : '', W / 2, 116, 16);
    }
  }

  // ---------- Loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    update(dt);
    drawBackground();
    for (const o of obstacles) drawObstacle(o);
    drawPlayer();
    drawParticles();
    drawHUD();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
