(function () {
  const VG3 = (window.VG3 = window.VG3 || {});
  const THREE = window.THREE;
  const C = (VG3.C = {
    W: 1280, H: 720,
    STAGE_Z: -34, STAGE_TOP: 1,
    CONDUCTOR: { x: 0, z: -24 },
    ORGAN: { x: 0, z: -46 },
    PLAYER_START: { x: 0, z: -15 },
  });
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || ('ontouchstart' in window && Math.min(screen.width, screen.height) < 820);
  VG3.isMobile = isMobile;

  // ---------------- renderer / scene / camera ----------------
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: !isMobile, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.78;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080302);
  scene.fog = new THREE.FogExp2(0x080302, 0.024);

  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 240);
  camera.position.set(0, 4, 12);

  // ---------------- glow texture + halo ----------------
  function makeGlowTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,235,190,0.7)');
    grd.addColorStop(0.6, 'rgba(255,180,90,0.18)'); grd.addColorStop(1, 'rgba(255,160,60,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); return t;
  }
  const GLOW = makeGlowTex();
  function halo(color, size, opacity) {
    const m = new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, opacity: opacity == null ? 0.85 : opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
  }
  VG3.halo = halo;

  // ---------------- lights ----------------
  scene.add(new THREE.AmbientLight(0x3a241a, 0.5));
  scene.add(new THREE.HemisphereLight(0x8a5a3a, 0x160a06, 0.32));
  const key = new THREE.DirectionalLight(0xffe6c0, 0.55);
  key.position.set(14, 30, 18); key.target.position.set(0, 0, -18);
  if (!isMobile) {
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -42; key.shadow.camera.right = 42; key.shadow.camera.top = 42; key.shadow.camera.bottom = -42;
    key.shadow.camera.near = 2; key.shadow.camera.far = 120; key.shadow.bias = -0.0004; key.shadow.radius = 4;
  }
  scene.add(key, key.target);
  const stageSpot = new THREE.SpotLight(0xffd9a0, 1.5, 90, Math.PI / 4.4, 0.6, 1.1);
  stageSpot.position.set(0, 28, -14); stageSpot.target.position.set(0, 0, -28); scene.add(stageSpot, stageSpot.target);
  const organLight = new THREE.PointLight(0xff5a3a, 1.5, 80, 2); organLight.position.set(0, 11, -42); scene.add(organLight);
  const rim = new THREE.DirectionalLight(0x6a4a8a, 0.4); rim.position.set(-18, 16, 24); scene.add(rim);

  VG3.S = { renderer, scene, camera, organLight, stageSpot, key };
  VG3.util = { clamp, rand };

  // ---------------- materials ----------------
  const std = (c, metal, rough, e, ei) => new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough, emissive: e || 0x000000, emissiveIntensity: ei == null ? 1 : ei });
  const M = (VG3.MAT = {
    gold: std(0xd8a850, 0.85, 0.3), goldHi: std(0xffd98a, 0.9, 0.24, 0x663300, 0.5),
    brass: std(0xb8862f, 0.8, 0.4), cymbal: std(0xe0b060, 0.95, 0.2, 0x221100, 0.3),
    suit: std(0x14141c, 0.05, 0.85), suit2: std(0x1e1e2a, 0.05, 0.85), shirt: std(0xf2ead8, 0, 0.7),
    skin: std(0xd8a888, 0, 0.7), hair: std(0x2a1c12, 0, 0.9),
    red: std(0x6a1410, 0, 0.92), redHi: std(0x8a2018, 0, 0.9, 0x300604, 0.4),
    wood: std(0x3a2418, 0, 0.7), woodDark: std(0x241510, 0, 0.8), woodLite: std(0x6a4526, 0, 0.6),
    viola: std(0x8a4a22, 0.15, 0.45), maroon: std(0x4a1420, 0.1, 0.6), maroonHi: std(0x6a1c2c, 0.1, 0.55, 0x30060c, 0.4),
    ivory: std(0xf4ecd8, 0, 0.6), black: std(0x0c0c10, 0, 0.7),
    seat: std(0x8a2418, 0, 0.8), seatDark: std(0x4a1410, 0, 0.85),
    pipe: std(0x2a2a38, 0.6, 0.35, 0x2a3a6a, 1.3),
    glowGold: new THREE.MeshBasicMaterial({ color: 0xffe2a0 }),
  });

  function shadowize(g) { if (isMobile) return; g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } }); }

  // ---------------- models ----------------
  function person(opts) {
    opts = opts || {};
    const g = new THREE.Group();
    const suit = opts.suit || M.suit, skin = opts.skin || M.skin;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.74, 14), suit); torso.position.y = 1.02; g.add(torso);
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 12), M.shirt); shirt.position.set(0, 1.06, 0.06); shirt.scale.z = 0.5; g.add(shirt);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.04), M.black); tie.position.set(0, 1.32, 0.16); g.add(tie);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 14), skin); head.position.y = 1.62; g.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), opts.hair || M.hair); hair.position.set(0, 1.66, -0.02); g.add(hair);
    const armGeo = new THREE.CylinderGeometry(0.07, 0.085, 0.54, 10);
    const armL = new THREE.Mesh(armGeo, suit); armL.position.set(-0.32, 1.04, 0); g.add(armL);
    const armR = new THREE.Mesh(armGeo, suit); armR.position.set(0.32, 1.04, 0); g.add(armR);
    const shGeo = new THREE.SphereGeometry(0.1, 10, 8);
    const shL = new THREE.Mesh(shGeo, suit); shL.position.set(-0.3, 1.3, 0); g.add(shL);
    const shR = new THREE.Mesh(shGeo, suit); shR.position.set(0.3, 1.3, 0); g.add(shR);
    const legGeo = new THREE.CylinderGeometry(0.08, 0.095, 0.64, 10);
    const legL = new THREE.Mesh(legGeo, M.suit2); legL.position.set(-0.13, 0.34, 0); g.add(legL);
    const legR = new THREE.Mesh(legGeo, M.suit2); legR.position.set(0.13, 0.34, 0); g.add(legR);
    shadowize(g);
    g.userData = { torso, head, armL, armR, legL, legR };
    return g;
  }
  function viola(scale) {
    scale = scale || 1;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 16), M.viola); body.scale.set(0.62, 0.84, 0.2); g.add(body);
    const up = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), M.viola); up.scale.set(0.5, 0.5, 0.2); up.position.y = 0.34; g.add(up);
    const fb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 0.04), M.woodDark); fb.position.set(0, 0.12, 0.12); g.add(fb);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.6, 8), M.woodDark); neck.position.set(0, 0.82, 0.06); g.add(neck);
    const scroll = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), M.woodDark); scroll.position.set(0, 1.12, 0.06); g.add(scroll);
    for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.35, 6), M.ivory); s.position.set(-0.06 + i * 0.04, 0.16, 0.16); g.add(s); }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.03), M.ivory); bridge.position.set(0, -0.2, 0.16); g.add(bridge);
    for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.02), M.black); f.position.set(sx * 0.18, -0.05, 0.13); f.rotation.z = sx * 0.3; g.add(f); }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.04), M.black); tail.position.set(0, -0.42, 0.12); g.add(tail);
    g.scale.setScalar(scale); shadowize(g);
    return { group: g, body };
  }
  function bow(scale) {
    scale = scale || 1;
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 1.55, 8), M.woodDark); stick.rotation.z = Math.PI / 2; g.add(stick);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.012, 0.012), M.ivory); hair.position.y = -0.05; g.add(hair);
    const frog = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.06), M.black); frog.position.set(-0.72, 0, 0); g.add(frog);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.04), M.ivory); tip.position.set(0.74, 0, 0); g.add(tip);
    g.scale.setScalar(scale);
    return g;
  }
  function conductor() {
    const g = person({ suit: M.suit });
    const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.5, 14), M.suit); coat.position.y = 0.72; g.add(coat);
    const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.035, 1.05, 8), M.glowGold);
    baton.position.set(0.42, 1.5, 0.2); baton.rotation.z = -0.6; g.add(baton);
    const bh = halo(0xffd060, 0.7, 0.7); bh.position.copy(baton.position); g.add(bh);
    g.userData.baton = baton; g.userData.batonHalo = bh;
    return g;
  }
  function musician(type) {
    const g = person({ suit: type === 'horn' ? M.suit2 : M.suit });
    let inst;
    if (type === 'cello') { inst = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), M.viola); inst.scale.set(0.7, 1.1, 0.4); inst.position.set(0.3, 0.95, 0.2); }
    else if (type === 'horn') { inst = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.06, 10, 18), M.brass); inst.position.set(0.3, 1.2, 0.22); }
    else { inst = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), M.viola); inst.scale.set(1.1, 0.5, 0.4); inst.position.set(0.3, 1.25, 0.2); inst.rotation.z = 0.5; }
    g.add(inst); g.userData.inst = inst;
    return g;
  }
  function organBoss() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.3, 5.5), M.woodDark); base.position.y = 0.65; g.add(base);
    const step = new THREE.Mesh(new THREE.BoxGeometry(11, 0.5, 7), M.wood); step.position.y = 0.25; g.add(step);
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.6, 3.2), M.maroon); body.position.y = 3.7; g.add(body);
    // gold frame
    for (const [w, h, x, y] of [[7.6, 0.4, 0, 6.5], [7.6, 0.4, 0, 1.0], [0.4, 5.9, -3.7, 3.7], [0.4, 5.9, 3.7, 3.7]]) {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3.4), M.gold); fr.position.set(x, y, 0); g.add(fr);
    }
    const kb = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.5, 1.5), M.ivory); kb.position.set(0, 1.5, 1.9); g.add(kb);
    for (let i = 0; i < 16; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.75), M.black); k.position.set(-3.0 + i * 0.4, 1.5, 2.2); g.add(k); }
    // face
    const face = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.5, 0.6), M.gold); face.position.set(0, 4.5, 1.7); g.add(face);
    const browL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.2), M.woodDark); browL.position.set(-0.6, 5.0, 2.0); browL.rotation.z = 0.3; g.add(browL);
    const browR = browL.clone(); browR.position.x = 0.6; browR.rotation.z = -0.3; g.add(browR);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5030 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), eyeMat); eyeL.position.set(-0.6, 4.7, 2.05); g.add(eyeL);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.6; g.add(eyeR);
    const ehL = halo(0xff6030, 0.9, 0.8); ehL.position.copy(eyeL.position); g.add(ehL);
    const ehR = halo(0xff6030, 0.9, 0.8); ehR.position.copy(eyeR.position); g.add(ehR);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.34, 0.2), M.black); mouth.position.set(0, 3.95, 2.05); g.add(mouth);
    // mane of gold spikes
    for (let i = 0; i < 12; i++) { const a = (i / 11) * Math.PI; const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 6), M.gold); sp.position.set(Math.cos(a) * 1.7, 4.5 + Math.sin(a) * 1.5, 1.7); sp.rotation.z = a - Math.PI / 2; g.add(sp); }
    // pipe fan
    const pipes = []; const pipeMat = M.pipe.clone();
    for (let i = 0; i < 30; i++) {
      const a = (-Math.PI / 2.05) + (i / 29) * (Math.PI / 1.02);
      const len = 3.2 + Math.cos(a) * 2.0;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, len, 10), pipeMat);
      const r = 4.6; p.position.set(Math.sin(a) * r, 4.8 + Math.cos(a) * 1.5, -1.3); p.rotation.z = -a; g.add(p); pipes.push(p);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 10), M.gold); cap.position.set(Math.sin(a) * r, 4.8 + Math.cos(a) * 1.5 + len / 2, -1.3); cap.rotation.z = -a; g.add(cap);
    }
    // crystal weak point
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.75), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    crystal.position.set(0, 3.2, 1.8); g.add(crystal);
    const chalo = halo(0xff4030, 2.4, 0.7); chalo.position.copy(crystal.position); g.add(chalo);
    // arms
    const armGeo = new THREE.BoxGeometry(1.0, 3.4, 1.0);
    const armL = new THREE.Mesh(armGeo, M.maroonHi); armL.position.set(-3.8, 3.5, 1.2); g.add(armL);
    const armR = new THREE.Mesh(armGeo, M.maroonHi); armR.position.set(3.8, 3.5, 1.2); g.add(armR);
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), M.gold); handL.position.set(-3.8, 1.7, 1.4); g.add(handL);
    const handR = handL.clone(); handR.position.x = 3.8; g.add(handR);
    // little legs
    const legGeo = new THREE.BoxGeometry(1.2, 1.1, 1.2);
    const legL = new THREE.Mesh(legGeo, M.woodDark); legL.position.set(-2.3, 0.55, 2.7); g.add(legL);
    const legR = new THREE.Mesh(legGeo, M.woodDark); legR.position.set(2.3, 0.55, 2.7); g.add(legR);
    shadowize(g);
    g.userData = { base, body, face, eyeL, eyeR, pipes, pipeMat, crystal, crystalHalo: chalo, armL, armR, legL, legR, eyeMat };
    return g;
  }
  // ---------------- hall ----------------
  function floorTex() {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    const grd = g.createRadialGradient(256, 256, 30, 256, 256, 256);
    grd.addColorStop(0, '#4a2c16'); grd.addColorStop(0.45, '#2c1a0e'); grd.addColorStop(1, '#0e0703');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(120,80,40,0.25)'; g.lineWidth = 2;
    for (let i = 0; i < 24; i++) { g.beginPath(); g.moveTo(0, i * 22); g.lineTo(512, i * 22); g.stroke(); }
    return new THREE.CanvasTexture(c);
  }
  function curtain(w, h, folds) {
    const geo = new THREE.PlaneGeometry(w, h, folds * 4, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 1.5) * 0.4);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, M.red);
  }
  function chandelier() {
    const g = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 7, 6), M.brass); rod.position.y = 3.5; g.add(rod);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), M.goldHi); g.add(core);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.08, 8, 24), M.gold); ring.rotation.x = Math.PI / 2; ring.position.y = -0.3; g.add(ring);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const cd = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), M.glowGold); cd.position.set(Math.cos(a) * 1.4, -0.2, Math.sin(a) * 1.4); g.add(cd);
      const cr = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.4, 6), M.ivory); cr.position.set(Math.cos(a) * 1.4, -0.7, Math.sin(a) * 1.4); cr.rotation.x = Math.PI; g.add(cr); }
    const h = halo(0xffc070, 6, 0.5); g.add(h);
    const pl = new THREE.PointLight(0xffb060, 1.1, 50, 2); g.add(pl);
    return g;
  }
  function buildHall() {
    const hall = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.CircleGeometry(64, 64), new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.5, metalness: 0.05 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 4); floor.receiveShadow = true; hall.add(floor);
    // mandala
    const mand = new THREE.Group();
    for (const [ri, ro, op] of [[3, 3.25, 0.5], [7, 7.2, 0.4], [12, 12.15, 0.35], [18, 18.12, 0.3], [25, 25.1, 0.25]]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(ri, ro, 72), new THREE.MeshBasicMaterial({ color: 0xc89850, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; mand.add(ring);
    }
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const sp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 22), new THREE.MeshBasicMaterial({ color: 0xc89850, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })); sp.position.set(Math.sin(a) * 12, 0.04, Math.cos(a) * 12); sp.rotation.y = a; mand.add(sp); }
    const med = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.MeshBasicMaterial({ color: 0xffc878, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    med.rotation.x = -Math.PI / 2; med.position.y = 0.05; mand.add(med);
    mand.position.set(0, 0, -4); hall.add(mand);
    // stage
    const stage = new THREE.Mesh(new THREE.BoxGeometry(38, 1, 26), M.woodLite); stage.position.set(0, 0.5, C.STAGE_Z); stage.receiveShadow = true; hall.add(stage);
    const stageFront = new THREE.Mesh(new THREE.BoxGeometry(38, 1.0, 0.4), M.gold); stageFront.position.set(0, 0.5, C.STAGE_Z + 13); hall.add(stageFront);
    // backdrop + organ niche
    const back = new THREE.Mesh(new THREE.PlaneGeometry(130, 44), M.maroon); back.position.set(0, 20, -52); hall.add(back);
    for (const s of [-1, 1]) { const pil = new THREE.Mesh(new THREE.BoxGeometry(2.6, 26, 2.4), M.gold); pil.position.set(s * 12, 12, -50); hall.add(pil); }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(12, 1.0, 8, 32, Math.PI), M.gold); arch.position.set(0, 14, -50); hall.add(arch);
    // proscenium
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(40, 3.2, 2.2), M.gold); archTop.position.set(0, 21, -21); hall.add(archTop);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.6, 23, 2.2), M.gold); p.position.set(s * 19.5, 10.5, -21); hall.add(p); }
    const valance = curtain(40, 5, 10); valance.position.set(0, 20, -20); hall.add(valance);
    // side walls + curtains + columns
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(130, 44), M.red); w.rotation.y = -s * Math.PI / 2; w.position.set(s * 41, 20, 4); hall.add(w);
      for (let i = 0; i < 5; i++) { const cu = curtain(5, 30, 4); cu.rotation.y = -s * Math.PI / 2; cu.position.set(s * 39, 15, -30 + i * 16); hall.add(cu); }
      for (let i = 0; i < 6; i++) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 24, 14), M.gold); col.position.set(s * 33, 12, -34 + i * 13); hall.add(col);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 2.2), M.goldHi); cap.position.set(s * 33, 24, -34 + i * 13); hall.add(cap);
        const bs = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 2.4), M.gold); bs.position.set(s * 33, 0.6, -34 + i * 13); hall.add(bs);
      }
    }
    // chandeliers
    for (const [cx, cz] of [[-17, 6], [17, 6], [0, -6], [-12, 26], [12, 26]]) { const ch = chandelier(); ch.position.set(cx, 17, cz); hall.add(ch); }
    // balconies
    for (let tier = 0; tier < 2; tier++) {
      const y = 10 + tier * 6, r = 31 + tier * 4;
      for (let i = 0; i < 11; i++) {
        const a = (-Math.PI / 2.3) + (i / 10) * (Math.PI / 1.15);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.1, 4.2), M.woodDark); seg.position.set(Math.sin(a) * r, y, 6 + Math.cos(a) * r * 0.5); seg.rotation.y = a; hall.add(seg);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.9, 0.3), M.gold); rail.position.set(Math.sin(a) * (r - 1.7), y + 1.0, 6 + Math.cos(a) * (r - 1.7) * 0.5); rail.rotation.y = a; hall.add(rail);
        for (let b = 0; b < 3; b++) { const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), M.glowGold); const ba = a + (b - 1) * 0.18; bulb.position.set(Math.sin(ba) * (r - 1.7), y + 1.5, 6 + Math.cos(ba) * (r - 1.7) * 0.5); hall.add(bulb); }
      }
    }
    // seated orchestra
    const standGeo = new THREE.BoxGeometry(0.7, 0.5, 0.05);
    for (let r = 0; r < 3; r++) {
      const z = -28 - r * 4;
      for (let j = 0; j < 6; j++) {
        const x = (j - 2.5) * 2.7;
        const p = person({ suit: (r + j) % 2 ? M.suit : M.suit2 }); p.scale.setScalar(0.92); p.position.set(x, C.STAGE_TOP - 0.2, z); hall.add(p);
        const st = new THREE.Mesh(standGeo, M.woodDark); st.position.set(x, C.STAGE_TOP + 0.7, z + 0.7); st.rotation.x = -0.3; hall.add(st);
      }
    }
    scene.add(hall);
    return hall;
  }

  // audience (first floor, 317) instanced
  function buildAudience(count) {
    count = count || 317;
    const list = []; let made = 0, row = 0;
    while (made < count) {
      const z = 8 + row * 3.4; const per = Math.min(26, 16 + row); const take = Math.min(per, count - made);
      for (let j = 0; j < take; j++) { const x = (j - (take - 1) / 2) * 1.35; list.push({ x, y: 0, z: z + Math.abs(x) * 0.1, ry: Math.PI }); made++; }
      row++;
    }
    const torso = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.28, 0.7, 10), M.suit2, count);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.18, 10, 8), M.skin, count);
    const seats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.95, 0.55), M.seat, count);
    const seatTop = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.5, 0.12), M.gold, count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = list[i]; e.set(0, a.ry, 0); q.setFromEuler(e);
      p.set(a.x, 0.78, a.z); m4.compose(p, q, s); torso.setMatrixAt(i, m4);
      p.set(a.x, 1.34, a.z); m4.compose(p, q, s); head.setMatrixAt(i, m4);
      p.set(a.x, 0.48, a.z + 0.12); m4.compose(p, q, s); seats.setMatrixAt(i, m4);
      p.set(a.x, 0.95, a.z - 0.18); m4.compose(p, q, s); seatTop.setMatrixAt(i, m4);
    }
    torso.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = seats.instanceMatrix.needsUpdate = seatTop.instanceMatrix.needsUpdate = true;
    scene.add(torso, head, seats, seatTop);
    return { torso, head, seats, list, count, m4, q, e, s, p };
  }

  VG3.build = { hall: buildHall, audience: buildAudience };
  VG3.make = { viola, bow, person, conductor, musician, organBoss };
})();
