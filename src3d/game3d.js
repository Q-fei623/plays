(function () {
  const VG3 = window.VG3,
    THREE = window.THREE,
    A = VG3.Audio,
    S = VG3.S,
    make = VG3.make,
    C = VG3.C;
  const clamp = VG3.util.clamp,
    rand = VG3.util.rand;
  const V3 = () => new THREE.Vector3();
  const scene = S.scene,
    camera = S.camera,
    renderer = S.renderer;

  // ---------------- global state ----------------
  const G = {
    state: 'title',
    phase: 'conductor',
    vt: 0,
    time: 0,
    yaw: 0,
    pitch: -0.22,
    camDist: 5.4,
    camH: 2.35,
    fovBase: 54,
    fovKick: 0,
    stats: {
      kills: 0,
      parries: 0,
      perfectDodges: 0,
      hits: 0,
      maxCombo: 0,
      time: 0,
      weak: 0,
      reflects: 0,
      audience: 0,
    },
    combo: 0,
    comboT: 0,
    hitstop: 0,
    slowT: 0,
    slowScale: 0.32,
    shake: 0,
    flash: 0,
    musicians: [],
    projectiles: [],
    rings: [],
    hazards: [],
    shockwaves: [],
    slashes: [],
    floats: [],
    boss: null,
    conductor: null,
    sched: [],
  };
  window.__G = G;

  function sched(delay, fn) {
    G.sched.push({ t: delay, fn });
  }
  function updateSched(dt) {
    for (let i = G.sched.length - 1; i >= 0; i--) {
      const s = G.sched[i];
      s.t -= dt;
      if (s.t <= 0) {
        G.sched.splice(i, 1);
        s.fn();
      }
    }
  }

  // ---------------- build world ----------------
  VG3.build.hall();
  const AUD = (G.audData = VG3.build.audience(317));
  const audAlive = new Array(AUD.count).fill(true);
  const audKnock = new Array(AUD.count).fill(-1);

  // ---------------- player ----------------
  const P = {
    group: make.person({ suit: VG3.MAT.suit }),
    pos: V3(),
    vel: V3(),
    face: V3(),
    hp: 5,
    maxhp: 5,
    iframe: 0,
    stamina: 100, // 5 segments of 20
    combo: 0,
    comboT: 0,
    atkStep: 0,
    atkCd: 0,
    parry: 0,
    parryCd: 0,
    parryFlash: 0,
    swingT: 0,
    swingDur: 0.22,
    dodgeT: 0,
    dodgeCd: 0,
    dodgeDir: V3(),
    perfectUsed: false,
    charging: false,
    chargeT: 0,
    walkT: 0,
    move: V3(),
  };
  P.viola = make.viola(0.95);
  P.viola.group.position.set(-0.34, 1.05, 0.28);
  P.viola.group.rotation.set(0.1, 0.22, 0.08);
  P.group.add(P.viola.group);

  P.bow = make.bow(1.0);
  P.bow.position.set(0.42, 1.12, 0.24);
  P.bow.rotation.set(0, -0.35, 0.22);
  P.group.add(P.bow);

  // 3D parry shield ring around player
  const parryShield = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.045, 10, 32),
    new THREE.MeshBasicMaterial({
      color: 0x9fe0ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  parryShield.position.set(0, 1.15, 0.45);
  P.group.add(parryShield);

  // 3D charge ring on ground around player
  const chargeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.88, 36),
    new THREE.MeshBasicMaterial({
      color: 0xffdf78,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  chargeRing.rotation.x = -Math.PI / 2;
  chargeRing.position.y = 0.08;
  P.group.add(chargeRing);

  P.violaBase = P.viola.group.position.clone();
  scene.add(P.group);
  P.pos.set(C.PLAYER_START.x, 0, C.PLAYER_START.z);

  // ---------------- input ----------------
  const keys = {},
    pressed = {};
  const mouse = { down: false, rdown: false, jd: false, jrd: false, ju: false, dragging: false, lx: 0, ly: 0 };
  let touchMode = false,
    joyActive = false,
    joyId = -1,
    joyOx = 0,
    joyOy = 0,
    joyDx = 0,
    joyDy = 0;
  const canvas = renderer.domElement;

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed[e.code] = true;
    keys[e.code] = true;
    touchMode = false;
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    mouse.down = mouse.rdown = false;
    P.charging = false;
    P.chargeT = 0;
  });

  const isLocked = () => document.pointerLockElement === canvas;
  function tryPointerLock() {
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {}
    if (e.pointerType === 'touch') {
      touchMode = true;
      if (G.state === 'play') setTouchUI(true);
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width,
        y = (e.clientY - r.top) / r.height;
      if (x < 0.42 && y > 0.4) {
        joyActive = true;
        joyId = e.pointerId;
        joyOx = e.clientX;
        joyOy = e.clientY;
        joyDx = joyDy = 0;
      } else {
        mouse.dragging = true;
        mouse.lx = e.clientX;
        mouse.ly = e.clientY;
      }
      return;
    }
    if (G.state === 'play' && !isLocked()) {
      tryPointerLock();
    }
    if (e.button === 0) {
      mouse.down = true;
      mouse.jd = true;
    }
    if (e.button === 2) {
      mouse.rdown = true;
      mouse.jrd = true;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (joyActive && e.pointerId === joyId) {
        let dx = e.clientX - joyOx,
          dy = e.clientY - joyOy;
        const l = Math.hypot(dx, dy);
        if (l > 56) {
          dx = (dx / l) * 56;
          dy = (dy / l) * 56;
        }
        joyDx = dx / 56;
        joyDy = dy / 56;
        const kn = document.getElementById('joyKnob');
        if (kn) kn.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
      } else if (mouse.dragging) {
        G.yaw -= (e.clientX - mouse.lx) * 0.005;
        G.pitch = clamp(G.pitch - (e.clientY - mouse.ly) * 0.004, -0.78, 0.38);
        mouse.lx = e.clientX;
        mouse.ly = e.clientY;
      }
      return;
    }
    if (isLocked()) {
      G.yaw -= e.movementX * 0.0024;
      G.pitch = clamp(G.pitch - e.movementY * 0.002, -0.78, 0.38);
    } else if (mouse.dragging || mouse.rdown) {
      G.yaw -= e.movementX * 0.004;
      G.pitch = clamp(G.pitch - e.movementY * 0.003, -0.78, 0.38);
    }
  });
  const pup = (e) => {
    if (e.pointerType === 'touch') {
      if (joyActive && e.pointerId === joyId) {
        joyActive = false;
        joyDx = joyDy = 0;
        const kn = document.getElementById('joyKnob');
        if (kn) kn.style.transform = 'translate(-50%,-50%)';
      }
      mouse.dragging = false;
      return;
    }
    if (e.button === 0) {
      mouse.down = false;
      mouse.ju = true;
    }
    if (e.button === 2) {
      mouse.rdown = false;
    }
  };
  canvas.addEventListener('pointerup', pup);
  canvas.addEventListener('pointercancel', pup);

  // ---------------- particles ----------------
  const PMAX = VG3.isMobile ? 280 : 620;
  const pPos = new Float32Array(PMAX * 3),
    pCol = new Float32Array(PMAX * 3);
  const pVel = new Float32Array(PMAX * 3),
    pLife = new Float32Array(PMAX);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.28,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  let pHead = 0;

  function burst(x, y, z, n, color, speed, up) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const k = pHead;
      pHead = (pHead + 1) % PMAX;
      pPos[k * 3] = x;
      pPos[k * 3 + 1] = y;
      pPos[k * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2,
        s = rand(0.3, 1.1) * speed;
      pVel[k * 3] = Math.cos(a) * s;
      pVel[k * 3 + 1] = rand(0.2, 1.0) * (up || speed) * 0.65;
      pVel[k * 3 + 2] = Math.sin(a) * s;
      pCol[k * 3] = c.r;
      pCol[k * 3 + 1] = c.g;
      pCol[k * 3 + 2] = c.b;
      pLife[k] = rand(0.28, 0.72);
    }
  }
  function updateParticles(dt) {
    for (let k = 0; k < PMAX; k++) {
      if (pLife[k] <= 0) {
        pPos[k * 3 + 1] = -999;
        continue;
      }
      pLife[k] -= dt;
      pPos[k * 3] += pVel[k * 3] * dt;
      pPos[k * 3 + 1] += pVel[k * 3 + 1] * dt;
      pPos[k * 3 + 2] += pVel[k * 3 + 2] * dt;
      pVel[k * 3 + 1] -= 7.5 * dt;
      if (pLife[k] <= 0) pPos[k * 3 + 1] = -999;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  // ---------------- juice: hitstop / slowmo / slash / dmg numbers / flash ----------------
  function hitstop(t) {
    G.hitstop = Math.max(G.hitstop, t);
  }
  function slowmo(t, sc) {
    G.slowT = Math.max(G.slowT, t);
    G.slowScale = sc;
  }
  function flashScreen(color, op) {
    const el = document.getElementById('flash');
    if (!el) return;
    el.style.transition = 'none';
    el.style.background = color;
    el.style.opacity = op;
    requestAnimationFrame(() => {
      el.style.transition = 'opacity .38s';
      el.style.opacity = 0;
    });
  }

  function slashArc(step, big) {
    const span = step === 2 || big ? Math.PI * 1.45 : Math.PI * 0.85;
    const r0 = big ? 1.1 : 0.85;
    const r1 = big ? 2.4 : 1.75;
    const m = new THREE.Mesh(
      new THREE.RingGeometry(r0, r1, 28, 1, -span * 0.5, span),
      new THREE.MeshBasicMaterial({
        color: big ? 0xffdf70 : step === 2 ? 0xffb850 : 0xffe9a0,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    m.position.set(P.pos.x + P.face.x * 1.0, 1.28, P.pos.z + P.face.z * 1.0);
    m.rotation.order = 'YXZ';
    m.rotation.y = G.yaw + Math.PI;
    m.rotation.x = Math.PI * 0.45 + (step === 1 ? -0.22 : 0.18);
    m.rotation.z = step === 1 ? 0.35 : -0.35;
    scene.add(m);
    G.slashes.push({ m, t: 0, dur: big ? 0.24 : 0.17, spin: step === 1 ? -4.5 : 4.5 });
  }
  function updateSlashes(dt) {
    for (let i = G.slashes.length - 1; i >= 0; i--) {
      const s = G.slashes[i];
      s.t += dt;
      const f = s.t / s.dur;
      if (f >= 1) {
        scene.remove(s.m);
        s.m.geometry.dispose();
        s.m.material.dispose();
        G.slashes.splice(i, 1);
        continue;
      }
      const sc = 1 + f * 1.35;
      s.m.scale.set(sc, sc, 1);
      s.m.rotation.z += s.spin * dt;
      s.m.material.opacity = 0.95 * (1 - f);
    }
  }

  function dmgNumber(x, y, z, txt, color, big) {
    const c = document.createElement('canvas');
    c.width = 192;
    c.height = 80;
    const g = c.getContext('2d');
    g.font = (big ? 'bold 54px' : 'bold 44px') + ' "Songti SC",serif';
    g.textAlign = 'center';
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(20,8,4,0.88)';
    g.strokeText(txt, 96, 56);
    g.fillStyle = color || '#ffe9a0';
    g.fillText(txt, 96, 56);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })
    );
    sp.position.set(x, y, z);
    sp.scale.set(big ? 2.5 : 1.85, big ? 1.05 : 0.82, 1);
    scene.add(sp);
    G.floats.push({ sp, t: 0, dur: 0.8, vy: 2.5 });
  }
  function updateFloats(dt) {
    for (let i = G.floats.length - 1; i >= 0; i--) {
      const f = G.floats[i];
      f.t += dt;
      const p = f.t / f.dur;
      if (p >= 1) {
        scene.remove(f.sp);
        f.sp.material.map.dispose();
        f.sp.material.dispose();
        G.floats.splice(i, 1);
        continue;
      }
      f.sp.position.y += f.vy * dt;
      f.sp.material.opacity = 1 - p * p;
    }
  }

  function updateCombo() {
    const el = document.getElementById('combo');
    if (!el) return;
    if (G.state === 'play' && P.combo >= 2) {
      el.textContent = '连击 x' + P.combo;
      el.style.opacity = 1;
      el.style.transform = 'translateX(-50%) scale(' + (1 + Math.min(0.4, P.combo * 0.03)) + ')';
      el.classList.add('show');
    } else {
      el.style.opacity = 0;
      el.classList.remove('show');
    }
  }

  // ---------------- decorative effect rings ----------------
  function spawnRing(x, z, maxR, color, dur) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.08, z);
    scene.add(m);
    G.rings.push({ m, t: 0, dur, maxR });
  }
  function updateRings(dt) {
    for (let i = G.rings.length - 1; i >= 0; i--) {
      const r = G.rings[i];
      r.t += dt;
      const f = r.t / r.dur;
      if (f >= 1) {
        scene.remove(r.m);
        r.m.geometry.dispose();
        r.m.material.dispose();
        G.rings.splice(i, 1);
        continue;
      }
      const sc = 0.5 + f * r.maxR;
      r.m.scale.set(sc, sc, 1);
      r.m.material.opacity = 0.9 * (1 - f);
    }
  }

  // ---------------- 3D Boss Ground Hazards (Slam Zones) & Shockwaves ----------------
  function spawnHazardZone(x, z, radius, windup, onDetonate) {
    const grp = new THREE.Group();
    grp.position.set(x, 0.07, z);
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.16, radius, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff4030,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    outer.rotation.x = -Math.PI / 2;
    grp.add(outer);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff2818,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.scale.setScalar(0.05);
    grp.add(fill);

    scene.add(grp);
    G.hazards.push({ grp, outer, fill, x, z, radius, t: 0, windup, onDetonate });
  }

  function updateHazards(dt) {
    for (let i = G.hazards.length - 1; i >= 0; i--) {
      const h = G.hazards[i];
      h.t += dt;
      const f = clamp(h.t / h.windup, 0, 1);
      h.fill.scale.setScalar(0.05 + f * 0.95);
      h.fill.material.opacity = 0.16 + f * 0.36;
      if (h.t >= h.windup) {
        // detonate!
        const dist = Math.hypot(P.pos.x - h.x, P.pos.z - h.z);
        if (dist < h.radius) {
          if (P.dodgeT > 0) triggerPerfectDodge();
          else if (P.parry > 0) {
            A.parry();
            G.stats.parries++;
            slowmo(0.25, 0.4);
            flashScreen('rgba(160,210,255,0.4)', 0.4);
            msg('完美格挡!', '', 0.6);
          } else {
            damagePlayer(1);
          }
        }
        spawnRing(h.x, h.z, h.radius * 1.4, 0xff6030, 0.42);
        burst(h.x, 0.5, h.z, 26, 0xff7040, 8, 6);
        G.shake = Math.max(G.shake, 0.48);
        A.bossPounce();
        if (h.onDetonate) h.onDetonate();
        scene.remove(h.grp);
        h.outer.geometry.dispose();
        h.outer.material.dispose();
        h.fill.geometry.dispose();
        h.fill.material.dispose();
        G.hazards.splice(i, 1);
      }
    }
  }

  function spawnShockwave(x, z, maxR, speed, color) {
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.14, 10, 56),
      new THREE.MeshBasicMaterial({
        color: color || 0xff4830,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    torus.rotation.x = Math.PI / 2;
    torus.position.set(x, 0.35, z);
    scene.add(torus);
    G.shockwaves.push({ mesh: torus, x, z, r: 1.4, maxR, speed, hit: false });
    A.bossShock();
  }

  function updateShockwaves(dt) {
    for (let i = G.shockwaves.length - 1; i >= 0; i--) {
      const sw = G.shockwaves[i];
      sw.r += sw.speed * dt;
      sw.mesh.scale.set(sw.r, sw.r, 1);
      sw.mesh.material.opacity = Math.max(0, 0.92 * (1 - sw.r / sw.maxR));
      if (!sw.hit) {
        const dist = Math.hypot(P.pos.x - sw.x, P.pos.z - sw.z);
        if (Math.abs(dist - sw.r) < 0.95) {
          sw.hit = true;
          if (P.dodgeT > 0) {
            triggerPerfectDodge();
          } else if (P.parry > 0) {
            A.parry();
            G.stats.parries++;
            slowmo(0.28, 0.38);
            flashScreen('rgba(160,220,255,0.42)', 0.45);
            burst(P.pos.x, 1.1, P.pos.z, 20, 0x9fe0ff, 7);
            msg('弹反冲击波!', '', 0.7);
          } else {
            damagePlayer(1);
          }
        }
      }
      if (sw.r >= sw.maxR) {
        scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        G.shockwaves.splice(i, 1);
      }
    }
  }

  function triggerPerfectDodge() {
    if (P.perfectUsed) return;
    P.perfectUsed = true;
    G.stats.perfectDodges++;
    P.stamina = Math.min(100, P.stamina + 40);
    P.iframe = Math.max(P.iframe, 0.55);
    slowmo(0.32, 0.34);
    G.fovKick = 5;
    flashScreen('rgba(140,220,255,0.34)', 0.4);
    A.reflect();
    burst(P.pos.x, 1.0, P.pos.z, 18, 0x9fe0ff, 6);
    msg('完美闪避!', '+体力回复', 0.7);
  }

  // ---------------- projectiles ----------------
  function spawnProjectile(kind, x, y, z, vx, vy, vz, opts) {
    opts = opts || {};
    let mesh;
    if (kind === 'baton') {
      mesh = new THREE.Group();
      const stick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.055, 1.15, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe070 })
      );
      stick.rotation.x = Math.PI / 2;
      mesh.add(stick);
      mesh.add(VG3.halo(0xffd060, 1.6, 0.9));
    } else if (kind === 'wave') {
      // player charged golden harmonic crescent wave!
      mesh = new THREE.Group();
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(0.65, 1.45, 24, 1, -Math.PI * 0.42, Math.PI * 0.84),
        new THREE.MeshBasicMaterial({
          color: 0xffe484,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      arc.rotation.x = Math.PI / 2;
      mesh.add(arc);
      const core = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: VG3.NOTE_TEX,
          color: 0xfff0b0,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      core.scale.set(1.8, 1.8, 1);
      mesh.add(core);
      mesh.rotation.y = Math.atan2(vx, vz);
    } else {
      mesh = new THREE.Group();
      const col = opts.color || 0xff6040;
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(opts.big ? 0.62 : 0.32, 1),
        new THREE.MeshBasicMaterial({ color: col })
      );
      mesh.add(orb);
      mesh.add(VG3.halo(col, opts.big ? 3.2 : 1.35, 0.88));
      if (opts.big) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.92, 0.07, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xfff0a0 })
        );
        mesh.add(ring);
      }
    }
    mesh.position.set(x, y, z);
    scene.add(mesh);
    const pr = {
      mesh,
      kind,
      pos: mesh.position,
      vel: V3().set(vx, vy, vz),
      life: opts.life || 3.0,
      r: opts.r || 0.5,
      dmg: opts.dmg || 1,
      parryable: !!opts.parryable,
      big: !!opts.big,
      spin: rand(7, 14),
      hitSet: new Set(),
      gravity: opts.gravity || 0,
    };
    G.projectiles.push(pr);
    return pr;
  }

  const SHARED_MATS = new Set(Object.values(VG3.MAT));
  const SHARED_GEOS = new Set(VG3.VIOLA_BODY_GEO ? [VG3.VIOLA_BODY_GEO] : []);
  const SHARED_TEXS = new Set([VG3.GLOW, VG3.NOTE_TEX].filter(Boolean));

  function disposeObject(o) {
    if (o.geometry && !o.isSprite && !SHARED_GEOS.has(o.geometry)) {
      o.geometry.dispose();
    }
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || SHARED_MATS.has(m)) continue;
        if (m.map && !SHARED_TEXS.has(m.map)) m.map.dispose();
        m.dispose();
      }
    }
  }

  function disposeGroup(grp) {
    if (!grp) return;
    if (grp.parent) grp.parent.remove(grp);
    grp.traverse(disposeObject);
  }

  function disposeProjectile(pr) {
    disposeGroup(pr.mesh);
  }

  function updateProjectiles(dt) {
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const pr = G.projectiles[i];
      pr.life -= dt;
      pr.pos.addScaledVector(pr.vel, dt);
      if (pr.gravity) pr.vel.y -= pr.gravity * dt;

      if (pr.kind === 'wave') {
        pr.mesh.scale.addScalar(dt * 0.55);
      } else {
        pr.mesh.rotation.x += pr.spin * dt;
        pr.mesh.rotation.y += pr.spin * 0.6 * dt;
      }

      const isEnemy = pr.kind === 'baton' || pr.kind === 'note';
      const distP = pr.pos.distanceTo(V3().set(P.pos.x, pr.pos.y, P.pos.z));

      // parry reflects incoming enemy projectiles!
      if (isEnemy && P.parry > 0 && distP < (pr.big ? 4.4 : 3.4)) {
        reflectProjectile(pr);
        continue;
      }

      // perfect dodge check
      if (isEnemy && P.dodgeT > 0 && distP < 2.2) {
        triggerPerfectDodge();
      }

      let dead =
        pr.life <= 0 ||
        pr.pos.y < -1 ||
        Math.abs(pr.pos.x) > 58 ||
        pr.pos.z > 68 ||
        pr.pos.z < -54;

      // enemy projectile hits player
      if (!dead && isEnemy && pr.pos.distanceTo(V3().set(P.pos.x, 1.1, P.pos.z)) < (pr.big ? 1.5 : 1.05)) {
        if (P.dodgeT <= 0) {
          damagePlayer(pr.dmg);
          burst(pr.pos.x, pr.pos.y, pr.pos.z, 12, 0xff6040, 5);
          dead = true;
        }
      }

      // player projectiles (reflected or harmonic wave) hit enemies!
      if (!dead && (pr.kind === 'reflected' || pr.kind === 'wave')) {
        const hitR = pr.kind === 'wave' ? 2.4 : 1.3;
        for (const mu of G.musicians) {
          if (mu.alive && !pr.hitSet.has(mu) && pr.pos.distanceTo(V3().set(mu.pos.x, 1.1, mu.pos.z)) < hitR) {
            pr.hitSet.add(mu);
            hitMusician(mu, pr.dmg, pr.vel.clone().normalize());
          }
        }
        if (G.boss && !pr.hitSet.has('boss') && pr.pos.distanceTo(bossCorePos()) < (pr.kind === 'wave' ? 4.0 : 3.6)) {
          pr.hitSet.add('boss');
          const weak = G.boss.state === 'weak';
          let dm = pr.kind === 'reflected' ? (pr.big ? 45 : 14) : weak ? 34 : 14;
          damageBoss(dm);
          dmgNumber(
            bossCorePos().x,
            bossCorePos().y + 1.0,
            bossCorePos().z,
            (weak || pr.big ? '暴击 ' : '') + dm,
            pr.big ? '#ffd040' : weak ? '#ff8050' : '#9fe0ff',
            weak || pr.big
          );
          if (pr.big && G.boss && G.boss.state !== 'dying') {
            G.boss.state = 'weak';
            G.boss.weakT = 5.0;
            G.boss.emit = null;
            G.stats.weak++;
            A.crystal();
            sub('水晶受创 · 弱点暴露! 蓄力挥弓猛攻!');
            msg('破防!', '瞄准水晶蓄力猛攻', 1.2);
          }
          if (pr.kind === 'reflected') {
            hitstop(0.07);
            slowmo(0.22, 0.45);
          }
          burst(pr.pos.x, pr.pos.y, pr.pos.z, 22, 0xffd060, 8);
          dead = true;
        }
        if (G.phase === 'encore') {
          hitAudienceAt(pr.pos, pr.kind === 'wave' ? 3.2 : 1.8);
        }
      }

      if (dead) {
        disposeProjectile(pr);
        G.projectiles.splice(i, 1);
      }
    }
  }

  function reflectProjectile(pr) {
    A.parry();
    G.stats.reflects++;
    G.stats.parries++;
    P.stamina = Math.min(100, P.stamina + 25);
    slowmo(0.36, 0.28);
    hitstop(0.08);
    G.fovKick = 6;
    flashScreen('rgba(255,233,160,0.48)', 0.52);
    G.shake = Math.max(G.shake, 0.5);
    burst(pr.pos.x, pr.pos.y, pr.pos.z, 28, 0xffe080, 9);
    spawnRing(P.pos.x, P.pos.z, 4.5, 0x9fe0ff, 0.35);
    msg(pr.big ? '金色弹反!' : '弹反!', '', 0.75);

    let dir;
    if (G.boss) dir = bossCorePos().clone().sub(pr.pos).normalize();
    else if (G.conductor) dir = G.conductor.pos.clone().add(V3().set(0, 1.4, 0)).sub(pr.pos).normalize();
    else dir = P.face.clone();
    pr.vel.copy(dir.multiplyScalar(32));
    pr.kind = 'reflected';
    pr.parryable = false;
    pr.life = 2.6;
    pr.dmg = pr.big ? 45 : 14;
    pr.gravity = 0;

    if (G.conductor) {
      G.conductor.reflects = (G.conductor.reflects || 0) + 1;
      checkConductor();
    }
  }

  // ---------------- combat actions ----------------
  function bowSwing(isCharged) {
    if (G.state !== 'play' || P.atkCd > 0) return;
    P.atkCd = isCharged ? 0.34 : 0.22;
    P.swingDur = isCharged ? 0.3 : 0.22;
    P.swingT = P.swingDur;
    P.combo = P.comboT > 0 ? P.combo + 1 : 1;
    P.comboT = 1.25;
    P.atkStep = (P.atkStep + 1) % 3;
    G.stats.maxCombo = Math.max(G.stats.maxCombo, P.combo);

    if (isCharged) {
      A.openString();
      G.fovKick = 4.5;
      G.shake = Math.max(G.shake, 0.28);
      // unleash 3D Golden Harmonic Crescent Wave!
      let aimDir = P.face.clone();
      if (G.boss && G.phase === 'boss') {
        const toB = bossCorePos().clone().sub(V3().set(P.pos.x, 1.3, P.pos.z));
        if (toB.clone().setY(0).normalize().dot(P.face) > 0.35) {
          aimDir = toB.normalize();
        }
      }
      spawnProjectile(
        'wave',
        P.pos.x + aimDir.x * 1.1,
        1.35,
        P.pos.z + aimDir.z * 1.1,
        aimDir.x * 26,
        aimDir.y * 26,
        aimDir.z * 26,
        { dmg: 14, life: 1.5, r: 2.0 }
      );
      slashArc(2, true);
      burst(P.pos.x + P.face.x * 1.4, 1.35, P.pos.z + P.face.z * 1.4, 24, 0xffdf78, 8);
      if (G.phase === 'encore') hitAudienceCone(6.5);
      return;
    }

    A.bow(P.combo);
    P.vel.addScaledVector(P.face, P.atkStep === 2 ? 5.2 : 3.4);
    let hits = 0;
    const range = P.atkStep === 2 ? 4.2 : 3.5;
    const coneDot = P.atkStep === 2 ? -0.25 : 0.1;

    for (const mu of G.musicians) {
      if (!mu.alive) continue;
      const d = mu.pos.clone().sub(P.pos);
      d.y = 0;
      const dist = d.length();
      if (dist < range && d.normalize().dot(P.face) > coneDot) {
        hitMusician(mu, 1, P.face);
        hits++;
      }
    }
    // slicing small enemy notes
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const pr = G.projectiles[i];
      if (pr.kind !== 'note' || pr.big) continue;
      const d = pr.pos.clone().sub(P.pos);
      d.y = 0;
      if (d.length() < 3.4 && d.normalize().dot(P.face) > 0.05) {
        burst(pr.pos.x, pr.pos.y, pr.pos.z, 7, 0xffe9a0, 4);
        disposeProjectile(pr);
        G.projectiles.splice(i, 1);
      }
    }
    slashArc(P.atkStep, false);
    if (G.boss && G.phase === 'boss') {
      const d = bossCorePos().clone().sub(P.pos);
      d.y = 0;
      if (d.length() < 7.2) {
        const weak = G.boss.state === 'weak';
        const dm = weak ? (P.atkStep === 2 ? 22 : 16) : P.atkStep === 2 ? 8 : 5;
        damageBoss(dm);
        hits++;
        dmgNumber(
          bossCorePos().x + rand(-0.6, 0.6),
          bossCorePos().y + 0.7,
          bossCorePos().z,
          '' + dm,
          weak ? '#ff8050' : '#ffe9a0',
          weak
        );
      }
    }
    if (G.phase === 'encore') hits += hitAudienceCone(P.atkStep === 2 ? 5.2 : 4.2);
    if (hits > 0) {
      hitstop(0.045);
      G.shake = Math.max(G.shake, 0.22);
    }
    burst(P.pos.x + P.face.x * 1.4, 1.3, P.pos.z + P.face.z * 1.4, 10, 0xffd98a, 5);
  }

  function doParry() {
    if (G.state !== 'play' || P.parry > 0 || P.parryCd > 0) return;
    P.parry = 0.42;
    P.parryCd = 0.56;
    P.parryFlash = 0.34;
    P.charging = false;
    P.chargeT = 0;
    A.clamp();
  }

  function doDodge() {
    if (G.state !== 'play' || P.dodgeT > 0 || P.dodgeCd > 0 || P.stamina < 20) return;
    P.stamina = Math.max(0, P.stamina - 20);
    P.dodgeT = 0.3;
    P.dodgeCd = 0.42;
    P.iframe = Math.max(P.iframe, 0.36);
    P.perfectUsed = false;
    P.charging = false;
    P.chargeT = 0;
    if (P.move.lengthSq() > 0.05) P.dodgeDir.copy(P.move).normalize();
    else P.dodgeDir.copy(P.face);
    G.fovKick = 3.5;
    A.dodge();
    burst(P.pos.x, 0.4, P.pos.z, 12, 0x9fe0ff, 5, 2);
  }

  function damagePlayer(n) {
    if (P.iframe > 0 || G.state !== 'play') return;
    P.hp -= n;
    P.iframe = 1.05;
    G.flash = 0.5;
    flashScreen('rgba(255,40,20,0.42)', 0.45);
    G.shake = Math.max(G.shake, 0.45);
    G.stats.hits++;
    A.hurt();
    updateHP();
    if (P.hp <= 0) die();
  }

  function die() {
    G.state = 'dead';
    updateCombo();
    G.slowT = 0.7;
    A.playerDie();
    A.setMood('off');
    document.getElementById('deadStat').textContent =
      '击倒乐手 ' + G.stats.kills + ' / 28 · 弹反 ' + G.stats.parries + ' 次 · 观众 ' + G.stats.audience + ' / 317';
    showOv('ovDead');
    if (isLocked()) document.exitPointerLock();
  }

  // ---------------- Act 1: Conductor ----------------
  function spawnConductor() {
    const g = make.conductor();
    g.position.set(C.CONDUCTOR.x, C.STAGE_TOP + 0.42, C.CONDUCTOR.z);
    g.rotation.y = 0; // face +z toward player
    scene.add(g);
    G.conductor = { group: g, pos: g.position, state: 'windup', t: 0.9, reflects: 0, fleeT: 0 };
  }

  function checkConductor() {
    const c = G.conductor;
    if (!c || c.state === 'flee') return;
    const left = 3 - c.reflects;
    setChip('第一幕 · 指挥 · 还剩 ' + Math.max(0, left) + ' 次', '♪');
    if (c.reflects >= 3) {
      c.state = 'flee';
      c.fleeT = 0;
      A.conductorFlee();
      msg('指挥逃走了!', '暴动的乐手们冲上来了', 1.4);
      showTut('');
    }
  }

  function updateConductor(dt) {
    const c = G.conductor;
    if (!c) return;
    const u = c.group.userData;
    const baton = u.baton;
    if (c.state === 'flee') {
      c.fleeT += dt;
      c.group.rotation.y = Math.PI;
      c.pos.z -= 9.5 * dt;
      c.group.position.y = C.STAGE_TOP + 0.42 + Math.abs(Math.sin(c.fleeT * 14)) * 0.14;
      u.legL.rotation.x = Math.sin(c.fleeT * 14) * 0.7;
      u.legR.rotation.x = -Math.sin(c.fleeT * 14) * 0.7;
      if (c.fleeT > 1.35) {
        disposeGroup(c.group);
        G.conductor = null;
        startMusicians(); // <-- Act 2!
      }
      return;
    }

    // dramatic conducting motion
    u.armR.rotation.x = -1.1 + Math.sin(G.vt * 6) * 0.45;
    u.armR.rotation.z = 0.25 + Math.cos(G.vt * 3) * 0.35;
    u.armL.rotation.x = -0.7 + Math.cos(G.vt * 4) * 0.25;

    c.t -= dt;
    if (c.state === 'windup') {
      baton.scale.setScalar(1 + Math.sin(G.vt * 22) * 0.22);
      if (c.t <= 0) {
        c.state = 'recover';
        c.t = 1.65;
        A.batonFire();
        const from = c.pos.clone().add(V3().set(0.3, 1.5, 0.5));
        const dir = P.pos.clone().add(V3().set(0, 1.1, 0)).sub(from).normalize();
        spawnProjectile('baton', from.x, from.y, from.z, dir.x * 13.5, dir.y * 13.5, dir.z * 13.5, {
          parryable: true,
          dmg: 1,
          life: 3.2,
        });
        showTut('发光指挥棒飞来时，按 空格 / 右键 「弹反」它！');
      }
    } else if (c.state === 'recover') {
      baton.scale.setScalar(1);
      if (c.t <= 0) {
        c.state = 'windup';
        c.t = 0.85;
        A.batonCharge();
      }
    }
  }

  // ---------------- Act 2: 28 Riot Musicians ----------------
  function spawnMusicians() {
    G.musicians = [];
    const types = ['violin', 'violin', 'violin', 'violin', 'cello', 'cello', 'horn'];
    for (let i = 0; i < 28; i++) {
      const type = types[i % types.length];
      const g = make.musician(type);
      const a = (i / 28) * Math.PI * 2 + rand(-0.2, 0.2);
      const r = rand(8, 22);
      const x = clamp(Math.sin(a) * r, -26, 26);
      const z = clamp(-6 + Math.cos(a) * r * 0.7 + 8, -16, 36);
      g.position.set(x, 0, z);
      scene.add(g);

      // beacon pillar (visible when <= 6 remain so player spots stragglers easily)
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.4, 9, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffd060,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      beacon.position.y = 4.5;
      beacon.visible = false;
      g.add(beacon);

      const flee = type === 'violin' && Math.random() < 0.55;
      G.musicians.push({
        group: g,
        beacon,
        pos: g.position,
        hp: 1,
        type,
        alive: true,
        flee,
        state: 'run',
        t: rand(0, 3),
        atkT: rand(1.1, 2.8),
        downT: 0,
        speed: flee ? rand(4.4, 6.0) : rand(3.3, 4.7),
        wander: V3().set(rand(-22, 22), 0, rand(-14, 34)),
      });
    }
  }

  function hitMusician(mu, dmg, knock) {
    if (!mu.alive) return;
    mu.hp -= dmg;
    A.hit();
    burst(mu.pos.x, 1.2, mu.pos.z, 10, 0xffd98a, 5);
    if (knock) mu.pos.addScaledVector(knock, 0.5);
    if (mu.hp <= 0) {
      mu.alive = false;
      mu.state = 'down';
      mu.downT = 0;
      mu.beacon.visible = false;
      G.stats.kills++;
      setChip('第二幕 · 乐手 ' + G.stats.kills + ' / 28', '♪');
      A.down();
      hitstop(0.038);
      G.shake = Math.max(G.shake, 0.16);
      const kd = knock ? knock.clone() : V3().set(rand(-1, 1), 0, rand(-1, 1));
      mu.dv = kd.multiplyScalar(7.5);
      mu.dv.y = 5.2;
      mu.spin = rand(-10, 10);
      burst(mu.pos.x, 1.2, mu.pos.z, 18, 0xffe9a0, 7, 5);
      if (G.stats.kills >= 28) {
        sched(0.95, () => {
          if (G.phase === 'musicians') startBossIntro();
        });
      }
    }
  }

  function updateMusicians(dt) {
    const aliveCount = 28 - G.stats.kills;
    const showBeacon = aliveCount > 0 && aliveCount <= 6;

    for (const mu of G.musicians) {
      if (!mu.alive) {
        if (mu.state === 'down') {
          mu.downT += dt;
          if (mu.dv) {
            mu.pos.addScaledVector(mu.dv, dt);
            mu.dv.y -= 20 * dt;
            if (mu.pos.y < 0) {
              mu.pos.y = 0;
              mu.dv.set(0, 0, 0);
            }
            mu.group.rotation.z += mu.spin * dt;
          }
          mu.group.rotation.x = Math.min(Math.PI / 2, mu.downT * 5);
          if (mu.downT > 2.2) mu.group.visible = false;
        }
        continue;
      }

      mu.beacon.visible = showBeacon;
      const toP = P.pos.clone().sub(mu.pos);
      toP.y = 0;
      const dist = toP.length();
      mu.t += dt;
      const spd = mu.speed;
      const u = mu.group.userData;

      if (mu.flee) {
        const away = mu.pos.clone().sub(P.pos);
        away.y = 0;
        const dir = away
          .normalize()
          .multiplyScalar(0.65)
          .add(mu.wander.clone().sub(mu.pos).normalize().multiplyScalar(0.55))
          .normalize();
        mu.pos.addScaledVector(dir, spd * dt);
        if (Math.abs(mu.pos.x) > 26) {
          mu.pos.x = clamp(mu.pos.x, -26, 26);
          mu.wander.x = -mu.pos.x;
        }
        if (mu.pos.z > 38 || mu.pos.z < -16) {
          mu.pos.z = clamp(mu.pos.z, -16, 38);
          mu.wander.z = 10 - mu.pos.z;
        }
        mu.group.rotation.y = Math.atan2(dir.x, dir.z);
      } else if (mu.type === 'horn') {
        // French horn keeps mid-range and fires brass sound orbs!
        if (dist > 14) {
          mu.pos.addScaledVector(toP.clone().normalize(), spd * dt);
        } else if (dist < 6) {
          mu.pos.addScaledVector(toP.clone().normalize(), -spd * 0.6 * dt);
        }
        mu.group.rotation.y = Math.atan2(toP.x, toP.z);
        mu.atkT -= dt;
        if (mu.atkT <= 0 && dist < 24) {
          mu.atkT = rand(2.6, 3.8);
          const dir = toP.clone().normalize();
          spawnProjectile('note', mu.pos.x, 1.35, mu.pos.z, dir.x * 10, 0, dir.z * 10, {
            parryable: true,
            color: 0xffb040,
            dmg: 1,
            life: 3.5,
          });
          A.pluck();
        }
      } else {
        if (dist > 2.0) {
          mu.pos.addScaledVector(toP.clone().normalize(), spd * dt);
          mu.group.rotation.y = Math.atan2(toP.x, toP.z);
          mu.state = 'run';
        } else {
          mu.state = 'attack';
          mu.atkT -= dt;
          if (mu.atkT <= 0) {
            mu.atkT = rand(1.3, 2.0);
            if (dist < 2.6) {
              if (P.parry > 0) {
                A.parry();
                G.stats.parries++;
                G.stats.reflects++;
                slowmo(0.28, 0.35);
                hitstop(0.07);
                flashScreen('rgba(160,210,255,0.42)', 0.45);
                G.shake = Math.max(G.shake, 0.4);
                const kd = mu.pos.clone().sub(P.pos);
                kd.y = 0;
                hitMusician(mu, 2, kd.normalize());
                burst(mu.pos.x, 1.3, mu.pos.z, 18, 0x9fd0ff, 6);
                msg('弹反!', '', 0.55);
              } else if (P.dodgeT > 0) {
                triggerPerfectDodge();
              } else {
                damagePlayer(1);
              }
            }
          }
        }
      }

      // articulated leg & arm running animation
      const stride = Math.sin(mu.t * 10);
      u.legL.rotation.x = stride * 0.55;
      u.legR.rotation.x = -stride * 0.55;
      u.armL.rotation.x = -stride * 0.35;
      u.armR.rotation.x = stride * 0.35;
      mu.group.position.y = Math.abs(stride) * 0.06;
    }
  }

  // ---------------- Act 3: Pipe Organ King (3 Movements) ----------------
  function bossCorePos() {
    return G.boss ? G.boss.group.position.clone().add(V3().set(0, 3.65, 2.1)) : V3();
  }
  const PIPE_COL = { 1: 0xff4a1c, 2: 0xe024b0, 3: 0x2090ff };
  const PIPE_BASE_COL = { 1: 0x2a1008, 2: 0x2a0a24, 3: 0x0e2240 };

  function setBossMovement(m) {
    const b = G.boss;
    b.movement = m;
    b.group.userData.pipeMat.color.setHex(PIPE_BASE_COL[m]);
    b.group.userData.pipeMat.emissive.setHex(PIPE_COL[m]);
    b.group.userData.pipeMat.emissiveIntensity = m === 3 ? 2.1 : m === 2 ? 1.9 : 1.75;
    b.group.userData.backAura.material.color.setHex(PIPE_COL[m]);
    b.group.userData.eyeMat.color.setHex(m === 3 ? 0x48b8ff : m === 2 ? 0xff48d8 : 0xff5828);
    b.group.userData.eyeHaloL.material.color.setHex(PIPE_COL[m]);
    b.group.userData.eyeHaloR.material.color.setHex(PIPE_COL[m]);
    S.organLight.color.setHex(PIPE_COL[m]);
    S.organLight.intensity = m === 3 ? 1.75 : m === 2 ? 1.6 : 1.45;
    sub(b.state === 'weak' ? '弱点暴露' : '追击');
    A.setMood('boss' + m);
    A.bossPhase();
    msg(
      ['', '第一节', '第二节', '第三节'][m],
      m === 2 ? '速度渐强 · 双重冲击波' : m === 3 ? '终曲 · 全部音栓全开' : '管风琴之王苏醒',
      1.6
    );
  }

  function startBossIntro() {
    G.phase = 'boss';
    G.musicians.forEach((mu) => disposeGroup(mu.group));
    G.musicians = [];
    if (G.boss) {
      disposeGroup(G.boss.group);
      G.boss = null;
    }
    const g = make.organBoss();
    g.position.set(C.ORGAN.x, -11, C.ORGAN.z);
    scene.add(g);
    G.boss = {
      group: g,
      hp: 300,
      maxhp: 300,
      movement: 1,
      state: 'intro',
      stateT: 0,
      patternT: 1.3,
      weakT: 0,
      weakCd: 9,
      emit: null,
      slamArm: 0,
      slamT: 0,
      hopT: 0,
      dieT: 0,
      invuln: 0,
    };
    setBossMovement(1);
    A.bossIntro();
    P.hp = P.maxhp;
    P.stamina = 100;
    updateHP();
    P.pos.set(0, 0, -10);
    P.vel.set(0, 0, 0);
    G.yaw = 0;
    G.pitch = -0.18;
    showBossBar(true);
    setBossBar(1);
    setChip('', '♪');
    msg('第三幕 · 最终乐章', '管风琴之王', 2.0);
    showTut('左键挥弓 / 长按蓄力音刃 · Shift 闪避红圈与冲击波 · 空格「弹反」金色巨弹破防！');
  }

  function damageBoss(n) {
    const b = G.boss;
    if (!b || b.invuln > 0 || b.state === 'dying' || b.state === 'intro') return;
    b.hp -= n;
    A.bossHit();
    burst(bossCorePos().x, bossCorePos().y, bossCorePos().z, 10, 0xffc060, 6);
    setBossBar(b.hp / b.maxhp);
    const nm = b.hp > 200 ? 1 : b.hp > 100 ? 2 : 3;
    if (nm !== b.movement && b.hp > 0) setBossMovement(nm);
    if (b.hp <= 0) {
      b.hp = 0;
      b.state = 'dying';
      b.dieT = 0;
      b.invuln = 99;
      b.emit = null;
      A.bossDie();
      A.setMood('off');
      msg('管风琴之王 · 击毁!', '', 1.6);
    }
  }

  // ---- Boss attack patterns ----
  const BULLET_COL = { 1: 0xff5a28, 2: 0xe834b8, 3: 0x2898ff };
  function spawnBullet(x, y, z, vx, vy, vz, opts) {
    opts = opts || {};
    const m = G.boss ? G.boss.movement : 1;
    return spawnProjectile('note', x, y, z, vx, vy, vz, {
      dmg: opts.dmg || 1,
      life: opts.life || 7.5,
      parryable: true,
      color: opts.color || BULLET_COL[m],
      r: opts.big ? 0.65 : 0.36,
      big: !!opts.big,
      gravity: opts.gravity || 0,
    });
  }

  function patRing(n, speed) {
    const c = bossCorePos();
    const base = Math.atan2(P.pos.x - c.x, P.pos.z - c.z);
    for (let i = 0; i < n; i++) {
      const a = base + (i / (n - 1) - 0.5) * Math.PI * 1.15;
      spawnBullet(c.x, 1.45, c.z + 1.2, Math.sin(a) * speed, 0, Math.cos(a) * speed);
    }
    A.bossVolley();
  }

  function patAimed(count, spread, speed) {
    const c = bossCorePos();
    const base = Math.atan2(P.pos.x - c.x, P.pos.z - c.z);
    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) / 2) * spread;
      spawnBullet(c.x, 1.45, c.z + 1.2, Math.sin(a) * speed, 0, Math.cos(a) * speed);
    }
    A.bossVolley();
  }

  function patSlam() {
    const b = G.boss;
    const m = b.movement;
    b.slamArm = P.pos.x < 0 ? -1 : 1;
    b.slamT = 1.1;
    const tx = clamp(P.pos.x, -16, 16);
    const tz = clamp(P.pos.z, -16, 6);
    spawnHazardZone(tx, tz, 4.4 + m * 0.45, 1.05);
    if (m >= 2) {
      spawnHazardZone(clamp(tx + rand(-7, 7), -16, 16), clamp(tz + rand(-5, 5), -16, 6), 3.6, 1.25);
    }
    sub('重劈 · 闪出红圈区域!');
  }

  function patShockwave() {
    const b = G.boss;
    const m = b.movement;
    b.hopT = 0.7;
    const c = bossCorePos();
    spawnShockwave(c.x, c.z, 34, 11 + m * 2.2, PIPE_COL[m]);
    if (m >= 2) {
      sched(0.55, () => {
        if (G.boss && G.boss.state !== 'dying') {
          spawnShockwave(c.x, c.z, 34, 12.5 + m * 2.2, 0xffd060);
        }
      });
    }
    sub('冲击波 · Shift 翻滚穿过或弹反!');
  }

  function patRain(n) {
    for (let i = 0; i < n; i++) {
      spawnBullet(
        P.pos.x + rand(-12, 12),
        13 + rand(0, 5),
        P.pos.z + rand(-5, 7),
        rand(-0.4, 0.4),
        -7.5,
        rand(0.2, 1.0)
      );
    }
    A.bossWave();
  }

  function startSpiral(dur, rate, turn) {
    G.boss.emit = { type: 'spiral', t: 0, dur, rate, turn, ang: rand(0, 6), acc: 0 };
    A.bossVolley();
  }

  function fireGoldenOrb() {
    const c = bossCorePos();
    const d = P.pos.clone().add(V3().set(0, 1.1, 0)).sub(c).normalize();
    spawnBullet(c.x, c.y, c.z + 1.0, d.x * 8.2, d.y * 8.2, d.z * 8.2, {
      big: true,
      dmg: 1,
      color: 0xffd848,
      life: 6.5,
    });
    A.bossIntro();
    sub('金色巨弹 · 空格「弹反」回去破防!');
  }

  function choosePattern() {
    const b = G.boss,
      m = b.movement;
    const pool =
      m === 1
        ? ['slam', 'shockwave', 'ring', 'aimed', 'slam']
        : m === 2
        ? ['slam', 'shockwave', 'spiral', 'aimed', 'ring']
        : ['shockwave', 'spiral', 'slam', 'rain', 'ring', 'aimed'];
    const p = pool[Math.floor(Math.random() * pool.length)];
    const sp = 6.8 + m * 1.5;
    if (p === 'slam') patSlam();
    else if (p === 'shockwave') patShockwave();
    else if (p === 'ring') {
      patRing(13 + m * 4, sp);
      sub('声波齐射');
    } else if (p === 'aimed') {
      patAimed(5 + m * 2, 0.2, sp + 2.2);
      sub('聚焦声波');
    } else if (p === 'spiral') {
      startSpiral(2.1, 0.08, 3.0 + m);
      sub('螺旋音符弹幕');
    } else if (p === 'rain') {
      patRain(10 + m * 4);
      sub('管风琴音雨');
    }
  }

  function sub(t) {
    const el = document.getElementById('bossSub');
    if (el && G.boss) {
      el.innerHTML = ['零', '第一节', '第二节', '第三节'][G.boss.movement] + ' · <b>' + t + '</b>';
    }
  }

  function updateBoss(dt) {
    const b = G.boss;
    if (!b) return;
    const u = b.group.userData;
    if (b.invuln > 0 && b.invuln < 90) b.invuln -= dt;

    // animate pipes, crystal, astrolabe rings, breathing & jaw
    const weak = b.state === 'weak';
    u.crystal.rotation.y += dt * (weak ? 4.5 : 1.4);
    u.crystal.rotation.x += dt * (weak ? 2.8 : 0.7);
    u.crystalRing.rotation.z += dt * (weak ? 3.2 : 0.8);
    u.crystalRing2.rotation.z -= dt * (weak ? 2.4 : 0.5);
    u.crystalRing2.rotation.x = Math.sin(G.vt * 2) * 0.45;
    u.crystal.scale.setScalar(weak ? 1.45 + Math.sin(G.vt * 14) * 0.22 : 1.0);
    const mvCol = PIPE_COL[b.movement] || PIPE_COL[1];
    u.crystalMat.color.setHex(weak ? 0xffe050 : mvCol);
    u.crystalMat.emissive.setHex(weak ? 0xffb820 : mvCol);
    u.crystalHalo.material.color.setHex(weak ? 0xffd040 : mvCol);
    u.crystalHalo.material.opacity = weak ? 0.95 : 0.48;
    u.crystalHalo.scale.setScalar(weak ? 4.4 + Math.sin(G.vt * 14) * 0.6 : 3.0);

    for (let i = 0; i < u.pipes.length; i++) {
      u.pipes[i].scale.y = 1 + Math.sin(G.vt * 4.5 + i * 0.65) * 0.055;
    }

    // articulated jaw & idle breathing
    u.jaw.position.y = -0.68 - (b.emit || weak ? 0.22 + Math.sin(G.vt * 10) * 0.08 : Math.sin(G.vt * 2.5) * 0.04);
    u.upper.position.y = Math.sin(G.vt * 2.4) * 0.16;

    // arm animations (slam or playing keyboards!)
    if (b.slamT > 0) {
      b.slamT -= dt;
      const arm = b.slamArm < 0 ? u.armL : u.armR;
      const other = b.slamArm < 0 ? u.armR : u.armL;
      if (b.slamT > 0.25) {
        arm.rotation.x += (-2.2 - arm.rotation.x) * Math.min(1, dt * 8);
      } else {
        arm.rotation.x += (0.55 - arm.rotation.x) * Math.min(1, dt * 18);
      }
      other.rotation.x += (-0.4 - other.rotation.x) * Math.min(1, dt * 5);
    } else if (weak) {
      // staggered pose
      u.armL.rotation.x += (0.4 - u.armL.rotation.x) * Math.min(1, dt * 4);
      u.armR.rotation.x += (0.4 - u.armR.rotation.x) * Math.min(1, dt * 4);
      u.upper.rotation.x = 0.12 + Math.sin(G.vt * 12) * 0.03;
    } else {
      u.upper.rotation.x += (0 - u.upper.rotation.x) * Math.min(1, dt * 4);
      u.armL.rotation.x = -0.35 + Math.sin(G.vt * 4.5) * 0.25;
      u.armR.rotation.x = -0.35 + Math.cos(G.vt * 4.5) * 0.25;
    }

    // stomp hop animation
    if (b.hopT > 0) {
      b.hopT -= dt;
      const f = clamp(b.hopT / 0.7, 0, 1);
      b.group.position.y = C.STAGE_TOP + Math.sin(f * Math.PI) * 2.2;
      u.legL.rotation.x = -Math.sin(f * Math.PI) * 0.4;
      u.legR.rotation.x = -Math.sin(f * Math.PI) * 0.4;
    }

    if (b.state === 'intro') {
      b.group.position.y += (C.STAGE_TOP - b.group.position.y) * Math.min(1, dt * 2.8);
      if (Math.abs(b.group.position.y - C.STAGE_TOP) < 0.08) {
        b.group.position.y = C.STAGE_TOP;
        b.state = 'idle';
        b.patternT = 1.0;
        b.weakCd = 7.5;
      }
      return;
    }
    if (b.state === 'dying') {
      b.dieT += dt;
      b.group.rotation.z = Math.sin(b.dieT * 6) * 0.09 * Math.max(0, 1 - b.dieT * 0.5);
      b.group.position.y = C.STAGE_TOP - Math.min(3.5, b.dieT * 1.8);
      if (Math.random() < 0.55) {
        burst(bossCorePos().x + rand(-4, 4), rand(1.5, 7.5), bossCorePos().z + rand(-1, 2), 8, 0xffa840, 7, 5);
      }
      if (b.dieT > 2.0) finishBoss();
      return;
    }
    if (b.state === 'weak') {
      b.weakT -= dt;
      if (b.weakT <= 0) {
        b.state = 'idle';
        b.patternT = 0.9;
        b.weakCd = rand(8.5, 11.5);
        sub('追击');
      }
      return;
    }

    if (b.emit) {
      const em = b.emit;
      em.t += dt;
      em.ang += em.turn * dt;
      em.acc += dt;
      while (em.acc > em.rate) {
        em.acc -= em.rate;
        const c = bossCorePos();
        spawnBullet(c.x, 1.45, c.z + 1.0, Math.sin(em.ang) * 7.6, 0, Math.cos(em.ang) * 7.6);
      }
      if (em.t > em.dur) b.emit = null;
    }

    b.patternT -= dt;
    if (b.patternT <= 0 && !b.emit) {
      choosePattern();
      b.patternT = 2.1 - b.movement * 0.3 + rand(0, 0.55);
    }

    b.weakCd -= dt;
    if (b.weakCd <= 0 && !b.emit) {
      b.weakCd = rand(9.5, 12.5);
      fireGoldenOrb();
    }
  }

  function clearTransientEffects() {
    G.projectiles.forEach(disposeProjectile);
    G.projectiles = [];
    G.rings.forEach((r) => {
      scene.remove(r.m);
      r.m.geometry.dispose();
      r.m.material.dispose();
    });
    G.rings = [];
    G.hazards.forEach((h) => {
      scene.remove(h.grp);
      h.outer.geometry.dispose();
      h.outer.material.dispose();
      h.fill.geometry.dispose();
      h.fill.material.dispose();
    });
    G.hazards = [];
    G.shockwaves.forEach((s) => {
      scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
    });
    G.shockwaves = [];
    G.slashes.forEach((s) => {
      scene.remove(s.m);
      s.m.geometry.dispose();
      s.m.material.dispose();
    });
    G.slashes = [];
    G.floats.forEach((f) => {
      scene.remove(f.sp);
      if (f.sp.material.map) f.sp.material.map.dispose();
      f.sp.material.dispose();
    });
    G.floats = [];
  }

  function finishBoss() {
    disposeGroup(G.boss.group);
    G.boss = null;
    showBossBar(false);
    // clear remaining hazards/projectiles/effects
    clearTransientEffects();
    A.card();
    msg('管风琴之王 · 败北!', '还有一件事没做……', 1.8);
    sched(2.0, () => {
      if (G.state === 'play') startEncore(); // <-- Act 4!
    });
  }

  // ---------------- Act 4: Encore · 317 Audience ----------------
  function resetAudience() {
    for (let i = 0; i < AUD.count; i++) {
      audAlive[i] = true;
      audKnock[i] = -1;
    }
    const m4 = AUD.m4,
      q = AUD.q,
      e = AUD.e,
      s = AUD.s,
      p = AUD.p;
    s.set(1, 1, 1);
    for (let i = 0; i < AUD.count; i++) {
      const a = AUD.list[i];
      e.set(0, a.ry, 0);
      q.setFromEuler(e);
      p.set(a.x, 0.78, a.z);
      m4.compose(p, q, s);
      AUD.torso.setMatrixAt(i, m4);
      p.set(a.x, 1.34, a.z);
      m4.compose(p, q, s);
      AUD.head.setMatrixAt(i, m4);
    }
    AUD.torso.instanceMatrix.needsUpdate = AUD.head.instanceMatrix.needsUpdate = true;
  }

  function knockAudience(i) {
    if (!audAlive[i]) return;
    audAlive[i] = false;
    audKnock[i] = 0;
    G.stats.audience++;
    A.encorePop();
    const a = AUD.list[i];
    burst(a.x, 1.1, a.z, 5, 0xffd98a, 4.5);
    setChip('第四幕 · 一楼观众 ' + G.stats.audience + ' / 317', '♪');
    if (G.stats.audience >= 317) {
      sched(0.8, () => {
        if (G.phase === 'encore') finishEncore();
      });
    }
  }

  function hitAudienceAt(pos, radius) {
    let n = 0;
    for (let i = 0; i < AUD.count; i++) {
      if (!audAlive[i]) continue;
      const a = AUD.list[i];
      const dx = a.x - pos.x,
        dz = a.z - pos.z;
      if (dx * dx + dz * dz < radius * radius) {
        knockAudience(i);
        n++;
      }
    }
    if (n >= 4) {
      msg(n + ' 人被同时击败!', '', 0.85);
      A.multi(n);
    }
    return n;
  }

  function hitAudienceCone(range) {
    let n = 0;
    for (let i = 0; i < AUD.count; i++) {
      if (!audAlive[i]) continue;
      const a = AUD.list[i];
      const dx = a.x - P.pos.x,
        dz = a.z - P.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < range && (dx * P.face.x + dz * P.face.z) / (d || 1) > 0.25) {
        knockAudience(i);
        n++;
      }
    }
    if (n >= 4) {
      msg(n + ' 人被同时击败!', '', 0.85);
      A.multi(n);
    }
    return n;
  }

  function updateAudience(dt) {
    let dirty = false;
    const m4 = AUD.m4,
      q = AUD.q,
      e = AUD.e,
      s = AUD.s,
      p = AUD.p;
    for (let i = 0; i < AUD.count; i++) {
      if (audKnock[i] < 0) continue;
      audKnock[i] += dt;
      dirty = true;
      const a = AUD.list[i];
      const f = Math.min(1, audKnock[i] / 0.32);
      const sc = 1 - f;
      e.set(f * 1.4, a.ry, f * 0.6);
      q.setFromEuler(e);
      s.set(Math.max(0.01, sc), Math.max(0.01, sc), Math.max(0.01, sc));
      p.set(a.x, 0.78 + Math.sin(f * Math.PI) * 0.6 - f * 0.5, a.z + f * 0.7);
      m4.compose(p, q, s);
      AUD.torso.setMatrixAt(i, m4);
      p.set(a.x, 1.34 + Math.sin(f * Math.PI) * 0.8 - f * 0.7, a.z + f * 0.7);
      m4.compose(p, q, s);
      AUD.head.setMatrixAt(i, m4);
      if (f >= 1) audKnock[i] = -2;
    }
    if (dirty) {
      AUD.torso.instanceMatrix.needsUpdate = AUD.head.instanceMatrix.needsUpdate = true;
    }
  }

  function startEncore() {
    G.phase = 'encore';
    P.hp = P.maxhp;
    P.stamina = 100;
    updateHP();
    P.pos.set(0, 0, 2);
    G.yaw = Math.PI;
    G.pitch = -0.14; // face audience (+z)
    resetAudience();
    A.setMood('encore');
    A.gong();
    setChip('第四幕 · 一楼观众 0 / 317', '♪');
    msg('安 可 !', '把一楼 317 位观众也全部「击败」', 2.0);
    showTut('左键连斩 / 长按蓄力音刃 · 成片横扫观众席！');
  }

  function finishEncore() {
    G.state = 'ending';
    updateCombo();
    A.setMood('off');
    A.victory();
    const r = calcRank();
    document.getElementById('rankR').textContent = r.r;
    document.getElementById('rankL').textContent = r.l;
    document.getElementById('endStats').innerHTML =
      stat('演出用时', fmt(G.stats.time)) +
      stat('弹反次数', G.stats.parries + ' 次') +
      stat('完美闪避', G.stats.perfectDodges + ' 次') +
      stat('击倒乐手', G.stats.kills + ' / 28') +
      stat('受击次数', G.stats.hits + ' 次') +
      stat('最高连击', 'x' + G.stats.maxCombo) +
      stat('一楼观众', G.stats.audience + ' / 317');
    showOv('ovEnd');
    if (isLocked()) document.exitPointerLock();
  }

  function stat(k, v) {
    return '<div class="stat"><span>' + k + '</span><b>' + v + '</b></div>';
  }
  function fmt(t) {
    const m = Math.floor(t / 60),
      s = Math.floor(t % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function calcRank() {
    let score =
      90 -
      G.stats.hits * 6 +
      G.stats.parries * 3 +
      G.stats.perfectDodges * 4 +
      Math.max(0, 90 - G.stats.time) * 0.25;
    if (score >= 95) return { r: 'S', l: '传奇首席' };
    if (score >= 78) return { r: 'A', l: '乐团首席' };
    if (score >= 58) return { r: 'B', l: '中提琴手' };
    return { r: 'C', l: '见习乐手' };
  }

  // ---------------- phase starters ----------------
  function startConductorPhase() {
    G.phase = 'conductor';
    G.time = 0;
    spawnConductor();
    setChip('第一幕 · 指挥 · 还剩 3 次', '♪');
    A.setMood('calm');
    showTut('指挥棒发光飞来时，按 空格 / 右键 「弹反」（共 3 次）');
  }

  function startMusicians() {
    G.phase = 'musicians';
    spawnMusicians();
    setChip('第二幕 · 乐手 0 / 28', '♪');
    A.setMood('boss1');
    msg('第二幕 · 乐团暴动', '击倒全部 28 位乐手', 1.6);
    showTut('WASD 追击 · 左键挥弓 / 长按蓄力音刃 · Shift 闪避 · 空格弹反');
  }

  // ---------------- player update ----------------
  function updatePlayer(dt) {
    const fx = -Math.sin(G.yaw),
      fz = -Math.cos(G.yaw);
    P.face.set(fx, 0, fz);
    const rx = fz,
      rz = -fx;

    let ix = 0,
      iz = 0;
    if (keys.KeyW || keys.ArrowUp) iz += 1;
    if (keys.KeyS || keys.ArrowDown) iz -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (touchMode && joyActive) {
      ix += joyDx;
      iz += -joyDy;
    }
    P.move.set(fx * iz + rx * ix, 0, fz * iz + rz * ix);
    if (P.move.lengthSq() > 1) P.move.normalize();

    // timers
    if (P.iframe > 0) P.iframe -= dt;
    if (P.dodgeT > 0) P.dodgeT -= dt;
    if (P.dodgeCd > 0) P.dodgeCd -= dt;
    if (P.atkCd > 0) P.atkCd -= dt;
    if (P.parry > 0) P.parry -= dt;
    if (P.parryCd > 0) P.parryCd -= dt;
    if (P.swingT > 0) P.swingT -= dt;
    if (P.parryFlash > 0) P.parryFlash -= dt;
    if (P.comboT > 0) {
      P.comboT -= dt;
      if (P.comboT <= 0) P.combo = 0;
    }
    if (P.stamina < 100 && P.dodgeT <= 0) P.stamina = Math.min(100, P.stamina + 18 * dt);

    // dodge input (Shift)
    if (pressed.ShiftLeft || pressed.ShiftRight) doDodge();

    // parry input (Space / Right Click / K)
    if (pressed.Space || mouse.jrd || pressed.KeyK) doParry();

    // attack & hold-charge input (Left Click / J / E)
    if (pressed.KeyE || pressed.KeyQ) {
      bowSwing(true);
    } else {
      if (mouse.jd || pressed.KeyJ) {
        P.charging = true;
        P.chargeT = 0;
      }
      if (P.charging) {
        if (mouse.down || keys.KeyJ) {
          P.chargeT += dt;
          if (P.chargeT > 0.38 && P.chargeT - dt <= 0.38) {
            A.charge();
          }
        } else {
          const charged = P.chargeT >= 0.42;
          P.charging = false;
          P.chargeT = 0;
          bowSwing(charged);
        }
      }
    }

    // velocity
    if (P.dodgeT > 0) {
      P.vel.copy(P.dodgeDir).multiplyScalar(17.5);
    } else {
      const speed = P.charging && P.chargeT > 0.2 ? 4.4 : 7.8;
      P.vel.x += (P.move.x * speed - P.vel.x) * Math.min(1, dt * 11);
      P.vel.z += (P.move.z * speed - P.vel.z) * Math.min(1, dt * 11);
    }
    P.pos.addScaledVector(P.vel, dt);
    P.pos.x = clamp(P.pos.x, -29, 29);
    const minZ = G.phase === 'boss' ? -18.5 : -20.5;
    const maxZ = G.phase === 'encore' ? 58 : 50;
    P.pos.z = clamp(P.pos.z, minZ, maxZ);
    P.pos.y = 0;

    // apply to articulated player mesh
    P.group.position.copy(P.pos);
    P.group.rotation.y = G.yaw + Math.PI;
    P.group.visible = !(P.iframe > 0 && P.dodgeT <= 0 && Math.floor(G.vt * 18) % 2 === 0);

    const u = P.group.userData;
    const speedMag = Math.hypot(P.vel.x, P.vel.z);
    if (P.dodgeT > 0) {
      const df = 1 - P.dodgeT / 0.3;
      u.torso.rotation.x = Math.sin(df * Math.PI) * 0.85;
      P.group.position.y = Math.sin(df * Math.PI) * 0.32;
    } else {
      u.torso.rotation.x += (0 - u.torso.rotation.x) * Math.min(1, dt * 12);
      if (speedMag > 0.5) {
        P.walkT += dt * speedMag * 1.45;
        const st = Math.sin(P.walkT);
        u.legL.rotation.x = st * 0.62;
        u.legR.rotation.x = -st * 0.62;
        u.hips.position.y = 0.72 + Math.abs(st) * 0.05;
      } else {
        u.legL.rotation.x *= Math.max(0, 1 - dt * 10);
        u.legR.rotation.x *= Math.max(0, 1 - dt * 10);
        u.hips.position.y = 0.72;
      }
    }

    // viola (parry / charge) + bow (swing) anim
    const vg = P.viola.group;
    const parrying = P.parry > 0;
    const chargeFrac = P.charging ? clamp(P.chargeT / 0.45, 0, 1) : 0;

    vg.position.lerp(parrying ? V3().set(0, 1.18, 0.52) : P.violaBase, Math.min(1, dt * 16));
    vg.scale.setScalar(parrying ? 1.24 : 1 + chargeFrac * 0.14);
    vg.rotation.y = parrying ? 0 : 0.22;

    if (P.swingT > 0) {
      const f = 1 - P.swingT / P.swingDur;
      const dir = P.atkStep === 1 ? -1 : 1;
      P.bow.rotation.z = 0.22 - Math.sin(f * Math.PI) * 2.0 * dir;
      u.armR.rotation.x = -0.8 - Math.sin(f * Math.PI) * 1.2;
    } else {
      P.bow.rotation.z = 0.22 + chargeFrac * 0.6;
      u.armR.rotation.x = -0.25 - chargeFrac * 0.8;
    }

    // visual feedback for parry shield & charge ring
    const pGlow = P.parryFlash > 0 ? P.parryFlash / 0.34 : 0;
    parryShield.material.opacity = parrying ? 0.78 : pGlow * 0.5;
    parryShield.scale.setScalar(parrying ? 1.0 + Math.sin(G.vt * 24) * 0.06 : 1.15);
    parryShield.rotation.z += dt * 4;

    chargeRing.material.opacity = chargeFrac > 0.15 ? chargeFrac * 0.72 : 0;
    chargeRing.scale.setScalar(0.6 + chargeFrac * 1.1);
    chargeRing.rotation.z -= dt * 3;

    if (chargeFrac > 0.15) {
      P.viola.bodyMat.emissive.setHex(0xffc840);
      P.viola.bodyMat.emissiveIntensity = chargeFrac * 1.1;
      P.viola.aura.material.color.setHex(0xffd860);
      P.viola.aura.material.opacity = chargeFrac * 0.85;
    } else {
      P.viola.bodyMat.emissive.setHex(0x88d4ff);
      P.viola.bodyMat.emissiveIntensity = pGlow * 0.95;
      P.viola.aura.material.color.setHex(0x9fe0ff);
      P.viola.aura.material.opacity = pGlow * 0.75;
    }

    setStam(P.stamina / 100);
    updateActionBtns();
  }

  function updateCamera(dt) {
    // FOV recovery
    if (G.fovKick > 0) {
      G.fovKick = Math.max(0, G.fovKick - dt * 16);
      camera.fov = G.fovBase + G.fovKick;
      camera.updateProjectionMatrix();
    }

    const fx = -Math.sin(G.yaw),
      fz = -Math.cos(G.yaw);
    const isBoss = G.phase === 'boss' && G.boss;
    const dist = isBoss ? 6.8 : G.camDist;
    const camH = isBoss ? 3.2 : G.camH;
    const cp = Math.cos(G.pitch),
      sp = Math.sin(G.pitch);

    const tx = P.pos.x - fx * dist * cp;
    const ty = Math.max(1.3, P.pos.y + camH - sp * dist * 0.45);
    const tz = P.pos.z - fz * dist * cp;
    camera.position.lerp(V3().set(tx, ty, tz), Math.min(1, dt * 12));

    if (G.shake > 0) {
      camera.position.x += rand(-1, 1) * G.shake * 0.32;
      camera.position.y += rand(-1, 1) * G.shake * 0.28;
      G.shake = Math.max(0, G.shake - dt * 2.2);
    }

    if (isBoss) {
      const bp = bossCorePos();
      camera.lookAt(
        P.pos.x * 0.55 + bp.x * 0.45,
        P.pos.y + 1.8 + bp.y * 0.28,
        P.pos.z * 0.55 + bp.z * 0.45
      );
    } else {
      camera.lookAt(P.pos.x + fx * 3.5, P.pos.y + 1.6, P.pos.z + fz * 3.5);
    }
  }

  // ---------------- HUD ----------------
  const $ = (id) => document.getElementById(id);
  function setChip(t) {
    $('chipTxt').textContent = t;
    $('chip').style.display = t ? 'flex' : 'none';
  }
  function showBossBar(on) {
    $('bossbar').style.display = on ? 'block' : 'none';
  }
  function setBossBar(frac) {
    const pct = clamp(frac, 0, 1) * 100 + '%';
    $('bossFill').style.width = pct;
    $('bossDia').style.left = pct;
  }
  function setStam(f) {
    const segs = document.querySelectorAll('#stam .sseg');
    if (segs.length === 5) {
      const val = clamp(f, 0, 1) * 5;
      segs.forEach((el, idx) => {
        const fill = clamp(val - idx, 0, 1);
        el.style.setProperty('--fill', fill * 100 + '%');
        el.firstElementChild.style.width = fill * 100 + '%';
      });
    } else if ($('stamSeg')) {
      $('stamSeg').style.width = clamp(f, 0, 1) * 100 + '%';
    }
  }
  let hpEl = null;
  function updateHP() {
    if (!hpEl) {
      hpEl = document.createElement('div');
      hpEl.style.cssText =
        'position:absolute;left:16px;bottom:44px;font-size:20px;letter-spacing:4px;color:#ff7a6a;text-shadow:0 0 10px rgba(255,80,60,.6)';
      $('hud').appendChild(hpEl);
    }
    hpEl.textContent = '♥'.repeat(Math.max(0, P.hp)) + '♡'.repeat(Math.max(0, P.maxhp - P.hp));
  }
  function showTut(t) {
    const el = $('tut');
    el.textContent = t;
    el.style.display = t ? 'block' : 'none';
  }
  let msgTO = null;
  function msg(big, sub, dur) {
    const b = $('msgBig'),
      s = $('msgSub');
    b.textContent = big || '';
    s.textContent = sub || '';
    b.style.transition = s.style.transition = 'opacity .22s';
    b.style.opacity = big ? 1 : 0;
    s.style.opacity = sub ? 1 : 0;
    if (msgTO) clearTimeout(msgTO);
    if (big || sub) {
      msgTO = setTimeout(() => {
        b.style.opacity = 0;
        s.style.opacity = 0;
      }, (dur || 1.4) * 1000);
    }
  }
  function showOv(id) {
    ['ovTitle', 'ovPause', 'ovDead', 'ovEnd'].forEach((o) => {
      $(o).style.display = o === id ? 'flex' : 'none';
    });
  }
  function updateActionBtns() {
    const pb = $('parryBtn');
    if (pb) pb.classList.toggle('cd', P.parryCd > 0);
    const db = $('dodgeBtn');
    if (db) db.classList.toggle('cd', P.dodgeCd > 0 || P.stamina < 20);
    const cb = $('chargeBtn');
    if (cb) cb.classList.toggle('cd', P.atkCd > 0);
  }
  function setTouchUI(on) {
    $('joy').style.display = on ? 'block' : 'none';
    $('stam').style.display = 'flex';
  }

  // ---------------- flow control ----------------
  function resetGame() {
    G.musicians.forEach((mu) => disposeGroup(mu.group));
    G.musicians = [];
    clearTransientEffects();
    pLife.fill(0);
    for (let k = 0; k < PMAX; k++) pPos[k * 3 + 1] = -999;
    pGeo.attributes.position.needsUpdate = true;
    if (G.boss) {
      disposeGroup(G.boss.group);
      G.boss = null;
    }
    if (G.conductor) {
      disposeGroup(G.conductor.group);
      G.conductor = null;
    }
    Object.assign(G.stats, {
      kills: 0,
      parries: 0,
      perfectDodges: 0,
      hits: 0,
      maxCombo: 0,
      time: 0,
      weak: 0,
      reflects: 0,
      audience: 0,
    });
    G.combo = 0;
    G.comboT = 0;
    G.hitstop = 0;
    G.slowT = 0;
    G.shake = 0;
    G.flash = 0;
    G.fovKick = 0;
    if (camera.fov !== G.fovBase) {
      camera.fov = G.fovBase;
      camera.updateProjectionMatrix();
    }
    G.sched.length = 0;
    P.hp = P.maxhp;
    P.stamina = 100;
    P.iframe = 0;
    P.combo = 0;
    P.comboT = 0;
    P.atkStep = 0;
    P.swingT = 0;
    P.parry = 0;
    P.parryCd = 0;
    P.parryFlash = 0;
    P.atkCd = 0;
    P.dodgeT = 0;
    P.dodgeCd = 0;
    P.perfectUsed = false;
    P.charging = false;
    P.chargeT = 0;
    P.pos.set(C.PLAYER_START.x, 0, C.PLAYER_START.z);
    P.vel.set(0, 0, 0);
    P.group.visible = true;
    P.group.position.copy(P.pos);
    G.yaw = 0;
    G.pitch = -0.22;
    P.group.rotation.y = G.yaw + Math.PI;
    resetAudience();
    updateHP();
    updateCombo();
    showBossBar(false);
    showTut('');
    msg('', '', 0);
    setStam(1);
    A.duck(false);
    S.organLight.color.setHex(PIPE_COL[1]);
    S.organLight.intensity = 1.45;
  }

  function startGame() {
    A.init();
    A.resume();
    resetGame();
    G.state = 'play';
    showOv(null);
    setTouchUI(touchMode);
    startConductorPhase();
  }
  function pauseGame() {
    if (G.state !== 'play') return;
    G.state = 'pause';
    updateCombo();
    A.duck(true);
    A.ui();
    showOv('ovPause');
    if (isLocked()) document.exitPointerLock();
  }
  function resumeGame() {
    if (G.state !== 'pause') return;
    G.state = 'play';
    A.duck(false);
    A.ui();
    showOv(null);
    setTouchUI(touchMode);
  }

  // ---------------- main loop ----------------
  function tick(dt0) {
    G.vt += dt0;
    if (VG3.updateEnvironment) VG3.updateEnvironment(dt0, G.vt);
    updateParticles(dt0);
    updateRings(dt0);
    updateSlashes(dt0);
    updateFloats(dt0);
    updateCombo();

    if (pressed.KeyP || pressed.Escape) {
      if (G.state === 'play') pauseGame();
      else if (G.state === 'pause') resumeGame();
    }
    if (pressed.KeyM) {
      A.setMuted(!A.isMuted());
      $('muteBtn').textContent = A.isMuted() ? '✕' : '♪';
    }
    if (pressed.Enter) {
      if (G.state === 'title' || G.state === 'dead' || G.state === 'ending') startGame();
      else if (G.state === 'pause') resumeGame();
    }

    if (G.hitstop > 0) {
      G.hitstop -= dt0;
    } else {
      let dt = dt0;
      if (G.slowT > 0) {
        G.slowT -= dt0;
        dt = dt0 * G.slowScale;
      }
      if (G.state === 'play') {
        G.stats.time += dt;
        if (G.phase === 'conductor') G.time += dt;
        updateSched(dt);
        updatePlayer(dt);
        if (G.phase === 'conductor') updateConductor(dt);
        else if (G.phase === 'musicians') updateMusicians(dt);
        else if (G.phase === 'boss') updateBoss(dt);
        else if (G.phase === 'encore') updateAudience(dt);
        updateProjectiles(dt);
        updateHazards(dt);
        updateShockwaves(dt);
        if (G.combo !== P.combo) G.combo = P.combo;
      }
      if (G.state === 'title') {
        // gentle cinematic orbit on title screen
        const a = G.vt * 0.14;
        camera.position.set(Math.sin(a) * 14, 6.2 + Math.sin(G.vt * 0.4) * 0.5, -4 + Math.cos(a) * 10);
        camera.lookAt(0, 3.2, -25);
      } else {
        updateCamera(dt0);
      }
    }
    if (G.flash > 0) G.flash -= dt0;
    renderer.render(scene, camera);
    orientHint();

    for (const k in pressed) delete pressed[k];
    mouse.jd = mouse.jrd = mouse.ju = false;
  }

  let lastT = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const now = ts / 1000;
    let dt0 = now - lastT;
    lastT = now;
    if (!(dt0 > 0)) dt0 = 0.016;
    if (dt0 > 0.05) dt0 = 0.05;
    tick(dt0);
  }

  // ---------------- DOM buttons ----------------
  ['startBtn', 'resumeBtn', 'restartBtn', 'deadBtn', 'endBtn'].forEach((id) => {
    const el = $(id);
    if (el) {
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') {
          touchMode = true;
          if (G.state === 'play') setTouchUI(true);
        }
      });
    }
  });
  $('startBtn').onclick = startGame;
  $('resumeBtn').onclick = resumeGame;
  $('restartBtn').onclick = startGame;
  $('deadBtn').onclick = startGame;
  $('endBtn').onclick = startGame;
  $('pauseBtn').onclick = () => {
    if (G.state === 'play') pauseGame();
    else if (G.state === 'pause') resumeGame();
  };
  $('muteBtn').onclick = () => {
    A.setMuted(!A.isMuted());
    $('muteBtn').textContent = A.isMuted() ? '✕' : '♪';
  };
  $('aimBtn').onclick = () => {
    if (G.state === 'play' && !isLocked()) {
      tryPointerLock();
    }
  };
  const touchFromBtn = (e) => {
    if (e.pointerType === 'touch') {
      touchMode = true;
      if (G.state === 'play') setTouchUI(true);
    }
  };
  $('atkBtn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchFromBtn(e);
    bowSwing(false);
  });
  $('parryBtn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchFromBtn(e);
    doParry();
  });
  if ($('dodgeBtn')) {
    $('dodgeBtn').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      touchFromBtn(e);
      doDodge();
    });
  }
  if ($('chargeBtn')) {
    $('chargeBtn').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      touchFromBtn(e);
      bowSwing(true);
    });
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    orientHint();
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  let _hintShown = null;
  function orientHint() {
    const el = $('rotHint');
    if (!el) return;
    const show = VG3.isMobile && window.innerHeight > window.innerWidth && G.state === 'play';
    if (show !== _hintShown) {
      el.style.display = show ? 'block' : 'none';
      _hintShown = show;
    }
  }
  window.addEventListener('orientationchange', orientHint);

  // ---------------- debug helpers ----------------
  window.__VG3 = {
    get G() {
      return G;
    },
    get P() {
      return P;
    },
    start: startGame,
    jumpMusicians: () => {
      startGame();
      if (G.conductor) {
        disposeGroup(G.conductor.group);
        G.conductor = null;
      }
      startMusicians();
    },
    jumpBoss: (m) => {
      startGame();
      if (G.conductor) {
        disposeGroup(G.conductor.group);
        G.conductor = null;
      }
      startBossIntro();
      if (m) {
        G.boss.hp = m === 2 ? 190 : m === 3 ? 90 : 290;
        setBossMovement(m);
        setBossBar(G.boss.hp / G.boss.maxhp);
      }
    },
    jumpEncore: () => {
      startGame();
      if (G.conductor) {
        disposeGroup(G.conductor.group);
        G.conductor = null;
      }
      startEncore();
    },
    hurtBoss: (n) => damageBoss(n == null ? 50 : n),
    endBoss: () => {
      if (G.boss) {
        G.boss.hp = 5;
        damageBoss(50);
      }
    },
    skipAudience: () => {
      for (let i = 0; i < AUD.count; i++) if (audAlive[i]) knockAudience(i);
    },
    bow: () => bowSwing(false),
    charge: () => bowSwing(true),
    parry: doParry,
    dodge: doDodge,
    setView: (yaw, pitch) => {
      if (yaw != null) G.yaw = yaw;
      if (pitch != null) G.pitch = pitch;
    },
    move: (x, z) => {
      P.pos.x = x;
      P.pos.z = z;
    },
  };

  requestAnimationFrame(frame);
})();
