(function () {
  const VG3 = (window.VG3 = window.VG3 || {});
  const THREE = window.THREE;
  const C = (VG3.C = {
    W: 1280, H: 720,
    STAGE_Z: -34, STAGE_TOP: 1.0,
    CONDUCTOR: { x: 0, z: -24 },
    ORGAN: { x: 0, z: -25 },
    PLAYER_START: { x: 0, z: -13 },
  });
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const isMobile =
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    ('ontouchstart' in window && Math.min(screen.width, screen.height) < 820);
  VG3.isMobile = isMobile;

  // ---------------- renderer / scene / camera ----------------
  const renderer = new THREE.WebGLRenderer({
    canvas: document.getElementById('game'),
    antialias: !isMobile,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0503);
  scene.fog = new THREE.FogExp2(0x0c0503, 0.017);

  const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 260);
  camera.position.set(0, 4.5, 10);

  // ---------------- procedural textures ----------------
  function makeGlowTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.22, 'rgba(255,240,200,0.8)');
    grd.addColorStop(0.55, 'rgba(255,180,90,0.22)');
    grd.addColorStop(1, 'rgba(255,150,50,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }
  const GLOW = makeGlowTex();

  function makeNoteTex(sym, color) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 8, 64, 64, 60);
    grd.addColorStop(0, 'rgba(255,245,210,0.95)');
    grd.addColorStop(0.45, 'rgba(255,180,90,0.35)');
    grd.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    g.font = 'bold 74px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color || '#fff4d2';
    g.shadowColor = '#ffaa44';
    g.shadowBlur = 14;
    g.fillText(sym || '♪', 64, 68);
    return new THREE.CanvasTexture(c);
  }
  const NOTE_TEX = makeNoteTex('♪');
  VG3.NOTE_TEX = NOTE_TEX;

  function makeWoodTex(baseHex, grainHex, repeatX, repeatY) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = baseHex;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 64; i++) {
      const y = (i / 64) * 256;
      g.strokeStyle = grainHex;
      g.globalAlpha = 0.08 + Math.random() * 0.14;
      g.lineWidth = 1 + Math.random() * 2.5;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(85, y + (Math.random() - 0.5) * 6, 170, y + (Math.random() - 0.5) * 6, 256, y);
      g.stroke();
    }
    g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeFloorTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(256, 256, 24, 256, 256, 260);
    grd.addColorStop(0, '#6a4020');
    grd.addColorStop(0.42, '#432512');
    grd.addColorStop(0.78, '#261409');
    grd.addColorStop(1, '#120804');
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 512);
    // parquet planks
    g.strokeStyle = 'rgba(20, 8, 2, 0.34)';
    g.lineWidth = 1.5;
    for (let y = 0; y < 512; y += 16) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(512, y);
      g.stroke();
      const offset = ((y / 16) % 2) * 32;
      for (let x = offset; x < 512; x += 64) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 16);
        g.stroke();
      }
    }
    // subtle warm wood sheen lines
    g.strokeStyle = 'rgba(232, 180, 100, 0.07)';
    for (let i = 0; i < 40; i++) {
      const y = Math.random() * 512;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(512, y);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeVelvetTex() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    for (let x = 0; x < 256; x++) {
      const wave = 0.5 + 0.5 * Math.sin((x / 256) * Math.PI * 12);
      const r = Math.floor(72 + wave * 68);
      const gr = Math.floor(12 + wave * 14);
      const b = Math.floor(12 + wave * 14);
      g.fillStyle = `rgb(${r},${gr},${b})`;
      g.fillRect(x, 0, 1, 256);
    }
    // gold hem accent at bottom
    const hem = g.createLinearGradient(0, 232, 0, 256);
    hem.addColorStop(0, 'rgba(216,168,80,0)');
    hem.addColorStop(0.5, 'rgba(216,168,80,0.45)');
    hem.addColorStop(1, 'rgba(255,220,130,0.75)');
    g.fillStyle = hem;
    g.fillRect(0, 232, 256, 24);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function halo(color, size, opacity) {
    const m = new THREE.SpriteMaterial({
      map: GLOW,
      color,
      transparent: true,
      opacity: opacity == null ? 0.85 : opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const s = new THREE.Sprite(m);
    s.scale.set(size, size, 1);
    return s;
  }
  VG3.halo = halo;
  VG3.GLOW = GLOW;

  // ---------------- lights ----------------
  scene.add(new THREE.AmbientLight(0x4a2e20, 0.62));
  scene.add(new THREE.HemisphereLight(0xb87c4a, 0x1a0c08, 0.48));

  const key = new THREE.DirectionalLight(0xffebd0, 0.85);
  key.position.set(16, 34, 22);
  key.target.position.set(0, 2, -20);
  if (!isMobile) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -44;
    key.shadow.camera.right = 44;
    key.shadow.camera.top = 44;
    key.shadow.camera.bottom = -44;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 130;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.04;
    key.shadow.radius = 3.5;
  }
  scene.add(key, key.target);

  const stageSpot = new THREE.SpotLight(0xffe0a8, 1.65, 100, Math.PI / 3.8, 0.55, 1.0);
  stageSpot.position.set(0, 30, -8);
  stageSpot.target.position.set(0, 2, -26);
  scene.add(stageSpot, stageSpot.target);

  const organLight = new THREE.PointLight(0xff4a1c, 1.45, 75, 1.7);
  organLight.position.set(0, 10, -20);
  scene.add(organLight);

  const rim = new THREE.DirectionalLight(0x6e58a8, 0.55);
  rim.position.set(-22, 18, 26);
  scene.add(rim);

  VG3.S = { renderer, scene, camera, organLight, stageSpot, key };
  VG3.util = { clamp, rand };

  // ---------------- materials ----------------
  const std = (c, metal, rough, e, ei, map) => {
    const cfg = {
      color: c,
      metalness: metal,
      roughness: rough,
      emissive: e || 0x000000,
      emissiveIntensity: ei == null ? 1 : ei,
    };
    if (map) cfg.map = map;
    return new THREE.MeshStandardMaterial(cfg);
  };

  const woodTex = makeWoodTex('#4d2c19', '#241108', 2, 2);
  const darkWoodTex = makeWoodTex('#2c170f', '#120804', 2, 2);
  const violaTex = makeWoodTex('#a85622', '#642b0e', 1, 1);
  const velvetTex = makeVelvetTex();

  const M = (VG3.MAT = {
    gold: std(0xd8a23e, 0.88, 0.28),
    goldHi: std(0xf4c65c, 0.92, 0.22, 0x381a00, 0.22),
    goldDark: std(0x9a6d28, 0.82, 0.38),
    brass: std(0xc9963a, 0.85, 0.32),
    cymbal: std(0xebc068, 0.95, 0.18, 0x261400, 0.3),
    suit: std(0x161622, 0.08, 0.78),
    suit2: std(0x232334, 0.08, 0.78),
    vest: std(0x281c22, 0.1, 0.7),
    shirt: std(0xf6efe0, 0.02, 0.62),
    skin: std(0xdfb090, 0.02, 0.65),
    hair: std(0x281a10, 0.05, 0.82),
    red: std(0x7c1814, 0.04, 0.88, 0x160202, 0.2, velvetTex),
    redHi: std(0x9a221c, 0.06, 0.82, 0x320604, 0.35),
    wood: std(0x52311d, 0.08, 0.58, 0, 0, woodTex),
    woodDark: std(0x2d1810, 0.08, 0.68, 0, 0, darkWoodTex),
    woodLite: std(0x7a4e2c, 0.06, 0.54, 0, 0, woodTex),
    viola: std(0xb45c26, 0.18, 0.32, 0, 0, violaTex),
    violaRim: std(0x6b2f12, 0.15, 0.42),
    maroon: std(0x380b14, 0.16, 0.48, 0x0a0104, 0.12),
    maroonHi: std(0x521220, 0.18, 0.42, 0x120206, 0.15),
    ivory: std(0xf7f0de, 0.05, 0.45),
    black: std(0x0d0d12, 0.12, 0.55),
    seat: std(0x8e2218, 0.05, 0.78),
    seatDark: std(0x4a120e, 0.05, 0.85),
    pipeMetal: std(0x7c869c, 0.9, 0.22, 0x0a1020, 0.15),
    pipeGlow: std(0x2a1008, 0.45, 0.26, 0xff4a1c, 1.75),
    glowGold: new THREE.MeshBasicMaterial({ color: 0xffe6a4 }),
  });

  function shadowize(g) {
    if (isMobile) return;
    g.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  // ---------------- sculpted figure-8 string instrument shape ----------------
  function makeViolaShape(s) {
    s = s || 1;
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.52 * s);
    // lower bout right
    sh.bezierCurveTo(0.28 * s, -0.52 * s, 0.36 * s, -0.34 * s, 0.34 * s, -0.16 * s);
    // C-bout waist right
    sh.bezierCurveTo(0.32 * s, -0.06 * s, 0.19 * s, -0.05 * s, 0.19 * s, 0.04 * s);
    sh.bezierCurveTo(0.19 * s, 0.12 * s, 0.29 * s, 0.15 * s, 0.28 * s, 0.26 * s);
    // upper bout right to neck
    sh.bezierCurveTo(0.27 * s, 0.42 * s, 0.15 * s, 0.5 * s, 0, 0.5 * s);
    // upper bout left
    sh.bezierCurveTo(-0.15 * s, 0.5 * s, -0.27 * s, 0.42 * s, -0.28 * s, 0.26 * s);
    // C-bout waist left
    sh.bezierCurveTo(-0.29 * s, 0.15 * s, -0.19 * s, 0.12 * s, -0.19 * s, 0.04 * s);
    sh.bezierCurveTo(-0.19 * s, -0.05 * s, -0.32 * s, -0.06 * s, -0.34 * s, -0.16 * s);
    // lower bout left
    sh.bezierCurveTo(-0.36 * s, -0.34 * s, -0.28 * s, -0.52 * s, 0, -0.52 * s);
    return sh;
  }

  const VIOLA_BODY_GEO = new THREE.ExtrudeGeometry(makeViolaShape(1.0), {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 3,
    curveSegments: 16,
  });
  VIOLA_BODY_GEO.center();

  // ---------------- articulated concert musician ----------------
  function person(opts) {
    opts = opts || {};
    const g = new THREE.Group();
    const suit = opts.suit || M.suit;
    const skin = opts.skin || M.skin;
    const hairMat = opts.hair || M.hair;

    const hips = new THREE.Group();
    hips.position.y = 0.72;
    g.add(hips);

    // torso (tapered tuxedo)
    const torso = new THREE.Group();
    hips.add(torso);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.58, 14), suit);
    chest.position.y = 0.34;
    chest.scale.set(1.08, 1, 0.76);
    torso.add(chest);

    // white dress shirt V-front & waistcoat
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.42, 10), M.shirt);
    shirt.position.set(0, 0.37, 0.11);
    shirt.scale.set(1, 1, 0.42);
    torso.add(shirt);

    // tuxedo lapels
    for (const sx of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.34, 0.04), M.black);
      lapel.position.set(sx * 0.1, 0.39, 0.17);
      lapel.rotation.z = -sx * 0.24;
      torso.add(lapel);
    }

    // bow tie
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.085, 4), M.black);
      wing.position.set(sx * 0.045, 0.56, 0.19);
      wing.rotation.z = sx * (Math.PI / 2);
      torso.add(wing);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), M.black);
    knot.position.set(0, 0.56, 0.195);
    torso.add(knot);

    // swallowtail coattails (back)
    for (const sx of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.045), suit);
      tail.position.set(sx * 0.09, -0.1, -0.14);
      tail.rotation.x = 0.12;
      tail.rotation.z = -sx * 0.08;
      torso.add(tail);
    }

    // collar + neck + head
    const headGrp = new THREE.Group();
    headGrp.position.set(0, 0.68, 0);
    torso.add(headGrp);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), skin);
    neck.position.y = 0.04;
    headGrp.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 14), skin);
    head.position.y = 0.21;
    head.scale.set(0.95, 1.06, 0.98);
    headGrp.add(head);

    // sculpted hair cap + back sweep
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairTop.position.set(0, 0.24, -0.02);
    hairTop.rotation.x = -0.18;
    headGrp.add(hairTop);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), hairMat);
    hairBack.position.set(0, 0.18, -0.1);
    hairBack.scale.set(1.05, 0.85, 0.72);
    headGrp.add(hairBack);

    // articulated arms (pivoted at shoulder)
    function makeArm(sx) {
      const grp = new THREE.Group();
      grp.position.set(sx * 0.31, 0.56, 0);
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), suit);
      grp.add(sh);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.34, 10), suit);
      upper.position.y = -0.17;
      grp.add(upper);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.28, 10), suit);
      fore.position.set(0, -0.44, 0.04);
      fore.rotation.x = -0.24;
      grp.add(fore);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.052, 0.05, 10), M.shirt);
      cuff.position.set(0, -0.58, 0.08);
      cuff.rotation.x = -0.24;
      grp.add(cuff);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), skin);
      hand.position.set(0, -0.63, 0.1);
      grp.add(hand);
      return grp;
    }
    const armL = makeArm(-1);
    const armR = makeArm(1);
    torso.add(armL, armR);

    // articulated legs (pivoted at hip)
    function makeLeg(sx) {
      const grp = new THREE.Group();
      grp.position.set(sx * 0.12, 0, 0);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.64, 10), M.suit2);
      leg.position.y = -0.34;
      grp.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.22), M.black);
      shoe.position.set(0, -0.68, 0.04);
      grp.add(shoe);
      return grp;
    }
    const legL = makeLeg(-1);
    const legR = makeLeg(1);
    hips.add(legL, legR);

    shadowize(g);
    g.userData = { hips, torso, head: headGrp, armL, armR, legL, legR };
    return g;
  }

  // ---------------- sculpted 3D viola ----------------
  function viola(scale) {
    scale = scale || 1;
    const g = new THREE.Group();

    // main varnished figure-8 body
    const bodyMat = M.viola.clone();
    const body = new THREE.Mesh(VIOLA_BODY_GEO, bodyMat);
    g.add(body);

    // purfling / dark rim outline
    const rimMesh = new THREE.Mesh(VIOLA_BODY_GEO, M.violaRim);
    rimMesh.scale.set(1.03, 1.02, 0.72);
    g.add(rimMesh);

    // ebony fingerboard
    const fb = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.88, 0.032), M.black);
    fb.position.set(0, 0.38, 0.095);
    g.add(fb);

    // maple neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.56, 8), M.woodLite);
    neck.position.set(0, 0.72, 0.04);
    g.add(neck);

    // pegbox + volute scroll + 4 pegs
    const pegbox = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.055), M.woodDark);
    pegbox.position.set(0, 1.05, 0.04);
    g.add(pegbox);

    const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.026, 8, 14), M.woodDark);
    scroll.position.set(0, 1.19, 0.03);
    scroll.rotation.y = Math.PI / 2;
    g.add(scroll);

    for (let i = 0; i < 4; i++) {
      const sx = i % 2 === 0 ? -1 : 1;
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.14, 6), M.black);
      peg.rotation.z = Math.PI / 2;
      peg.position.set(sx * 0.07, 0.99 + i * 0.04, 0.04);
      g.add(peg);
    }

    // 4 taut strings
    for (let i = 0; i < 4; i++) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1.32, 6), M.ivory);
      st.position.set(-0.036 + i * 0.024, 0.34, 0.125);
      g.add(st);
    }

    // carved bridge
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.055, 0.024), M.ivory);
    bridge.position.set(0, -0.08, 0.115);
    g.add(bridge);

    // tailpiece + chinrest
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.03), M.black);
    tail.position.set(0, -0.34, 0.098);
    g.add(tail);

    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), M.black);
    chin.scale.set(1.1, 0.7, 0.28);
    chin.position.set(-0.14, -0.36, 0.095);
    g.add(chin);

    // F-holes
    for (const sx of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.19, 0.014), M.black);
      f.position.set(sx * 0.15, -0.06, 0.085);
      f.rotation.z = sx * 0.24;
      g.add(f);
    }

    // resonance aura halo (used for parry / charge feedback)
    const aura = halo(0xffe080, 1.6, 0.0);
    aura.position.set(0, 0.05, 0.14);
    g.add(aura);

    g.scale.setScalar(scale);
    shadowize(g);
    return { group: g, body, bodyMat, aura };
  }

  // ---------------- sculpted 3D bow ----------------
  function bow(scale) {
    scale = scale || 1;
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.024, 1.68, 8), M.woodDark);
    stick.rotation.z = Math.PI / 2;
    g.add(stick);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.014, 0.014), M.ivory);
    hair.position.y = -0.048;
    g.add(hair);
    const frog = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.048), M.black);
    frog.position.set(-0.75, -0.02, 0);
    g.add(frog);
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 6), M.gold);
    screw.rotation.z = Math.PI / 2;
    screw.position.set(-0.86, 0, 0);
    g.add(screw);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.032), M.ivory);
    tip.position.set(0.81, -0.02, 0);
    g.add(tip);
    g.scale.setScalar(scale);
    return g;
  }

  // ---------------- conductor ----------------
  function conductor() {
    const g = person({ suit: M.suit });
    // golden shoulder trim for maestro prestige
    for (const sx of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.08), M.gold);
      ep.position.set(sx * 0.28, 0.61, 0);
      g.userData.torso.add(ep);
    }
    // baton attached to right arm
    const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.028, 0.95, 8), M.glowGold);
    baton.position.set(0.02, -0.95, 0.36);
    baton.rotation.x = 1.0;
    g.userData.armR.add(baton);

    const bh = halo(0xffd060, 0.85, 0.85);
    bh.position.set(0.02, -1.25, 0.65);
    g.userData.armR.add(bh);

    g.userData.baton = baton;
    g.userData.batonHalo = bh;
    return g;
  }

  // ---------------- detailed musicians ----------------
  function musician(type) {
    const g = person({ suit: type === 'horn' ? M.suit2 : M.suit });
    let inst;
    if (type === 'cello') {
      inst = new THREE.Group();
      const cb = new THREE.Mesh(VIOLA_BODY_GEO, M.viola);
      cb.scale.set(0.95, 1.05, 1.3);
      inst.add(cb);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.52, 8), M.woodDark);
      neck.position.set(0, 0.68, 0.04);
      inst.add(neck);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), M.brass);
      pin.position.set(0, -0.68, 0);
      inst.add(pin);
      inst.position.set(0.26, 0.92, 0.28);
      inst.rotation.z = -0.18;
    } else if (type === 'horn') {
      inst = new THREE.Group();
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.036, 10, 22), M.brass);
      inst.add(coil);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.026, 8, 18), M.gold);
      inst.add(inner);
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.26, 14, 1, true), M.goldHi);
      bell.position.set(0.18, -0.16, 0.04);
      bell.rotation.z = 0.85;
      inst.add(bell);
      inst.position.set(0.26, 1.24, 0.28);
    } else {
      inst = new THREE.Group();
      const vb = new THREE.Mesh(VIOLA_BODY_GEO, M.viola);
      vb.scale.set(0.55, 0.58, 0.7);
      inst.add(vb);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.32, 6), M.woodDark);
      neck.position.set(0, 0.38, 0.03);
      inst.add(neck);
      inst.position.set(-0.22, 1.28, 0.28);
      inst.rotation.set(0.45, 0.3, -0.5);
    }
    shadowize(inst);
    g.add(inst);
    g.userData.inst = inst;
    return g;
  }

  // ---------------- THE PIPE ORGAN KING (sculpted baroque boss) ----------------
  function organBoss() {
    const g = new THREE.Group();

    // ---- articulated marching pedestal feet ----
    const legL = new THREE.Group();
    legL.position.set(-2.6, 0.9, 1.5);
    const legR = new THREE.Group();
    legR.position.set(2.6, 0.9, 1.5);
    for (const lg of [legL, legR]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.1, 10), M.woodDark);
      col.position.y = -0.35;
      lg.add(col);
      const paw = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.42, 1.7), M.goldDark);
      paw.position.set(0, -0.78, 0.25);
      lg.add(paw);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.14, 1.76), M.gold);
      trim.position.set(0, -0.58, 0.25);
      lg.add(trim);
      g.add(lg);
    }

    // ---- main upper torso group (bobs/tilts during attacks) ----
    const upper = new THREE.Group();
    g.add(upper);

    // stepped mahogany base & plinth
    const step = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.55, 6.2), M.wood);
    step.position.y = 0.85;
    upper.add(step);
    const stepGold = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.16, 6.4), M.gold);
    stepGold.position.y = 1.15;
    upper.add(stepGold);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.35, 4.8), M.woodDark);
    plinth.position.y = 1.85;
    upper.add(plinth);

    // main Baroque mahogany & crimson cabinet
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.8, 5.8, 3.3), M.maroon);
    body.position.y = 4.9;
    upper.add(body);

    // ornate gilded moldings, pilasters & cornice
    const topCornice = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.52, 3.9), M.gold);
    topCornice.position.y = 7.9;
    upper.add(topCornice);
    const subCornice = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.28, 3.6), M.goldDark);
    subCornice.position.y = 7.55;
    upper.add(subCornice);
    const botTrim = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.36, 3.7), M.gold);
    botTrim.position.y = 2.45;
    upper.add(botTrim);

    for (const sx of [-1, 1]) {
      // fluted corner pilasters
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 5.4, 12), M.gold);
      pil.position.set(sx * 3.95, 5.0, 1.55);
      upper.add(pil);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.95), M.goldHi);
      cap.position.set(sx * 3.95, 7.6, 1.55);
      upper.add(cap);
      // side stop-knobs panel
      for (let r = 0; r < 4; r++) {
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), M.ivory);
        knob.position.set(sx * 3.55, 2.75 + r * 0.26, 2.15);
        upper.add(knob);
      }
    }

    // ---- 2-tier organ console keyboards ----
    for (let tier = 0; tier < 2; tier++) {
      const ky = 2.15 + tier * 0.48;
      const kz = 2.45 - tier * 0.42;
      const kbBase = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.24, 1.1), M.woodDark);
      kbBase.position.set(0, ky - 0.1, kz);
      upper.add(kbBase);
      const kb = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.22, 0.85), M.ivory);
      kb.position.set(0, ky + 0.06, kz + 0.08);
      upper.add(kb);
      for (let i = 0; i < 20; i++) {
        if (i % 7 === 2 || i % 7 === 6) continue;
        const bk = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.26, 0.48), M.black);
        bk.position.set(-2.9 + i * 0.305, ky + 0.12, kz - 0.06);
        upper.add(bk);
      }
      // gilded keycheeks
      for (const sx of [-1, 1]) {
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 1.15), M.gold);
        ch.position.set(sx * 3.32, ky + 0.02, kz);
        upper.add(ch);
      }
    }

    // ---- sculpted golden Baroque Lion-King Face ----
    const faceGrp = new THREE.Group();
    faceGrp.position.set(0, 5.95, 1.85);
    upper.add(faceGrp);

    // shield-shaped gilded face backing
    const faceMain = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.25, 2.35, 8), M.gold);
    faceMain.scale.set(1.0, 1.0, 0.42);
    faceGrp.add(faceMain);

    // ornate forehead crown / tiara
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.25, 0.65, 10), M.goldHi);
    crown.position.set(0, 1.32, 0.06);
    crown.scale.set(1, 1, 0.5);
    faceGrp.add(crown);
    for (let i = -2; i <= 2; i++) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72 - Math.abs(i) * 0.1, 6), M.goldHi);
      spire.position.set(i * 0.42, 1.82 - Math.abs(i) * 0.06, 0.12);
      faceGrp.add(spire);
    }

    // fierce sculpted brows & cheekbones
    for (const sx of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.2, 0.28), M.goldDark);
      brow.position.set(sx * 0.56, 0.46, 0.56);
      brow.rotation.z = -sx * 0.28;
      faceGrp.add(brow);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), M.goldHi);
      cheek.scale.set(1.2, 0.75, 0.6);
      cheek.position.set(sx * 0.72, -0.05, 0.44);
      faceGrp.add(cheek);

      const stache = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 6), M.goldHi);
      stache.position.set(sx * 0.52, -0.36, 0.54);
      stache.rotation.z = sx * 1.25;
      faceGrp.add(stache);
    }

    // nose bridge
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.75, 4), M.goldHi);
    nose.position.set(0, 0.08, 0.6);
    nose.rotation.x = 0.22;
    faceGrp.add(nose);

    // blazing eyes + additive halos
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5a30 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), eyeMat);
    eyeL.position.set(-0.56, 0.22, 0.58);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.56;
    faceGrp.add(eyeL, eyeR);

    const ehL = halo(0xff6030, 1.3, 0.9);
    ehL.position.copy(eyeL.position);
    const ehR = halo(0xff6030, 1.3, 0.9);
    ehR.position.copy(eyeR.position);
    faceGrp.add(ehL, ehR);

    // articulated jaw
    const jaw = new THREE.Group();
    jaw.position.set(0, -0.68, 0.46);
    const mouthVoid = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.44, 0.22), M.black);
    mouthVoid.position.y = 0.08;
    jaw.add(mouthVoid);
    const chin = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.36, 0.34), M.gold);
    chin.position.y = -0.22;
    jaw.add(chin);
    faceGrp.add(jaw);

    // radiant golden sun-mane rays around face
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const len = i % 2 === 0 ? 1.15 : 0.78;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.17, len, 5), i % 2 === 0 ? M.goldHi : M.gold);
      ray.position.set(Math.cos(a) * 1.75, Math.sin(a) * 1.65, -0.05);
      ray.rotation.z = a - Math.PI / 2;
      faceGrp.add(ray);
    }

    // ---- colossal 2-layer cathedral pipe fan (45 pipes!) ----
    const pipes = [];
    const pipeMat = M.pipeGlow.clone();
    const pipeBaseY = 6.2;

    // Back majestic fan (29 tall metallic pipes)
    for (let i = 0; i < 29; i++) {
      const frac = i / 28;
      const a = -Math.PI * 0.48 + frac * Math.PI * 0.96;
      const archFactor = Math.cos(a * 0.85);
      const len = 5.4 + archFactor * 4.8 + (i % 2 === 0 ? 0.6 : 0);
      const pGrp = new THREE.Group();
      const rad = 4.6;
      pGrp.position.set(Math.sin(a) * rad, pipeBaseY + Math.cos(a) * 1.8, -1.65);
      pGrp.rotation.z = -a * 0.92;

      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, len, 10), M.pipeMetal);
      tube.position.y = len * 0.42;
      pGrp.add(tube);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.26, 10), M.gold);
      collar.position.y = len * 0.12;
      pGrp.add(collar);

      const crownCap = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.34, 10), M.goldHi);
      crownCap.position.y = len * 0.92;
      pGrp.add(crownCap);

      upper.add(pGrp);
      pipes.push(pGrp);
    }

    // Inner glowing resonance pipes (16 emissive pipes that pulse with music & phase color)
    for (let i = 0; i < 16; i++) {
      const frac = i / 15;
      const a = -Math.PI * 0.42 + frac * Math.PI * 0.84;
      const len = 3.8 + Math.cos(a) * 3.2;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, len, 8), pipeMat);
      p.position.set(Math.sin(a) * 4.0, pipeBaseY + Math.cos(a) * 1.6 + Math.cos(a) * (len * 0.28), -0.95);
      p.rotation.z = -a * 0.86;
      upper.add(p);
      pipes.push(p);
    }

    // giant backlit aura behind pipe fan
    const backAura = halo(0xff4a1c, 19, 0.32);
    backAura.position.set(0, 8.8, -2.6);
    upper.add(backAura);

    // ---- recessed chest Resonance Crystal (Weak Point) ----
    const crystalGrp = new THREE.Group();
    crystalGrp.position.set(0, 3.65, 2.02);
    upper.add(crystalGrp);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xff4a1c,
      emissive: 0xff3010,
      emissiveIntensity: 1.5,
      metalness: 0.2,
      roughness: 0.12,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.82, 0), crystalMat);
    crystalGrp.add(crystal);

    const crystalRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.09, 10, 28), M.goldHi);
    crystalGrp.add(crystalRing);
    const crystalRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.05, 8, 28), M.gold);
    crystalGrp.add(crystalRing2);

    const chalo = halo(0xff4a1c, 3.2, 0.65);
    crystalGrp.add(chalo);

    // ---- articulated giant Baroque Arms ----
    function makeBossArm(sx) {
      const grp = new THREE.Group();
      grp.position.set(sx * 4.75, 6.2, 0.9);

      // heavy gilded shoulder pauldron
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), M.gold);
      pauldron.scale.set(1.15, 0.9, 1.0);
      grp.add(pauldron);
      const pRim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.12, 8, 18), M.goldHi);
      pRim.rotation.x = Math.PI / 2;
      pRim.position.y = -0.35;
      grp.add(pRim);

      // upper arm
      const upArm = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 2.2, 12), M.maroonHi);
      upArm.position.y = -1.35;
      grp.add(upArm);

      // elbow ornament
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 10), M.goldDark);
      elbow.position.y = -2.45;
      grp.add(elbow);

      // forearm
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 2.0, 12), M.maroonHi);
      fore.position.set(0, -3.45, 0.45);
      fore.rotation.x = -0.36;
      grp.add(fore);

      // gilded gauntlet fist
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82, 0), M.goldHi);
      fist.position.set(0, -4.45, 0.92);
      fist.scale.set(1.0, 0.95, 1.15);
      grp.add(fist);

      return grp;
    }
    const armL = makeBossArm(-1);
    const armR = makeBossArm(1);
    upper.add(armL, armR);

    shadowize(g);
    g.userData = {
      upper,
      body,
      face: faceGrp,
      jaw,
      eyeL,
      eyeR,
      eyeHaloL: ehL,
      eyeHaloR: ehR,
      eyeMat,
      pipes,
      pipeMat,
      backAura,
      crystal,
      crystalMat,
      crystalGrp,
      crystalRing,
      crystalRing2,
      crystalHalo: chalo,
      armL,
      armR,
      legL,
      legR,
    };
    return g;
  }

  // ---------------- Grand Golden Concert Hall ----------------
  function curtain(w, h, folds) {
    const geo = new THREE.PlaneGeometry(w, h, folds * 4, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setZ(i, Math.sin(x * 1.45) * 0.48);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, M.red);
  }

  function chandelier() {
    const g = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8, 8), M.brass);
    rod.position.y = 4.0;
    g.add(rod);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 12), M.goldHi);
    g.add(core);
    // 2 crystal tiers
    for (const [rad, y, cnt] of [
      [1.75, -0.35, 12],
      [1.05, -1.15, 8],
    ]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.08, 8, 28), M.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2;
        const cd = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), M.glowGold);
        cd.position.set(Math.cos(a) * rad, y + 0.16, Math.sin(a) * rad);
        g.add(cd);
        const drop = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.42, 6), M.ivory);
        drop.position.set(Math.cos(a) * rad, y - 0.35, Math.sin(a) * rad);
        drop.rotation.x = Math.PI;
        g.add(drop);
      }
    }
    const h = halo(0xffc478, 8.5, 0.55);
    g.add(h);
    const pl = new THREE.PointLight(0xffb464, 1.25, 52, 1.9);
    g.add(pl);
    return g;
  }

  // floating golden dust motes & volumetric spotlight cones
  let dustPoints = null;
  let mandalaGroup = null;

  function buildHall() {
    const hall = new THREE.Group();

    // parquet concert hall floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(68, 72),
      new THREE.MeshStandardMaterial({
        map: makeFloorTex(),
        roughness: 0.42,
        metalness: 0.08,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 4);
    floor.receiveShadow = true;
    hall.add(floor);

    // ornate golden floor mandala
    const mand = (mandalaGroup = new THREE.Group());
    for (const [ri, ro, op] of [
      [2.8, 3.1, 0.55],
      [6.8, 7.05, 0.42],
      [11.8, 12.02, 0.38],
      [17.6, 17.8, 0.32],
      [24.8, 25.0, 0.25],
    ]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(ri, ro, 72),
        new THREE.MeshBasicMaterial({
          color: 0xe2b462,
          transparent: true,
          opacity: op,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      mand.add(ring);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sp = new THREE.Mesh(
        new THREE.BoxGeometry(i % 2 === 0 ? 0.16 : 0.08, 0.02, 24),
        new THREE.MeshBasicMaterial({
          color: 0xdca854,
          transparent: true,
          opacity: i % 2 === 0 ? 0.24 : 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sp.position.set(Math.sin(a) * 12, 0.04, Math.cos(a) * 12);
      sp.rotation.y = a;
      mand.add(sp);
    }
    const med = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffd084,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    med.rotation.x = -Math.PI / 2;
    med.position.y = 0.05;
    mand.add(med);
    mand.position.set(0, 0, -5);
    hall.add(mand);

    // elevated concert stage with gold trim & footlights
    const stage = new THREE.Mesh(new THREE.BoxGeometry(40, 1.0, 26), M.woodLite);
    stage.position.set(0, 0.5, C.STAGE_Z);
    stage.receiveShadow = true;
    hall.add(stage);

    const stageFront = new THREE.Mesh(new THREE.BoxGeometry(40.2, 0.26, 0.5), M.gold);
    stageFront.position.set(0, 0.92, C.STAGE_Z + 13.05);
    hall.add(stageFront);
    const stageBase = new THREE.Mesh(new THREE.BoxGeometry(40.2, 0.22, 0.45), M.goldDark);
    stageBase.position.set(0, 0.12, C.STAGE_Z + 13.05);
    hall.add(stageBase);

    // warm stage footlights
    for (let i = -7; i <= 7; i++) {
      const fx = i * 2.4;
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 8), M.brass);
      hood.position.set(fx, 1.08, C.STAGE_Z + 12.7);
      hall.add(hood);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), M.glowGold);
      bulb.position.set(fx, 1.12, C.STAGE_Z + 12.6);
      hall.add(bulb);
    }

    // conductor podium on stage
    const podium = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.42, 2.2), M.woodDark);
    podium.position.set(0, C.STAGE_TOP + 0.21, C.CONDUCTOR.z);
    hall.add(podium);
    const podTrim = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.08, 2.3), M.gold);
    podTrim.position.set(0, C.STAGE_TOP + 0.42, C.CONDUCTOR.z);
    hall.add(podTrim);

    // backdrop wall + grand organ alcove arch
    const back = new THREE.Mesh(new THREE.PlaneGeometry(140, 48), M.maroon);
    back.position.set(0, 22, -52);
    hall.add(back);

    for (const s of [-1, 1]) {
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 26, 16), M.gold);
      pil.position.set(s * 13, 13, -49);
      hall.add(pil);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 3.2), M.goldHi);
      cap.position.set(s * 13, 26, -49);
      hall.add(cap);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(13, 1.15, 10, 36, Math.PI), M.gold);
    arch.position.set(0, 15, -49);
    hall.add(arch);

    // proscenium arch + velvet curtains
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(44, 3.6, 2.6), M.gold);
    archTop.position.set(0, 22, -20.5);
    hall.add(archTop);
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.8, 24, 2.6), M.gold);
      p.position.set(s * 20.5, 11, -20.5);
      hall.add(p);
      // heavy side velvet drapes framing the stage
      const sideCurtain = curtain(7.5, 24, 6);
      sideCurtain.position.set(s * 17.5, 12, -19.2);
      hall.add(sideCurtain);
    }
    const valance = curtain(42, 5.4, 12);
    valance.position.set(0, 20.5, -19.2);
    hall.add(valance);

    // side walls, curtains & fluted golden Corinthian columns
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(140, 48), M.red);
      w.rotation.y = (-s * Math.PI) / 2;
      w.position.set(s * 42, 22, 4);
      hall.add(w);
      for (let i = 0; i < 7; i++) {
        const cu = curtain(6, 32, 5);
        cu.rotation.y = (-s * Math.PI) / 2;
        cu.position.set(s * 40, 16, -34 + i * 16);
        hall.add(cu);
      }
      for (let i = 0; i < 8; i++) {
        const cz = -36 + i * 13;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.92, 25, 16), M.gold);
        col.position.set(s * 34, 12.5, cz);
        hall.add(col);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.1, 2.5), M.goldHi);
        cap.position.set(s * 34, 25.2, cz);
        hall.add(cap);
        const bs = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 2.6), M.goldDark);
        bs.position.set(s * 34, 0.7, cz);
        hall.add(bs);
      }
    }

    // rear auditorium wall, royal box arch, drapes & warm fill light (+z end)
    const rearWall = new THREE.Mesh(new THREE.PlaneGeometry(92, 48), M.maroon);
    rearWall.rotation.y = Math.PI;
    rearWall.position.set(0, 22, 68);
    hall.add(rearWall);

    for (const s of [-1, 1]) {
      const rPil = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 25, 16), M.gold);
      rPil.position.set(s * 13, 12.5, 65.5);
      hall.add(rPil);
      const rCap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 2.8), M.goldHi);
      rCap.position.set(s * 13, 25.2, 65.5);
      hall.add(rCap);
      const rBase = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.3, 2.9), M.goldDark);
      rBase.position.set(s * 13, 0.65, 65.5);
      hall.add(rBase);

      for (const cx of [21, 29]) {
        const dr = curtain(7.5, 28, 6);
        dr.rotation.y = Math.PI;
        dr.position.set(s * cx, 15, 66.2);
        hall.add(dr);
      }
    }
    const rearArch = new THREE.Mesh(new THREE.TorusGeometry(13, 1.05, 10, 36, Math.PI), M.gold);
    rearArch.position.set(0, 15, 65.5);
    hall.add(rearArch);
    const rearDrape = curtain(24, 9, 10);
    rearDrape.rotation.y = Math.PI;
    rearDrape.position.set(0, 23, 66.2);
    hall.add(rearDrape);

    const rearFill = new THREE.PointLight(0xffb870, 1.4, 78, 1.5);
    rearFill.position.set(0, 14, 48);
    hall.add(rearFill);

    // chandeliers
    for (const [cx, cz] of [
      [-17, 4],
      [17, 4],
      [0, -7],
      [-13, 26],
      [13, 26],
      [-13, 46],
      [13, 46],
    ]) {
      const ch = chandelier();
      ch.position.set(cx, 18.5, cz);
      hall.add(ch);
    }

    // wrap-around balconies (2 tiers: side galleries + curved rear royal gallery)
    for (let tier = 0; tier < 2; tier++) {
      const y = 10.5 + tier * 6.4;
      const rx = 31.5 + tier * 3.5;
      const rz = 20 + tier * 2.5;
      // side balcony wings along z = 6..40
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const wz = 6 + i * 11;
          const wing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 11.4), M.woodDark);
          wing.position.set(s * rx, y, wz);
          hall.add(wing);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.95, 11.4), M.gold);
          rail.position.set(s * (rx - 1.8), y + 1.05, wz);
          hall.add(rail);
          for (let b = 0; b < 3; b++) {
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), M.glowGold);
            bulb.position.set(s * (rx - 1.8), y + 1.58, wz + (b - 1) * 3.6);
            hall.add(bulb);
          }
        }
      }
      // curved rear balcony around z = 44..66.5
      for (let i = 0; i < 13; i++) {
        const a = -Math.PI / 2 + (i / 12) * Math.PI;
        const ry = Math.atan2(Math.sin(a) * rz, Math.cos(a) * rx);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.2, 4.4), M.woodDark);
        seg.position.set(Math.sin(a) * rx, y, 44 + Math.cos(a) * rz);
        seg.rotation.y = ry;
        hall.add(seg);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.95, 0.34), M.gold);
        rail.position.set(Math.sin(a) * (rx - 1.8), y + 1.05, 44 + Math.cos(a) * (rz - 1.8));
        rail.rotation.y = ry;
        hall.add(rail);
        for (let b = 0; b < 3; b++) {
          const ba = a + (b - 1) * 0.08;
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), M.glowGold);
          bulb.position.set(Math.sin(ba) * (rx - 1.8), y + 1.58, 44 + Math.cos(ba) * (rz - 1.8));
          hall.add(bulb);
        }
      }
    }

    // volumetric-style theatrical spotlight cones
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffd890,
      transparent: true,
      opacity: 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const [sx, sz, rx, rz] of [
      [0, -24, 0.1, 0],
      [-12, -16, 0.18, -0.22],
      [12, -16, 0.18, 0.22],
    ]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(11, 32, 24, 1, true), coneMat);
      cone.position.set(sx, 15, sz);
      cone.rotation.set(rx, 0, rz);
      hall.add(cone);
    }

    // floating golden dust motes for 3D depth
    const dCount = isMobile ? 80 : 180;
    const dPos = new Float32Array(dCount * 3);
    for (let i = 0; i < dCount; i++) {
      dPos[i * 3] = rand(-28, 28);
      dPos[i * 3 + 1] = rand(1.0, 18.0);
      dPos[i * 3 + 2] = rand(-34, 62);
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dustPoints = new THREE.Points(
      dGeo,
      new THREE.PointsMaterial({
        map: GLOW,
        color: 0xffdfa0,
        size: 0.42,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    hall.add(dustPoints);

    // seated background orchestra (behind conductor)
    const standGeo = new THREE.BoxGeometry(0.75, 0.52, 0.05);
    const sheetGeo = new THREE.BoxGeometry(0.62, 0.42, 0.06);
    for (let r = 0; r < 3; r++) {
      const z = -29 - r * 3.8;
      for (let j = 0; j < 6; j++) {
        const x = (j - 2.5) * 3.0;
        const p = person({ suit: (r + j) % 2 ? M.suit : M.suit2 });
        p.scale.setScalar(0.9);
        p.position.set(x, C.STAGE_TOP - 0.22, z);
        hall.add(p);
        const st = new THREE.Mesh(standGeo, M.woodDark);
        st.position.set(x, C.STAGE_TOP + 0.72, z + 0.75);
        st.rotation.x = -0.32;
        hall.add(st);
        const sh = new THREE.Mesh(sheetGeo, M.ivory);
        sh.position.set(x, C.STAGE_TOP + 0.75, z + 0.73);
        sh.rotation.x = -0.32;
        hall.add(sh);
      }
    }

    scene.add(hall);
    return hall;
  }

  function updateEnvironment(dt, vt) {
    if (dustPoints) {
      const pos = dustPoints.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * (0.18 + (i % 5) * 0.04);
        if (y > 18.5) y = 1.0;
        pos.setY(i, y);
        pos.setX(i, pos.getX(i) + Math.sin(vt * 0.6 + i) * dt * 0.12);
      }
      pos.needsUpdate = true;
    }
    if (mandalaGroup) {
      mandalaGroup.rotation.y = vt * 0.03;
    }
  }

  // ---------------- 317 instanced audience ----------------
  function buildAudience(count) {
    count = count || 317;
    const list = [];
    let made = 0,
      row = 0;
    while (made < count) {
      const z = 8 + row * 3.35;
      const per = Math.min(26, 16 + row);
      const take = Math.min(per, count - made);
      for (let j = 0; j < take; j++) {
        const x = (j - (take - 1) / 2) * 1.38;
        list.push({ x, y: 0, z: z + Math.abs(x) * 0.09, ry: Math.PI });
        made++;
      }
      row++;
    }
    const torso = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.28, 0.72, 10), M.suit2, count);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.18, 10, 8), M.skin, count);
    const seats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.76, 0.96, 0.58), M.seat, count);
    const seatTop = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.24, 0.16), M.gold, count);
    torso.castShadow = torso.receiveShadow = false;
    head.castShadow = head.receiveShadow = false;
    seats.castShadow = seats.receiveShadow = false;
    seatTop.castShadow = seatTop.receiveShadow = false;
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      s = new THREE.Vector3(1, 1, 1),
      p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = list[i];
      e.set(0, a.ry, 0);
      q.setFromEuler(e);
      p.set(a.x, 0.78, a.z);
      m4.compose(p, q, s);
      torso.setMatrixAt(i, m4);
      p.set(a.x, 1.34, a.z);
      m4.compose(p, q, s);
      head.setMatrixAt(i, m4);
      p.set(a.x, 0.48, a.z + 0.14);
      m4.compose(p, q, s);
      seats.setMatrixAt(i, m4);
      p.set(a.x, 1.06, a.z + 0.34);
      m4.compose(p, q, s);
      seatTop.setMatrixAt(i, m4);
    }
    torso.instanceMatrix.needsUpdate =
      head.instanceMatrix.needsUpdate =
      seats.instanceMatrix.needsUpdate =
      seatTop.instanceMatrix.needsUpdate =
        true;
    scene.add(torso, head, seats, seatTop);
    return { torso, head, seats, list, count, m4, q, e, s, p };
  }

  VG3.VIOLA_BODY_GEO = VIOLA_BODY_GEO;
  VG3.build = { hall: buildHall, audience: buildAudience };
  VG3.make = { viola, bow, person, conductor, musician, organBoss };
  VG3.updateEnvironment = updateEnvironment;
})();
