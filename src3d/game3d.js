(function () {
  const VG3 = window.VG3, THREE = window.THREE, A = VG3.Audio, S = VG3.S, make = VG3.make, C = VG3.C;
  const clamp = VG3.util.clamp, rand = VG3.util.rand;
  const V3 = () => new THREE.Vector3();
  const scene = S.scene, camera = S.camera, renderer = S.renderer;

  // ---------------- global state ----------------
  const G = {
    state: 'title', phase: 'conductor', vt: 0, time: 0,
    yaw: 0, pitch: -0.24, camDist: 4.7, camH: 2.1,
    stats: { kills: 0, parries: 0, hits: 0, maxCombo: 0, time: 0, weak: 0, reflects: 0, audience: 0 },
    combo: 0, comboT: 0,
    hitstop: 0, slowT: 0, slowScale: 0.35, shake: 0, flash: 0,
    musicians: [], projectiles: [], rings: [],
    boss: null, conductor: null, aud: null,
    throwUnlocked: false, sched: [],
  };
  window.__G = G;
  function sched(delay, fn) { G.sched.push({ t: delay, fn }); }
  function updateSched(dt) { for (let i = G.sched.length - 1; i >= 0; i--) { const s = G.sched[i]; s.t -= dt; if (s.t <= 0) { G.sched.splice(i, 1); s.fn(); } } }

  // ---------------- build world ----------------
  VG3.build.hall();
  const AUD = (G.audData = VG3.build.audience(317));
  const audAlive = new Array(AUD.count).fill(true);
  const audKnock = new Array(AUD.count).fill(-1);

  // ---------------- player ----------------
  const P = {
    group: make.person({ suit: VG3.MAT.suit }),
    pos: V3(), vel: V3(), face: V3(),
    hp: 5, maxhp: 5, iframe: 0, stamina: 100,
    combo: 0, comboT: 0, atkCd: 0,
    parry: 0, parryFlash: 0, swingT: 0,
    move: V3(),
  };
  P.viola = make.viola(1); P.viola.group.position.set(-0.34, 1.02, 0.3); P.viola.group.rotation.y = 0.18; P.group.add(P.viola.group);
  P.bow = make.bow(1); P.bow.position.set(0.44, 1.14, 0.2); P.bow.rotation.set(0, -0.4, 0.2); P.group.add(P.bow);
  P.violaBase = P.viola.group.position.clone();
  scene.add(P.group);
  P.pos.set(C.PLAYER_START.x, 0, C.PLAYER_START.z);

  // ---------------- input ----------------
  const keys = {}, pressed = {};
  const mouse = { down: false, rdown: false, jd: false, jrd: false, ju: false, dragging: false, lx: 0, ly: 0 };
  let touchMode = false, joyActive = false, joyId = -1, joyOx = 0, joyOy = 0, joyDx = 0, joyDy = 0;
  const canvas = renderer.domElement;

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed[e.code] = true;
    keys[e.code] = true; touchMode = false;
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = mouse.rdown = false; });

  const isLocked = () => document.pointerLockElement === canvas;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (e.pointerType === 'touch') {
      touchMode = true;
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (x < 0.42 && y > 0.4) { joyActive = true; joyId = e.pointerId; joyOx = e.clientX; joyOy = e.clientY; joyDx = joyDy = 0; }
      else { mouse.dragging = true; mouse.lx = e.clientX; mouse.ly = e.clientY; }
      return;
    }
    if (G.state === 'play' && !isLocked()) { try { canvas.requestPointerLock(); } catch (_) {} }
    if (e.button === 0) { mouse.down = true; mouse.jd = true; }
    if (e.button === 2) { mouse.rdown = true; mouse.jrd = true; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (joyActive && e.pointerId === joyId) {
        let dx = e.clientX - joyOx, dy = e.clientY - joyOy; const l = Math.hypot(dx, dy);
        if (l > 56) { dx = dx / l * 56; dy = dy / l * 56; } joyDx = dx / 56; joyDy = dy / 56;
        const kn = document.getElementById('joyKnob'); if (kn) kn.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
      } else if (mouse.dragging) { G.yaw -= (e.clientX - mouse.lx) * 0.005; G.pitch = clamp(G.pitch - (e.clientY - mouse.ly) * 0.004, -0.9, 0.5); mouse.lx = e.clientX; mouse.ly = e.clientY; }
      return;
    }
    if (isLocked()) { G.yaw -= e.movementX * 0.0026; G.pitch = clamp(G.pitch - e.movementY * 0.0022, -0.9, 0.5); }
    else if (mouse.dragging || mouse.rdown) { G.yaw -= e.movementX * 0.004; G.pitch = clamp(G.pitch - e.movementY * 0.003, -0.9, 0.5); }
  });
  const pup = (e) => {
    if (e.pointerType === 'touch') {
      if (joyActive && e.pointerId === joyId) { joyActive = false; joyDx = joyDy = 0; const kn = document.getElementById('joyKnob'); if (kn) kn.style.transform = 'translate(-50%,-50%)'; }
      mouse.dragging = false; return;
    }
    if (e.button === 0) { mouse.down = false; mouse.ju = true; }
    if (e.button === 2) { mouse.rdown = false; }
  };
  canvas.addEventListener('pointerup', pup); canvas.addEventListener('pointercancel', pup);

  // ---------------- particles ----------------
  const PMAX = VG3.isMobile ? 220 : 500;
  const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3);
  const pVel = new Float32Array(PMAX * 3), pLife = new Float32Array(PMAX);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
  let pHead = 0;
  function burst(x, y, z, n, color, speed, up) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const k = pHead; pHead = (pHead + 1) % PMAX;
      pPos[k * 3] = x; pPos[k * 3 + 1] = y; pPos[k * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, s = rand(0.3, 1) * speed;
      pVel[k * 3] = Math.cos(a) * s; pVel[k * 3 + 1] = rand(0.2, 1) * (up || speed) * 0.6; pVel[k * 3 + 2] = Math.sin(a) * s;
      pCol[k * 3] = c.r; pCol[k * 3 + 1] = c.g; pCol[k * 3 + 2] = c.b;
      pLife[k] = rand(0.3, 0.7);
    }
  }
  function updateParticles(dt) {
    for (let k = 0; k < PMAX; k++) {
      if (pLife[k] <= 0) { pPos[k * 3 + 1] = -999; continue; }
      pLife[k] -= dt;
      pPos[k * 3] += pVel[k * 3] * dt; pPos[k * 3 + 1] += pVel[k * 3 + 1] * dt; pPos[k * 3 + 2] += pVel[k * 3 + 2] * dt;
      pVel[k * 3 + 1] -= 6 * dt;
      if (pLife[k] <= 0) pPos[k * 3 + 1] = -999;
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  }

  // ---------------- juice: hitstop / slowmo / slash / dmg numbers / flash ----------------
  function hitstop(t) { G.hitstop = Math.max(G.hitstop, t); }
  function slowmo(t, sc) { G.slowT = Math.max(G.slowT, t); G.slowScale = sc; }
  function flashScreen(color, op) {
    const el = document.getElementById('flash'); if (!el) return;
    el.style.transition = 'none'; el.style.background = color; el.style.opacity = op;
    requestAnimationFrame(() => { el.style.transition = 'opacity .4s'; el.style.opacity = 0; });
  }
  G.slashes = [];
  function slashArc() {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.7, 22, 1, Math.PI * 0.12, Math.PI * 0.76), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.set(P.pos.x + P.face.x * 1.1, 1.35, P.pos.z + P.face.z * 1.1);
    m.rotation.y = G.yaw + Math.PI; scene.add(m);
    G.slashes.push({ m, t: 0, dur: 0.16 });
  }
  function updateSlashes(dt) {
    for (let i = G.slashes.length - 1; i >= 0; i--) { const s = G.slashes[i]; s.t += dt; const f = s.t / s.dur; if (f >= 1) { scene.remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); G.slashes.splice(i, 1); continue; } const sc = 1 + f * 1.5; s.m.scale.set(sc, sc, 1); s.m.material.opacity = 0.95 * (1 - f); }
  }
  G.floats = [];
  function dmgNumber(x, y, z, txt, color) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.font = 'bold 46px "Songti SC",sans-serif'; g.textAlign = 'center'; g.lineWidth = 7; g.strokeStyle = 'rgba(20,8,4,0.85)'; g.strokeText(txt, 64, 48); g.fillStyle = color || '#ffe9a0'; g.fillText(txt, 64, 48);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sp.position.set(x, y, z); sp.scale.set(1.7, 0.85, 1); scene.add(sp);
    G.floats.push({ sp, t: 0, dur: 0.75, vy: 2.4 });
  }
  function updateFloats(dt) {
    for (let i = G.floats.length - 1; i >= 0; i--) { const f = G.floats[i]; f.t += dt; const p = f.t / f.dur; if (p >= 1) { scene.remove(f.sp); f.sp.material.map.dispose(); f.sp.material.dispose(); G.floats.splice(i, 1); continue; } f.sp.position.y += f.vy * dt; f.sp.material.opacity = 1 - p; }
  }
  let _comboShown = 0;
  function updateCombo() {
    const el = document.getElementById('combo'); if (!el) return;
    const show = P.combo >= 2;
    if (show) { el.textContent = '连击 x' + P.combo; el.style.opacity = 1; el.style.transform = 'translateX(-50%) scale(' + (1 + Math.min(0.4, P.combo * 0.03)) + ')'; }
    else el.style.opacity = 0;
    _comboShown = P.combo;
  }

  // ---------------- effect rings ----------------
  function spawnRing(x, z, maxR, color, dur, kind) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.06, z); scene.add(m);
    G.rings.push({ m, t: 0, dur, maxR, kind, x, z });
  }
  function updateRings(dt) {
    for (let i = G.rings.length - 1; i >= 0; i--) {
      const r = G.rings[i]; r.t += dt; const f = r.t / r.dur;
      if (f >= 1) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); G.rings.splice(i, 1); continue; }
      const sc = 0.5 + f * r.maxR; r.m.scale.set(sc, sc, 1); r.m.material.opacity = 0.9 * (1 - f);
    }
  }

  // ---------------- projectiles ----------------
  function spawnProjectile(kind, x, y, z, vx, vy, vz, opts) {
    opts = opts || {};
    let mesh;
    if (kind === 'baton') mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.1, 8), new THREE.MeshBasicMaterial({ color: 0xffd060 }));
    else {
      mesh = new THREE.Mesh(new THREE.OctahedronGeometry(opts.big ? 0.5 : 0.3), new THREE.MeshBasicMaterial({ color: opts.color || 0xff6040 }));
      mesh.add(VG3.halo(opts.color || 0xff6040, opts.big ? 2.4 : 1.15, 0.85));
    }
    mesh.position.set(x, y, z); scene.add(mesh);
    G.projectiles.push({ mesh, kind, pos: mesh.position, vel: V3().set(vx, vy, vz), life: opts.life || 2.2, r: opts.r || 0.5, dmg: opts.dmg || 1, parryable: !!opts.parryable, spin: rand(8, 16), hitSet: new Set() });
  }
  function updateProjectiles(dt) {
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const pr = G.projectiles[i];
      pr.life -= dt;
      pr.pos.addScaledVector(pr.vel, dt);
      if (pr.kind === 'cymbal' || pr.kind === 'reflected') { pr.mesh.rotation.z += pr.spin * dt; pr.mesh.rotation.x += pr.spin * 0.5 * dt; }
      else pr.mesh.rotation.x += pr.spin * dt;
      if (pr.kind !== 'baton') pr.vel.y -= 2.2 * dt;
      // parry (弹反) reflects any incoming attack during the window
      if (P.parry > 0 && (pr.kind === 'baton' || pr.kind === 'note') && pr.pos.distanceTo(P.pos.clone().setY(pr.pos.y)) < 3.4) {
        reflectProjectile(pr); G.projectiles.splice(i, 1); continue;
      }
      let dead = pr.life <= 0 || pr.pos.y < -1 || Math.abs(pr.pos.x) > 60 || pr.pos.z > 70 || pr.pos.z < -55;
      // hit player (enemy projectiles)
      if (!dead && (pr.kind === 'baton' || pr.kind === 'note') && pr.pos.distanceTo(P.pos.clone().setY(1)) < 1.2) {
        damagePlayer(pr.dmg); burst(pr.pos.x, pr.pos.y, pr.pos.z, 10, 0xff6040, 4); dead = true;
      }
      // player projectiles hit enemies
      if (!dead && pr.kind === 'reflected') {
        for (const mu of G.musicians) {
          if (mu.alive && !pr.hitSet.has(mu) && pr.pos.distanceTo(mu.pos.clone().setY(1)) < 1.1) { pr.hitSet.add(mu); hitMusician(mu, pr.dmg, pr.vel); }
        }
        if (G.boss && pr.pos.distanceTo(bossCorePos()) < 3.2) { const dm = pr.kind === 'reflected' ? 12 : 5; damageBoss(dm); dmgNumber(bossCorePos().x, bossCorePos().y + 0.7, bossCorePos().z, '' + dm, '#9fd0ff'); if (pr.kind === 'reflected') { hitstop(0.06); slowmo(0.2, 0.5); } burst(pr.pos.x, pr.pos.y, pr.pos.z, 14, 0xffc060, 6); dead = true; }
        if (G.phase === 'encore') hitAudienceAt(pr.pos, 1.4, pr);
      }
      if (dead) { scene.remove(pr.mesh); G.projectiles.splice(i, 1); }
    }
  }
  function reflectProjectile(pr) {
    A.parry(); G.stats.reflects++; G.stats.parries++;
    slowmo(0.4, 0.3); hitstop(0.09); flashScreen('rgba(255,233,160,0.45)', 0.5);
    G.shake = Math.max(G.shake, 0.5);
    burst(pr.pos.x, pr.pos.y, pr.pos.z, 26, 0xffe080, 8);
    msg('弹反!', '', 0.7);
    if (pr.big && G.boss) { damageBoss(40); dmgNumber(bossCorePos().x, bossCorePos().y + 0.8, bossCorePos().z, '40', '#ffd040'); slowmo(0.5, 0.25); G.shake = Math.max(G.shake, 0.7); burst(bossCorePos().x, bossCorePos().y, bossCorePos().z, 30, 0xffd040, 9); }
    // send back toward boss or forward
    let dir;
    if (G.boss) dir = bossCorePos().clone().sub(pr.pos).normalize();
    else dir = P.face.clone();
    pr.vel.copy(dir.multiplyScalar(30)); pr.vel.y = 1;
    pr.kind = 'reflected'; pr.parryable = false; pr.life = 2.5; pr.dmg = 12;
    if (G.conductor) { G.conductor.reflects = (G.conductor.reflects || 0) + 1; checkConductor(); }
  }

  // ---------------- combat actions ----------------
  function bowSwing() {
    if (P.atkCd > 0) return;
    P.atkCd = 0.24; P.swingT = 0.22; P.combo = (P.comboT > 0 ? P.combo + 1 : 1); P.comboT = 0.9;
    G.stats.maxCombo = Math.max(G.stats.maxCombo, P.combo);
    A.bow(P.combo);
    P.vel.addScaledVector(P.face, 3.6);
    let hits = 0;
    for (const mu of G.musicians) {
      if (!mu.alive) continue;
      const d = mu.pos.clone().sub(P.pos); d.y = 0; const dist = d.length();
      if (dist < 3.4 && d.normalize().dot(P.face) > 0.15) { hitMusician(mu, 1, P.face); hits++; }
    }
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const pr = G.projectiles[i];
      if (pr.kind !== 'baton' && pr.kind !== 'note') continue;
      const d = pr.pos.clone().sub(P.pos); d.y = 0; const dist = d.length();
      if (dist < 3.4 && d.normalize().dot(P.face) > 0.05) { burst(pr.pos.x, pr.pos.y, pr.pos.z, 6, 0xffe9a0, 4); scene.remove(pr.mesh); G.projectiles.splice(i, 1); }
    }
    slashArc();
    if (G.boss && G.phase === 'boss') {
      const d = bossCorePos().clone().sub(P.pos); d.y = 0;
      if (d.length() < 6) { const dm = G.boss.state === 'weak' ? 18 : 4; damageBoss(dm); hits++; dmgNumber(bossCorePos().x, bossCorePos().y + 0.7, bossCorePos().z, '' + dm, G.boss.state === 'weak' ? '#ff8060' : '#ffe9a0'); }
    }
    if (G.phase === 'encore') hits += hitAudienceCone(3.6, 1);
    if (hits > 0) { hitstop(0.05); G.shake = Math.max(G.shake, 0.24); }
    burst(P.pos.x + P.face.x * 1.4, 1.3, P.pos.z + P.face.z * 1.4, 10, 0xffd98a, 5);
  }
  function doParry() {
    if (P.parry > 0) return;
    P.parry = 0.4; P.parryFlash = 0.3; A.clamp();
  }
  function damagePlayer(n) {
    if (P.iframe > 0 || G.state !== 'play') return;
    P.hp -= n; P.iframe = 1.0; G.flash = 0.5; G.shake = Math.max(G.shake, 0.4); G.stats.hits++;
    A.hurt(); updateHP();
    if (P.hp <= 0) die();
  }
  function die() {
    G.state = 'dead'; G.slowT = 0.7; A.playerDie(); A.setMood('off');
    document.getElementById('deadStat').textContent = '击倒乐手 ' + G.stats.kills + ' / 28 · 一楼观众 ' + G.stats.audience + ' / 317';
    showOv('ovDead');
  }

  // ---------------- musicians ----------------
  function spawnMusicians() {
    G.musicians = [];
    const types = ['violin', 'violin', 'violin', 'violin', 'cello', 'cello', 'horn'];
    for (let i = 0; i < 28; i++) {
      const type = types[i % types.length];
      const g = make.musician(type);
      const a = rand(0, Math.PI * 2), r = rand(6, 26);
      const x = clamp(Math.sin(a) * r, -28, 28), z = clamp(-6 + Math.cos(a) * r * 0.7 + 14, -16, 50);
      g.position.set(x, 0, z); scene.add(g);
      const flee = Math.random() < 0.62;
      G.musicians.push({ group: g, pos: g.position, hp: 1, type, alive: true, flee, state: 'run', t: rand(0, 2), atkT: rand(1, 3), dir: V3(), downT: 0, speed: flee ? rand(4.5, 6.5) : rand(3.2, 4.6), wander: V3().set(rand(-25, 25), 0, rand(-10, 45)) });
    }
  }
  function hitMusician(mu, dmg, knock) {
    if (!mu.alive) return;
    mu.hp -= dmg; A.hit();
    burst(mu.pos.x, 1.2, mu.pos.z, 8, 0xffd98a, 5);
    if (knock) mu.pos.addScaledVector(knock, 0.5);
    if (mu.hp <= 0) {
      mu.alive = false; mu.state = 'down'; mu.downT = 0; G.stats.kills++;
      A.down(); hitstop(0.04); G.shake = Math.max(G.shake, 0.18);
      const kd = knock ? knock.clone() : V3().set(rand(-1, 1), 0, rand(-1, 1));
      mu.dv = kd.multiplyScalar(7); mu.dv.y = 5; mu.spin = rand(-9, 9);
      burst(mu.pos.x, 1.2, mu.pos.z, 18, 0xffe9a0, 7, 5);
      if (G.stats.kills >= 28) { sched(0.9, () => { if (G.phase === 'musicians') startBossIntro(); }); }
    }
  }
  function updateMusicians(dt) {
    for (const mu of G.musicians) {
      if (!mu.alive) {
        if (mu.state === 'down') {
          mu.downT += dt;
          if (mu.dv) { mu.pos.addScaledVector(mu.dv, dt); mu.dv.y -= 20 * dt; if (mu.pos.y < 0) { mu.pos.y = 0; mu.dv.set(0, 0, 0); } mu.group.rotation.z += mu.spin * dt; }
          mu.group.rotation.x = Math.min(Math.PI / 2, mu.downT * 5);
          if (mu.downT > 2.2) mu.group.visible = false;
        }
        continue;
      }
      const toP = P.pos.clone().sub(mu.pos); toP.y = 0; const dist = toP.length();
      mu.t += dt;
      const spd = mu.speed;
      if (mu.flee) {
        // run away from player toward wander, bounce at bounds
        const away = mu.pos.clone().sub(P.pos); away.y = 0;
        let dir = away.normalize().multiplyScalar(0.7).add(mu.wander.clone().sub(mu.pos).normalize().multiplyScalar(0.5)).normalize();
        mu.pos.addScaledVector(dir, spd * dt);
        if (Math.abs(mu.pos.x) > 28) { mu.pos.x = clamp(mu.pos.x, -28, 28); mu.wander.x = -mu.pos.x; }
        if (mu.pos.z > 50 || mu.pos.z < -16) { mu.pos.z = clamp(mu.pos.z, -16, 50); mu.wander.z = 20 - mu.pos.z; }
        mu.group.rotation.y = Math.atan2(dir.x, dir.z);
      } else {
        if (dist > 2.0) { mu.pos.addScaledVector(toP.normalize(), spd * dt); mu.group.rotation.y = Math.atan2(toP.x, toP.z); mu.state = 'run'; }
        else {
          mu.state = 'attack'; mu.atkT -= dt;
          if (mu.atkT <= 0) {
            mu.atkT = rand(1.4, 2.2);
            if (dist < 2.5) {
              if (P.parry > 0) { A.parry(); G.stats.parries++; G.stats.reflects++; slowmo(0.3, 0.35); hitstop(0.08); flashScreen('rgba(160,210,255,0.4)', 0.45); G.shake = Math.max(G.shake, 0.4); const kd = mu.pos.clone().sub(P.pos); kd.y = 0; hitMusician(mu, 2, kd.normalize()); burst(mu.pos.x, 1.3, mu.pos.z, 16, 0x9fd0ff, 6); msg('弹反!', '', 0.5); }
              else damagePlayer(1);
            }
          }
        }
      }
      // walk bob
      mu.group.position.y = Math.abs(Math.sin(mu.t * 9)) * 0.06;
      mu.group.rotation.z = Math.sin(mu.t * 9) * 0.05;
    }
  }
  // ---------------- conductor ----------------
  function spawnConductor() {
    const g = make.conductor();
    g.position.set(C.CONDUCTOR.x, C.STAGE_TOP, C.CONDUCTOR.z);
    g.rotation.y = Math.PI; scene.add(g);
    G.conductor = { group: g, pos: g.position, state: 'windup', t: 0.6, reflects: 0, fleeT: 0 };
  }
  function checkConductor() {
    const c = G.conductor; if (!c || c.state === 'flee') return;
    const left = 3 - c.reflects;
    setChip('指挥 · 还剩 ' + Math.max(0, left) + ' 次', '♪');
    if (c.reflects >= 3) { c.state = 'flee'; c.fleeT = 0; A.conductorFlee(); msg('指挥逃走了', '', 1.2); showTut(''); }
  }
  function updateConductor(dt) {
    const c = G.conductor; if (!c) return;
    const baton = c.group.userData.baton;
    if (c.state === 'flee') {
      c.fleeT += dt; c.pos.z -= 8 * dt; c.group.position.y = C.STAGE_TOP + Math.abs(Math.sin(c.fleeT * 12)) * 0.1;
      if (c.fleeT > 1.4) { scene.remove(c.group); G.conductor = null; startBossIntro(); }
      return;
    }
    c.t -= dt;
    if (c.state === 'windup') {
      baton.material = VG3.MAT.glowGold; baton.scale.setScalar(1 + Math.sin(G.vt * 18) * 0.15);
      if (c.t <= 0) {
        c.state = 'recover'; c.t = 1.7; A.batonFire();
        const from = c.pos.clone().add(new THREE.Vector3(0, 1.6, 0.4));
        const dir = P.pos.clone().add(new THREE.Vector3(0, 1, 0)).sub(from).normalize();
        spawnProjectile('baton', from.x, from.y, from.z, dir.x * 13, dir.y * 13, dir.z * 13, { parryable: true, dmg: 1, life: 3 });
        showTut('指挥棒飞来时，按 空格 / 右键 「弹反」它');
      }
    } else if (c.state === 'recover') {
      baton.scale.setScalar(1);
      if (c.t <= 0) { c.state = 'windup'; c.t = 0.85; A.batonCharge(); }
    }
  }

  // ---------------- boss ----------------
  function bossCorePos() { return G.boss ? G.boss.group.position.clone().add(new THREE.Vector3(0, 3.2, 1.7)) : V3(); }
  const PIPE_COL = { 1: 0xff5a3a, 2: 0xff4a8a, 3: 0x4a9aff };
  function setBossMovement(m) {
    const b = G.boss; b.movement = m;
    b.group.userData.pipeMat.emissive.setHex(PIPE_COL[m]);
    b.group.userData.eyeMat.color.setHex(m === 3 ? 0x60c0ff : 0xff5030);
    S.organLight.color.setHex(PIPE_COL[m]);
    A.setMood('boss' + m); A.bossPhase();
    msg(['', '第一节', '第二节', '第三节'][m], m === 2 ? '速度渐强' : m === 3 ? '终曲 · 全部音栓全开' : '', 1.4);
  }
  function startBossIntro() {
    G.phase = 'boss'; G.musicians.forEach((mu) => { if (mu.group.parent) scene.remove(mu.group); }); G.musicians = [];
    const g = make.organBoss(); g.position.set(C.ORGAN.x, -7, C.ORGAN.z); scene.add(g);
    G.boss = { group: g, hp: 300, maxhp: 300, movement: 1, state: 'intro', stateT: 0, patternT: 1.2, weakT: 0, weakCd: 8, emit: null, dieT: 0, invuln: 0 };
    setBossMovement(1); A.bossIntro();
    P.pos.set(0, 0, -30); P.vel.set(0, 0, 0); G.yaw = 0;
    showBossBar(true); setChip('', '♪');
    msg('最终乐章', '管风琴之王', 1.8);
    showTut('冲上去挥弓敲它 · 弹幕近身时按 空格「弹反」反弹攻击 · 金色巨弹务必弹反');
  }
  function damageBoss(n) {
    const b = G.boss; if (!b || b.invuln > 0 || b.state === 'dying' || b.state === 'intro') return;
    b.hp -= n; A.bossHit(); burst(bossCorePos().x, bossCorePos().y, bossCorePos().z, 8, 0xffc060, 5);
    setBossBar(b.hp / b.maxhp, b);
    const nm = b.hp > 200 ? 1 : b.hp > 100 ? 2 : 3;
    if (nm !== b.movement && b.hp > 0) setBossMovement(nm);
    if (b.hp <= 0) { b.hp = 0; b.state = 'dying'; b.dieT = 0; b.invuln = 99; A.bossDie(); A.setMood('off'); msg('终曲!', '', 1.4); }
  }
  // ---------------- bullet-hell (弹幕) ----------------
  const BULLET_COL = { 1: 0xff7040, 2: 0xff5090, 3: 0x50a0ff };
  function spawnBullet(x, y, z, vx, vy, vz, opts) {
    opts = opts || {};
    const m = G.boss ? G.boss.movement : 1;
    spawnProjectile('note', x, y, z, vx, vy, vz, { dmg: opts.dmg || 1, life: opts.life || 8, parryable: true, color: opts.color || BULLET_COL[m], r: opts.big ? 0.6 : 0.34 });
    const pr = G.projectiles[G.projectiles.length - 1];
    if (opts.big) { pr.big = true; pr.mesh.scale.setScalar(2.1); }
    return pr;
  }
  function patRing(n, speed, yoff) {
    const c = bossCorePos(); yoff = yoff == null ? 1.4 : yoff;
    const base = Math.atan2(P.pos.x - c.x, P.pos.z - c.z);
    for (let i = 0; i < n; i++) { const a = base + (i / (n - 1) - 0.5) * Math.PI * 1.2; spawnBullet(c.x, c.y + yoff, c.z, Math.sin(a) * speed, 0, Math.cos(a) * speed); }
    A.bossVolley();
  }
  function patAimed(count, spread, speed) {
    const c = bossCorePos(); const base = Math.atan2(P.pos.x - c.x, P.pos.z - c.z);
    for (let i = 0; i < count; i++) { const a = base + (i - (count - 1) / 2) * spread; spawnBullet(c.x, 1.5, c.z, Math.sin(a) * speed, 0, Math.cos(a) * speed); }
    A.bossVolley();
  }
  function patWall(speed) {
    const c = bossCorePos();
    for (let i = 0; i < 11; i++) { const x = c.x + (i - 5) * 3.2; spawnBullet(x, 1.4, c.z + 1, 0, 0, speed); }
    A.bossWave();
  }
  function patRain(n) {
    for (let i = 0; i < n; i++) spawnBullet(P.pos.x + rand(-14, 14), 12 + rand(0, 4), P.pos.z + rand(-4, 8), rand(-0.5, 0.5), -7, rand(0.5, 1.5));
    A.bossWave();
  }
  function startSpiral(dur, rate, turn) { G.boss.emit = { type: 'spiral', t: 0, dur, rate, turn, ang: rand(0, 6), acc: 0 }; A.bossVolley(); }
  function fireWeakBullet() {
    const c = bossCorePos(); const d = P.pos.clone().add(V3().set(0, 1, 0)).sub(c).normalize();
    spawnBullet(c.x, c.y, c.z, d.x * 7, d.y * 7, d.z * 7, { big: true, dmg: 1, color: 0xffd040, life: 6 });
    A.bossIntro();
  }
  function choosePattern() {
    const b = G.boss, m = b.movement;
    let pool = m === 1 ? ['ring', 'aimed', 'ring', 'aimed'] : m === 2 ? ['ring', 'aimed', 'spiral', 'aimed', 'ring'] : ['spiral', 'wall', 'rain', 'ring', 'aimed', 'spiral'];
    const p = pool[Math.floor(Math.random() * pool.length)];
    const sp = 6 + m * 1.6;
    if (p === 'ring') { patRing(16 + m * 5, sp); sub('环形弹幕'); }
    else if (p === 'aimed') { patAimed(5 + m * 2, 0.2, sp + 2); sub('瞄准射击'); }
    else if (p === 'spiral') { startSpiral(2.2, 0.07, 3.2 + m); sub('螺旋弹幕'); }
    else if (p === 'wall') { patWall(sp + 1); sub('弹幕墙'); }
    else if (p === 'rain') { patRain(10 + m * 4); sub('音符雨'); }
  }
  function sub(t) { const el = document.getElementById('bossSub'); if (el) el.innerHTML = ['零', '第一节', '第二节', '第三节'][G.boss.movement] + ' · <b>' + t + '</b>'; }
  function updateBoss(dt) {
    const b = G.boss; if (!b) return;
    const u = b.group.userData;
    if (b.invuln > 0 && b.invuln < 90) b.invuln -= dt;
    const weak = b.state === 'weak';
    u.crystal.scale.setScalar(weak ? 1.4 + Math.sin(G.vt * 12) * 0.25 : 1);
    u.crystal.material.color.setHex(weak ? 0xffd040 : 0xff3020);
    u.crystalHalo.material.opacity = weak ? 0.9 : 0.4;
    for (let i = 0; i < u.pipes.length; i++) u.pipes[i].scale.y = 1 + Math.sin(G.vt * 3 + i) * 0.05;

    if (b.state === 'intro') {
      b.group.position.y += (0 - b.group.position.y) * Math.min(1, dt * 3.0);
      if (Math.abs(b.group.position.y) < 0.08) { b.group.position.y = 0; b.state = 'idle'; b.patternT = 0.8; b.weakCd = 8; }
      return;
    }
    if (b.state === 'dying') {
      b.dieT += dt; b.group.rotation.z = Math.sin(b.dieT * 3) * 0.06 * Math.max(0, 1 - b.dieT); b.group.position.y = -Math.min(2, b.dieT * 1.2);
      if (Math.random() < 0.4) burst(bossCorePos().x + rand(-3, 3), rand(1, 5), bossCorePos().z, 6, 0xffa040, 5);
      if (b.dieT > 1.8) finishBoss();
      return;
    }
    if (b.state === 'weak') {
      b.weakT -= dt;
      if (b.weakT <= 0) { b.state = 'idle'; b.patternT = 1.0; b.weakCd = rand(9, 13); }
      return;
    }
    // idle: emit patterns + spiral + weak timer
    if (b.emit) {
      const em = b.emit; em.t += dt; em.ang += em.turn * dt; em.acc += dt;
      while (em.acc > em.rate) { em.acc -= em.rate; const c = bossCorePos(); spawnBullet(c.x, 1.5, c.z, Math.sin(em.ang) * 7, 0, Math.cos(em.ang) * 7); }
      if (em.t > em.dur) b.emit = null;
    }
    b.patternT -= dt;
    if (b.patternT <= 0 && !b.emit) { choosePattern(); b.patternT = (2.0 - b.movement * 0.3) + rand(0, 0.5); }
    b.weakCd -= dt;
    if (b.weakCd <= 0 && !b.emit) { b.state = 'weak'; b.weakT = 4.0; fireWeakBullet(); sub('弱点暴露 · 弹反金色巨弹!'); }
  }
  function finishBoss() {
    scene.remove(G.boss.group); G.boss = null; showBossBar(false);
    G.phase = 'ended'; A.card();
    msg('管风琴之王', '演出结束', 2.0);
    sched(2.0, () => { if (G.state === 'play') finishEncore(); });
  }

  // ---------------- audience / encore ----------------
  function resetAudience() {
    for (let i = 0; i < AUD.count; i++) { audAlive[i] = true; audKnock[i] = -1; }
    const m4 = AUD.m4, q = AUD.q, e = AUD.e, s = AUD.s, p = AUD.p;
    s.set(1, 1, 1);
    for (let i = 0; i < AUD.count; i++) {
      const a = AUD.list[i]; e.set(0, a.ry, 0); q.setFromEuler(e);
      p.set(a.x, 0.75, a.z); m4.compose(p, q, s); AUD.torso.setMatrixAt(i, m4);
      p.set(a.x, 1.32, a.z); m4.compose(p, q, s); AUD.head.setMatrixAt(i, m4);
    }
    AUD.torso.instanceMatrix.needsUpdate = AUD.head.instanceMatrix.needsUpdate = true;
  }
  function knockAudience(i) {
    if (!audAlive[i]) return; audAlive[i] = false; audKnock[i] = 0; G.stats.audience++;
    A.encorePop(); const a = AUD.list[i]; burst(a.x, 1, a.z, 6, 0xffd98a, 4);
    setChip('一楼观众 ' + G.stats.audience + ' / 317', '♪');
    if (G.stats.audience >= 317) { sched(0.7, () => { if (G.phase === 'encore') finishEncore(); }); }
  }
  function hitAudienceAt(pos, radius, pr, dmg) {
    let n = 0;
    for (let i = 0; i < AUD.count; i++) {
      if (!audAlive[i]) continue; const a = AUD.list[i];
      const dx = a.x - pos.x, dz = a.z - pos.z;
      if (dx * dx + dz * dz < radius * radius) { knockAudience(i); n++; }
    }
    if (n >= 3) { msg(n + ' 人被同时击败', '', 0.9); A.multi(n); }
    return n;
  }
  function hitAudienceCone(range, dmg) {
    let n = 0;
    for (let i = 0; i < AUD.count; i++) {
      if (!audAlive[i]) continue; const a = AUD.list[i];
      const dx = a.x - P.pos.x, dz = a.z - P.pos.z; const d = Math.hypot(dx, dz);
      if (d < range && (dx * P.face.x + dz * P.face.z) / (d || 1) > 0.4) { knockAudience(i); n++; }
    }
    if (n >= 3) { msg(n + ' 人被同时击败', '', 0.9); A.multi(n); }
    return n;
  }
  function updateAudience(dt) {
    let dirty = false; const m4 = AUD.m4, q = AUD.q, e = AUD.e, s = AUD.s, p = AUD.p;
    for (let i = 0; i < AUD.count; i++) {
      if (audKnock[i] < 0) continue;
      audKnock[i] += dt; dirty = true;
      const a = AUD.list[i]; const f = Math.min(1, audKnock[i] / 0.3); const sc = 1 - f;
      e.set(f * 1.2, a.ry, 0); q.setFromEuler(e); s.set(Math.max(0.01, sc), Math.max(0.01, sc), Math.max(0.01, sc));
      p.set(a.x, 0.75 - f * 0.5, a.z); m4.compose(p, q, s); AUD.torso.setMatrixAt(i, m4);
      p.set(a.x, 1.32 - f * 0.7, a.z); m4.compose(p, q, s); AUD.head.setMatrixAt(i, m4);
      if (f >= 1) audKnock[i] = -2;
    }
    if (dirty) { AUD.torso.instanceMatrix.needsUpdate = AUD.head.instanceMatrix.needsUpdate = true; }
  }
  function startEncore() {
    G.phase = 'encore'; G.throwUnlocked = true;
    P.hp = P.maxhp; P.stamina = 100; updateHP();
    P.pos.set(0, 0, -2); G.yaw = Math.PI; G.pitch = -0.12; // face audience (+z)
    resetAudience();
    A.setMood('encore'); A.gong();
    setChip('一楼观众 0 / 317', '♪');
    msg('安可!', '走近观众席 · 左键挥弓成片击倒', 1.8);
    showTut('把一楼 317 位观众全部「击败」');
  }
  function finishEncore() {
    G.state = 'ending'; A.setMood('off'); A.victory();
    const r = calcRank();
    document.getElementById('rankR').textContent = r.r; document.getElementById('rankL').textContent = r.l;
    document.getElementById('endStats').innerHTML =
      stat('用时', fmt(G.stats.time)) + stat('弹反次数', G.stats.parries + ' 次') + stat('受击次数', G.stats.hits + ' 次') +
      stat('最高连击', 'x' + G.stats.maxCombo) + stat('管风琴之王', '已击毁');
    showOv('ovEnd');
  }
  function stat(k, v) { return '<div class="stat"><span>' + k + '</span><b>' + v + '</b></div>'; }
  function fmt(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function calcRank() {
    let score = 100 - G.stats.hits * 6 + G.stats.parries * 3 + Math.max(0, 40 - G.stats.time) * 0.5;
    if (score >= 95) return { r: 'S', l: '传奇' };
    if (score >= 78) return { r: 'A', l: '首席' };
    if (score >= 58) return { r: 'B', l: '乐手' };
    return { r: 'C', l: '见习' };
  }

  // ---------------- phase starters ----------------
  function startConductorPhase() {
    G.phase = 'conductor'; G.time = 0;
    spawnConductor();
    setChip('指挥 · 还剩 3 次', '♪');
    A.setMood('calm');
    showTut('移动接近指挥 · 指挥棒发光飞来时按 空格 / 右键 「弹反」（共 3 次）');
  }
  function startMusicians() {
    G.phase = 'musicians'; G.throwUnlocked = false;
    spawnMusicians();
    setChip('乐手 0 / 28', '♪');
    showTut('追击暴动的乐手 · 左键挥弓击倒 · 它们扑来时按 空格「弹反」 · 共 28 人');
  }

  // ---------------- player update ----------------
  function updatePlayer(dt) {
    // look dir
    const fx = -Math.sin(G.yaw), fz = -Math.cos(G.yaw);
    P.face.set(fx, 0, fz);
    const rx = fz, rz = -fx; // right
    // input
    let ix = 0, iz = 0;
    if (keys.KeyW || keys.ArrowUp) iz += 1; if (keys.KeyS || keys.ArrowDown) iz -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1; if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (touchMode && joyActive) { ix += joyDx; iz += -joyDy; }
    P.move.set(fx * iz + rx * ix, 0, fz * iz + rz * ix);
    if (P.move.lengthSq() > 1) P.move.normalize();
    // velocity
    const speed = 7.2;
    P.vel.x += (P.move.x * speed - P.vel.x) * Math.min(1, dt * 10);
    P.vel.z += (P.move.z * speed - P.vel.z) * Math.min(1, dt * 10);
    P.pos.addScaledVector(P.vel, dt);
    P.pos.x = clamp(P.pos.x, -30, 30); P.pos.z = clamp(P.pos.z, -42, 52); P.pos.y = 0;
    // timers
    if (P.iframe > 0) P.iframe -= dt; if (P.dodge > 0) P.dodge -= dt; if (P.dodgeCd > 0) P.dodgeCd -= dt;
    if (P.atkCd > 0) P.atkCd -= dt; if (P.parry > 0) P.parry -= dt;
    if (P.swingT > 0) P.swingT -= dt; if (P.parryFlash > 0) P.parryFlash -= dt;
    if (P.comboT > 0) { P.comboT -= dt; if (P.comboT <= 0) P.combo = 0; }
    if (P.stamina < 100) P.stamina = Math.min(100, P.stamina + 12 * dt);
    // actions: 挥弓 (左键 / J) · 弹反 (空格 / 右键 / K)
    if (mouse.jd || pressed.KeyJ) bowSwing();
    if (pressed.Space || mouse.jrd || pressed.KeyK) doParry();
    // apply to mesh
    P.group.position.copy(P.pos);
    P.group.rotation.y = G.yaw + Math.PI;
    P.group.visible = !(P.iframe > 0 && Math.floor(G.vt * 18) % 2 === 0);
    // viola (parry) + bow (swing) anim
    const vg = P.viola.group;
    const parrying = P.parry > 0;
    vg.position.lerp(parrying ? new THREE.Vector3(0, 1.16, 0.5) : P.violaBase, Math.min(1, dt * 16));
    vg.scale.setScalar(parrying ? 1.28 : 1);
    vg.rotation.y = parrying ? 0 : 0.18;
    if (P.swingT > 0) { const f = 1 - P.swingT / 0.22; P.bow.rotation.z = 0.2 - Math.sin(f * Math.PI) * 1.8; }
    else P.bow.rotation.z = 0.2;
    const glow = P.parryFlash > 0 ? P.parryFlash / 0.3 : 0;
    P.viola.body.material.emissive.setHex(0x9fd0ff); P.viola.body.material.emissiveIntensity = glow * 0.9;
    // HUD
    setStam(P.stamina / 100);
    updateAtkBtn();
  }
  function updateCamera(dt) {
    const fx = -Math.sin(G.yaw), fz = -Math.cos(G.yaw);
    const cp = Math.cos(G.pitch), sp = Math.sin(G.pitch);
    const cx = P.pos.x - fx * G.camDist * cp, cy = P.pos.y + G.camH - sp * G.camDist * 0.4, cz = P.pos.z - fz * G.camDist * cp;
    camera.position.set(cx, Math.max(1.2, cy), cz);
    if (G.shake > 0) { camera.position.x += rand(-1, 1) * G.shake * 0.3; camera.position.y += rand(-1, 1) * G.shake * 0.3; G.shake = Math.max(0, G.shake - dt * 2); }
    camera.lookAt(P.pos.x + fx * 3, P.pos.y + 1.5, P.pos.z + fz * 3);
  }

  // ---------------- HUD ----------------
  const $ = (id) => document.getElementById(id);
  function setChip(t, ic) { $('chipTxt').textContent = t; $('chip').style.display = t ? 'flex' : 'none'; }
  function showBossBar(on) { $('bossbar').style.display = on ? 'block' : 'none'; }
  function setBossBar(frac, b) { $('bossFill').style.width = (clamp(frac, 0, 1) * 100) + '%'; $('bossDia').style.left = (clamp(frac, 0, 1) * 100) + '%'; }
  function setStam(f) { $('stamSeg').style.width = (clamp(f, 0, 1) * 100) + '%'; }
  let hpEl = null;
  function updateHP() {
    if (!hpEl) { hpEl = document.createElement('div'); hpEl.style.cssText = 'position:absolute;left:16px;bottom:40px;font-size:18px;letter-spacing:3px;color:#ff7a6a;text-shadow:0 0 8px rgba(255,80,60,.5)'; $('hud').appendChild(hpEl); }
    hpEl.textContent = '♥'.repeat(Math.max(0, P.hp)) + '♡'.repeat(Math.max(0, P.maxhp - P.hp));
  }
  function showTut(t) { const el = $('tut'); el.textContent = t; el.style.display = t ? 'block' : 'none'; }
  let msgTO = null;
  function msg(big, sub, dur) {
    const b = $('msgBig'), s = $('msgSub');
    b.textContent = big || ''; s.textContent = sub || '';
    b.style.transition = s.style.transition = 'opacity .25s';
    b.style.opacity = big ? 1 : 0; s.style.opacity = sub ? 1 : 0;
    if (msgTO) clearTimeout(msgTO);
    msgTO = setTimeout(() => { b.style.opacity = 0; s.style.opacity = 0; }, (dur || 1.4) * 1000);
  }
  function showOv(id) { ['ovTitle', 'ovPause', 'ovDead', 'ovEnd'].forEach((o) => { $(o).style.display = o === id ? 'flex' : 'none'; }); }
  function cdBtn(id, cd, key) {
    const el = $(id); if (!el) return;
    if (cd > 0) { el.classList.add('cd'); el.querySelector('small').textContent = cd.toFixed(1) + 's'; }
    else { el.classList.remove('cd'); el.querySelector('small').textContent = key; }
  }
  function updateAtkBtn() {
    const b = $('atkBtn'); if (b) b.firstChild.textContent = '挥弓';
    const pb = $('parryBtn'); if (pb) pb.classList.toggle('cd', P.parry > 0);
  }
  function setTouchUI(on) {
    $('joy').style.display = on ? 'block' : 'none';
    $('stam').style.display = 'flex';
  }

  // ---------------- flow control ----------------
  function resetGame() {
    // clear dynamic
    G.musicians.forEach((mu) => mu.group.parent && scene.remove(mu.group)); G.musicians = [];
    G.projectiles.forEach((pr) => scene.remove(pr.mesh)); G.projectiles = [];
    G.rings.forEach((r) => { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); }); G.rings = [];
    if (G.boss) { scene.remove(G.boss.group); G.boss = null; }
    if (G.conductor) { scene.remove(G.conductor.group); G.conductor = null; }
    Object.assign(G.stats, { kills: 0, parries: 0, hits: 0, maxCombo: 0, time: 0, weak: 0, reflects: 0, audience: 0 });
    G.combo = 0; G.throwUnlocked = false; G.hitstop = 0; G.slowT = 0; G.shake = 0; G.flash = 0; G.sched.length = 0;
    P.hp = P.maxhp; P.stamina = 100; P.iframe = 0; P.combo = 0;
    P.swingT = 0; P.parry = 0; P.parryFlash = 0; P.atkCd = 0;
    P.pos.set(C.PLAYER_START.x, 0, C.PLAYER_START.z); P.vel.set(0, 0, 0);
    G.yaw = 0; G.pitch = -0.24;
    resetAudience(); updateHP(); showBossBar(false); setStam(1);
  }
  function startGame() {
    A.init(); A.resume();
    resetGame();
    G.state = 'play';
    showOv(null); setTouchUI(touchMode);
    startConductorPhase();
  }
  function pauseGame() { if (G.state !== 'play') return; G.state = 'pause'; A.duck(true); A.ui(); showOv('ovPause'); if (isLocked()) document.exitPointerLock(); }
  function resumeGame() { if (G.state !== 'pause') return; G.state = 'play'; A.duck(false); A.ui(); showOv(null); }

  // ---------------- main loop ----------------
  function tick(dt0) {
    G.vt += dt0;
    updateParticles(dt0); updateRings(dt0); updateSlashes(dt0); updateFloats(dt0); updateCombo();
    // global keys
    if (pressed.KeyP || pressed.Escape) { if (G.state === 'play') pauseGame(); else if (G.state === 'pause') resumeGame(); }
    if (pressed.KeyM) { A.setMuted(!A.isMuted()); $('muteBtn').textContent = A.isMuted() ? '✕' : '♪'; }
    if (pressed.Enter) { if (G.state === 'title' || G.state === 'dead' || G.state === 'ending') startGame(); else if (G.state === 'pause') resumeGame(); }

    if (G.hitstop > 0) { G.hitstop -= dt0; }
    else {
      let dt = dt0; if (G.slowT > 0) { G.slowT -= dt0; dt = dt0 * G.slowScale; }
      if (G.state === 'play') {
        G.stats.time += dt; if (G.phase === 'conductor') G.time += dt;
        updateSched(dt);
        updatePlayer(dt);
        if (G.phase === 'conductor') updateConductor(dt);
        else if (G.phase === 'musicians') updateMusicians(dt);
        else if (G.phase === 'boss' || G.phase === 'ended') updateBoss(dt);
        else if (G.phase === 'encore') updateAudience(dt);
        updateProjectiles(dt);
        // combo chip
        if (G.combo !== P.combo) { G.combo = P.combo; }
      }
      updateCamera(dt0);
    }
    if (G.flash > 0) G.flash -= dt0;
    renderer.render(scene, camera);
    orientHint();
    // clear per-frame input
    for (const k in pressed) delete pressed[k];
    mouse.jd = mouse.jrd = mouse.ju = false;
  }
  let lastT = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const now = ts / 1000; let dt0 = now - lastT; lastT = now;
    if (!(dt0 > 0)) dt0 = 0.016; if (dt0 > 0.05) dt0 = 0.05;
    tick(dt0);
  }

  // ---------------- DOM buttons ----------------
  $('startBtn').onclick = startGame;
  $('resumeBtn').onclick = resumeGame;
  $('restartBtn').onclick = startGame;
  $('deadBtn').onclick = startGame;
  $('endBtn').onclick = startGame;
  $('pauseBtn').onclick = () => { if (G.state === 'play') pauseGame(); else if (G.state === 'pause') resumeGame(); };
  $('muteBtn').onclick = () => { A.setMuted(!A.isMuted()); $('muteBtn').textContent = A.isMuted() ? '✕' : '♪'; };
  $('aimBtn').onclick = () => { if (G.state === 'play' && !isLocked()) { try { canvas.requestPointerLock(); } catch (_) {} } };
  $('atkBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); bowSwing(); });
  $('parryBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); doParry(); });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    orientHint();
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  let _hintShown = null;
  function orientHint() {
    const el = $('rotHint'); if (!el) return;
    const show = VG3.isMobile && window.innerHeight > window.innerWidth && G.state === 'play';
    if (show !== _hintShown) { el.style.display = show ? 'block' : 'none'; _hintShown = show; }
  }
  window.addEventListener('orientationchange', orientHint);

  // ---------------- debug ----------------
  window.__VG3 = {
    get G() { return G; }, get P() { return P; },
    start: startGame,
    jumpMusicians: () => { startGame(); if (G.conductor) { scene.remove(G.conductor.group); G.conductor = null; } startMusicians(); },
    jumpBoss: (m) => { startGame(); if (G.conductor) { scene.remove(G.conductor.group); G.conductor = null; } startBossIntro(); if (m) { G.boss.hp = m === 2 ? 190 : m === 3 ? 90 : 290; setBossMovement(m); setBossBar(G.boss.hp / G.boss.maxhp, G.boss); } },
    jumpEncore: () => { startGame(); startEncore(); },
    hurtBoss: (n) => damageBoss(n == null ? 50 : n),
    endBoss: () => { if (G.boss) { G.boss.hp = 5; damageBoss(50); } },
    skipAudience: () => { for (let i = 0; i < AUD.count; i++) if (audAlive[i]) knockAudience(i); },
    parryTest: () => { const d = P.face.clone(); spawnProjectile('baton', P.pos.x + d.x * 6, 1.4, P.pos.z + d.z * 6, -d.x * 12, 0, -d.z * 12, { parryable: true, dmg: 1, life: 3 }); },
    press: (c) => { pressed[c] = true; },
    bow: bowSwing, parry: doParry,
    setView: (yaw, pitch) => { if (yaw != null) G.yaw = yaw; if (pitch != null) G.pitch = pitch; },
    move: (x, z) => { P.pos.x = x; P.pos.z = z; },
    resize: (w, h) => { w = w || 1280; h = h || 720; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    tick: (dt) => tick(dt || 1 / 60),
    step: (n, dt) => { const d = dt || 1 / 60; for (let i = 0; i < n; i++) tick(d); return { state: G.state, phase: G.phase, hp: P.hp, bossHp: G.boss ? Math.round(G.boss.hp) : null, bossState: G.boss ? G.boss.state : null, musicians: G.musicians.filter((m) => m.alive).length, kills: G.stats.kills, audience: G.stats.audience }; },
    snap: () => { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
  };

  // ---------------- boot ----------------
  resetGame();
  G.state = 'title';
  showOv('ovTitle');
  updateHP();
  requestAnimationFrame(frame);
})();
