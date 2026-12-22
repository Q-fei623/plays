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

  // ---------------- renderer / scene / camera ----------------
  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || ('ontouchstart' in window && Math.min(screen.width, screen.height) < 820);
  VG3.isMobile = isMobile;
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game'), antialias: !isMobile, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070302);
  scene.fog = new THREE.Fog(0x070302, 22, 82);

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 220);
  camera.position.set(0, 4, 12);

  // lights (dark warm theater)
  scene.add(new THREE.AmbientLight(0x2a1812, 0.75));
  const hemi = new THREE.HemisphereLight(0x6a4630, 0x120806, 0.4); scene.add(hemi);
  const stageSpot = new THREE.SpotLight(0xffd9a0, 1.7, 80, Math.PI / 4.2, 0.55, 1.1);
  stageSpot.position.set(0, 26, -16); stageSpot.target.position.set(0, 0, -28); scene.add(stageSpot, stageSpot.target);
  const organLight = new THREE.PointLight(0xff5a3a, 1.4, 70, 2); organLight.position.set(0, 10, -42); scene.add(organLight);
  const chandA = new THREE.PointLight(0xffb060, 1.2, 52, 2); chandA.position.set(-16, 15, 8); scene.add(chandA);
  const chandB = new THREE.PointLight(0xffb060, 1.2, 52, 2); chandB.position.set(16, 15, 8); scene.add(chandB);
  const chandC = new THREE.PointLight(0xffb060, 1.1, 52, 2); chandC.position.set(0, 16, -4); scene.add(chandC);

  VG3.S = { renderer, scene, camera, organLight, stageSpot };
  VG3.util = { clamp, rand };

  // ---------------- materials ----------------
  const lam = (c, e, ei) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0x000000, emissiveIntensity: ei || 1 });
  const M = (VG3.MAT = {
    gold: lam(0xd8a850), goldHi: lam(0xffd98a, 0xffb040, 0.6),
    brass: lam(0xb8862f), brassHi: lam(0xffc860, 0xff9020, 0.5),
    cymbal: lam(0xd8a850, 0x2a1800, 0.35),
    suit: lam(0x15151d), suit2: lam(0x20202c), shirt: lam(0xf2ead8),
    skin: lam(0xd8a888), hair: lam(0x2a1c12),
    red: lam(0x6a1a16), redHi: lam(0x8a2018, 0x400a06, 0.5),
    wood: lam(0x3a2418), woodDark: lam(0x241510), woodLite: lam(0x5a3a24),
    maroon: lam(0x4a1420), maroonHi: lam(0x6a1c2c, 0x30060c, 0.5),
    ivory: lam(0xf4ecd8), black: lam(0x0c0c10),
    seat: lam(0x7a2018), seatDark: lam(0x4a1410),
    glowGold: new THREE.MeshBasicMaterial({ color: 0xffd98a }),
    pipe: lam(0x9aa6c8, 0x2a3a6a, 0.7),
  });

  // ---------------- model factories ----------------
  function cymbals(scale) {
    const g = new THREE.Group(); scale = scale || 1;
    const geo = new THREE.CylinderGeometry(0.27 * scale, 0.27 * scale, 0.03, 22);
    const L = new THREE.Mesh(geo, M.cymbal); L.rotation.x = Math.PI / 2; L.position.set(-0.36 * scale, 0, 0.1);
    const R = new THREE.Mesh(geo, M.cymbal); R.rotation.x = Math.PI / 2; R.position.set(0.36 * scale, 0, 0.1);
    g.add(L, R); g.userData = { L, R };
    return g;
  }
  function person(opts) {
    opts = opts || {};
    const g = new THREE.Group();
    const suit = opts.suit || M.suit, skin = opts.skin || M.skin;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.3), suit); torso.position.y = 1.02; g.add(torso);
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.5, 0.04), M.shirt); shirt.position.set(0, 1.05, 0.16); g.add(shirt);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), skin); head.position.y = 1.62; g.add(head);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.34), opts.hair || M.hair); hair.position.set(0, 1.74, -0.02); g.add(hair);
    const armGeo = new THREE.BoxGeometry(0.13, 0.52, 0.13);
    const armL = new THREE.Mesh(armGeo, suit); armL.position.set(-0.33, 1.05, 0); g.add(armL);
    const armR = new THREE.Mesh(armGeo, suit); armR.position.set(0.33, 1.05, 0); g.add(armR);
    const legGeo = new THREE.BoxGeometry(0.16, 0.62, 0.16);
    const legL = new THREE.Mesh(legGeo, M.suit2); legL.position.set(-0.13, 0.34, 0); g.add(legL);
    const legR = new THREE.Mesh(legGeo, M.suit2); legR.position.set(0.13, 0.34, 0); g.add(legR);
    g.userData = { torso, head, armL, armR, legL, legR };
    return g;
  }
  function conductor() {
    const g = person({ suit: M.suit });
    const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 1.0, 8), M.glowGold);
    baton.position.set(0.4, 1.5, 0.2); baton.rotation.z = -0.6; g.add(baton);
    g.userData.baton = baton;
    return g;
  }
  function musician(type) {
    const g = person({ suit: type === 'horn' ? M.suit2 : M.suit });
    let inst;
    if (type === 'cello') { inst = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.12), M.woodLite); inst.position.set(0.28, 0.9, 0.18); }
    else if (type === 'horn') { inst = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.06, 8, 16), M.brass); inst.position.set(0.3, 1.2, 0.2); }
    else { inst = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.06), M.woodLite); inst.position.set(0.3, 1.25, 0.2); inst.rotation.z = 0.5; }
    g.add(inst); g.userData.inst = inst;
    return g;
  }

  // organ boss
  function organBoss() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 5), M.woodDark); base.position.y = 0.6; g.add(base);
    const body = new THREE.Mesh(new THREE.BoxGeometry(7, 5.4, 3), M.maroon); body.position.y = 3.6; g.add(body);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.5, 1.4), M.ivory); kb.position.set(0, 1.5, 1.8); g.add(kb);
    for (let i = 0; i < 14; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.7), M.black); k.position.set(-2.9 + i * 0.45, 1.5, 2.1); g.add(k); }
    // face mask
    const face = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 0.6), M.gold); face.position.set(0, 4.4, 1.6); g.add(face);
    const eyeG = new THREE.MeshBasicMaterial({ color: 0xff5030 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), eyeG); eyeL.position.set(-0.6, 4.7, 1.95); g.add(eyeL);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.6; g.add(eyeR);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.2), M.black); mouth.position.set(0, 3.9, 1.95); g.add(mouth);
    // pipe fan
    const pipes = [];
    const pipeMat = M.pipe.clone();
    for (let i = 0; i < 26; i++) {
      const a = (-Math.PI / 2.1) + (i / 25) * (Math.PI / 1.05);
      const len = 3.4 + Math.cos(a) * 1.6;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, len, 8), pipeMat);
      const r = 4.4;
      p.position.set(Math.sin(a) * r, 4.6 + Math.cos(a) * 1.4, -1.2);
      p.rotation.z = -a; g.add(p); pipes.push(p);
    }
    // crystal weak point
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    crystal.position.set(0, 3.2, 1.7); g.add(crystal);
    // arms
    const armGeo = new THREE.BoxGeometry(1.0, 3.2, 1.0);
    const armL = new THREE.Mesh(armGeo, M.maroonHi); armL.position.set(-3.6, 3.4, 1.2); g.add(armL);
    const armR = new THREE.Mesh(armGeo, M.maroonHi); armR.position.set(3.6, 3.4, 1.2); g.add(armR);
    // little legs
    const legGeo = new THREE.BoxGeometry(1.1, 1.0, 1.1);
    const legL = new THREE.Mesh(legGeo, M.woodDark); legL.position.set(-2.2, 0.5, 2.6); g.add(legL);
    const legR = new THREE.Mesh(legGeo, M.woodDark); legR.position.set(2.2, 0.5, 2.6); g.add(legR);
    g.userData = { base, body, face, eyeL, eyeR, pipes, pipeMat, crystal, armL, armR, legL, legR, eyeMat: eyeG };
    return g;
  }

  // viola (held as shield) + bow
  function viola(scale) {
    scale = scale || 1;
    const g = new THREE.Group();
    const wood = lam(0x8a4a22), woodD = lam(0x5a2e14);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), wood);
    body.scale.set(0.62, 0.82, 0.2); g.add(body);
    const waist = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), wood);
    waist.scale.set(0.5, 0.5, 0.2); waist.position.y = 0.02; g.add(waist);
    const fb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.04), woodD); fb.position.set(0, 0.1, 0.12); g.add(fb);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.06), woodD); neck.position.set(0, 0.78, 0.06); g.add(neck);
    const scroll = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), woodD); scroll.position.set(0, 1.08, 0.06); g.add(scroll);
    for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.3, 0.012), M.ivory); s.position.set(-0.06 + i * 0.04, 0.15, 0.16); g.add(s); }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.03), M.ivory); bridge.position.set(0, -0.18, 0.16); g.add(bridge);
    g.scale.setScalar(scale);
    return { group: g, body };
  }
  function bow(scale) {
    scale = scale || 1;
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.5, 8), lam(0x3a2414));
    stick.rotation.z = Math.PI / 2; g.add(stick);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.012, 0.012), M.ivory); hair.position.y = -0.05; g.add(hair);
    const frog = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.06), M.black); frog.position.set(-0.7, 0, 0); g.add(frog);
    g.scale.setScalar(scale);
    return g;
  }

  // ---------------- hall ----------------
  function buildHall() {
    const hall = new THREE.Group();
    // floor
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48), M.wood);
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 6); hall.add(floor);
    // mandala rings
    for (const [ri, ro] of [[3, 3.3], [7, 7.25], [12, 12.2], [18, 18.15], [25, 25.1]]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(ri, ro, 64), new THREE.MeshBasicMaterial({ color: 0x7a5a2a, transparent: true, opacity: 0.5 }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.03, -4); hall.add(ring);
    }
    // stage
    const stage = new THREE.Mesh(new THREE.BoxGeometry(36, 1, 26), M.woodLite);
    stage.position.set(0, 0.5, C.STAGE_Z); hall.add(stage);
    const stageFront = new THREE.Mesh(new THREE.BoxGeometry(36, 1.0, 0.4), M.gold); stageFront.position.set(0, 0.5, C.STAGE_Z + 13); hall.add(stageFront);
    // back wall
    const back = new THREE.Mesh(new THREE.PlaneGeometry(120, 40), M.maroon); back.position.set(0, 18, -50); hall.add(back);
    // side walls
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(130, 40), M.red);
      w.rotation.y = -s * Math.PI / 2; w.position.set(s * 40, 18, 6); hall.add(w);
      // columns
      for (let i = 0; i < 7; i++) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 22, 10), M.gold);
        col.position.set(s * 30, 11, -30 + i * 12); hall.add(col);
      }
      // curtains
      for (let i = 0; i < 6; i++) {
        const cu = new THREE.Mesh(new THREE.BoxGeometry(0.6, 26, 4), M.redHi);
        cu.position.set(s * 33, 13, -34 + i * 13); hall.add(cu);
      }
    }
    // proscenium arch
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(38, 3, 2), M.gold); archTop.position.set(0, 20, -21); hall.add(archTop);
    for (const s of [-1, 1]) { const pil = new THREE.Mesh(new THREE.BoxGeometry(2.4, 22, 2), M.gold); pil.position.set(s * 18.5, 10, -21); hall.add(pil); }
    // chandeliers
    for (const [cx, cz] of [[-16, 8], [16, 8], [0, -6]]) {
      const ch = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10), M.glowGold); ch.add(core);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), M.glowGold); b.position.set(Math.cos(a) * 1.3, -0.4, Math.sin(a) * 1.3); ch.add(b); }
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8, 6), M.brass); rod.position.y = 4; ch.add(rod);
      ch.position.set(cx, 16, cz); hall.add(ch);
    }
    // balconies (2 tiers, curved via segments)
    for (let tier = 0; tier < 2; tier++) {
      const y = 9 + tier * 6, r = 30 + tier * 4;
      for (let i = 0; i < 11; i++) {
        const a = (-Math.PI / 2.4) + (i / 10) * (Math.PI / 1.2);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(7, 1.0, 4), M.woodDark);
        seg.position.set(Math.sin(a) * r, y, 6 + Math.cos(a) * r * 0.5);
        seg.rotation.y = a; hall.add(seg);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(7, 0.8, 0.3), M.gold);
        rail.position.set(Math.sin(a) * (r - 1.6), y + 0.9, 6 + Math.cos(a) * (r - 1.6) * 0.5);
        rail.rotation.y = a; hall.add(rail);
      }
    }
    // seated orchestra on stage (faces +z toward audience)
    const standGeo = new THREE.BoxGeometry(0.7, 0.5, 0.05);
    for (let r = 0; r < 3; r++) {
      const z = -28 - r * 4;
      for (let j = 0; j < 6; j++) {
        const x = (j - 2.5) * 2.6;
        const p = person({ suit: (r + j) % 2 ? M.suit : M.suit2 });
        p.scale.setScalar(0.92); p.position.set(x, C.STAGE_TOP - 0.18, z); hall.add(p);
        const st = new THREE.Mesh(standGeo, M.woodDark); st.position.set(x, C.STAGE_TOP + 0.7, z + 0.7); st.rotation.x = -0.3; hall.add(st);
      }
    }
    scene.add(hall);
    return hall;
  }

  // audience layout + instanced meshes (first floor, 317)
  function buildAudience(count) {
    count = count || 317;
    const list = [];
    let made = 0, row = 0;
    while (made < count) {
      const z = 8 + row * 3.4;
      const per = Math.min(26, 16 + row);
      const take = Math.min(per, count - made);
      for (let j = 0; j < take; j++) {
        const x = (j - (take - 1) / 2) * 1.35;
        list.push({ x, y: 0, z: z + Math.abs(x) * 0.10, ry: Math.PI });
        made++;
      }
      row++;
    }
    const torsoGeo = new THREE.BoxGeometry(0.5, 0.7, 0.3);
    const headGeo = new THREE.SphereGeometry(0.18, 8, 7);
    const seatGeo = new THREE.BoxGeometry(0.7, 0.9, 0.5);
    const torso = new THREE.InstancedMesh(torsoGeo, M.suit2, count);
    const head = new THREE.InstancedMesh(headGeo, M.skin, count);
    const seats = new THREE.InstancedMesh(seatGeo, M.seat, count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = list[i];
      e.set(0, a.ry, 0); q.setFromEuler(e);
      p.set(a.x, 0.75, a.z); m4.compose(p, q, s); torso.setMatrixAt(i, m4);
      p.set(a.x, 1.32, a.z); m4.compose(p, q, s); head.setMatrixAt(i, m4);
      p.set(a.x, 0.45, a.z + 0.1); m4.compose(p, q, s); seats.setMatrixAt(i, m4);
    }
    torso.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = seats.instanceMatrix.needsUpdate = true;
    scene.add(torso, head, seats);
    return { torso, head, seats, list, count, m4, q, e, s, p };
  }

  VG3.make = { cymbals, viola, bow, person, conductor, musician, organBoss };
  VG3.build = { hall: buildHall, audience: buildAudience };
})();
