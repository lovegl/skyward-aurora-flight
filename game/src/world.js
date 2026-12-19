// Skyward — world building: island terrain, sea, sky, runway, sky-rings.
// Everything is procedural (seeded value noise); no assets are loaded.
'use strict';
var World = (function () {

  // ---- deterministic value noise -------------------------------------------
  function hash2(x, y) {
    var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function noise2(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var a = hash2(xi, yi), b = hash2(xi + 1, yi);
    var c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    var u = smooth(xf), v = smooth(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct) {
    var s = 0, amp = 0.5, f = 1, norm = 0;
    for (var i = 0; i < oct; i++) {
      s += amp * noise2(x * f, y * f);
      norm += amp; amp *= 0.5; f *= 2.03;
    }
    return s / norm; // 0..1
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  // ---- island shape ---------------------------------------------------------
  // Runway runs along Z at x=0, z in [-460, 460], flattened to RUNWAY_Y.
  var RUNWAY_Y = 14, RUNWAY_HALF_LEN = 470, RUNWAY_HALF_WID = 34;
  function terrainHeight(x, z) {
    var d = Math.sqrt(x * x + z * z);
    // island falloff: land inside ~2600, sea beyond ~4200, with a ragged coast
    var coast = 3000 + (fbm(x * 0.00035 + 7.3, z * 0.00035 - 2.1, 3) - 0.5) * 1500;
    var land = smoothstep(coast, coast - 1700, d);
    var hills = Math.pow(fbm(x * 0.00055 + 1.7, z * 0.00055 + 8.4, 5), 1.6);
    var ridge = Math.pow(1 - Math.abs(2 * fbm(x * 0.00028 - 4.2, z * 0.00028 + 3.9, 4) - 1), 2.2);
    var h = -26 + land * (26 + hills * 330 + ridge * 300 * smoothstep(400, 2200, d));
    // a gentle valley so the airfield sits in believable lowland
    h = lerp(h, Math.min(h, 52), smoothstep(2150, 620, d) * 0.82);
    // flatten for the runway strip (rounded rectangle distance)
    var dx = Math.max(Math.abs(x) - RUNWAY_HALF_WID, 0);
    var dz = Math.max(Math.abs(z) - RUNWAY_HALF_LEN, 0);
    var rd = Math.sqrt(dx * dx + dz * dz);
    var flat = smoothstep(340, 60, rd);
    h = lerp(h, RUNWAY_Y, flat);
    return h;
  }

  var SUN_DIR = new THREE.Vector3(-0.62, 0.30, -0.72).normalize();

  function buildSky(scene) {
    var geo = new THREE.SphereGeometry(16000, 32, 18);
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: SUN_DIR } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position);' +
        ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec3 vDir; uniform vec3 sunDir;',
        'void main(){',
        ' float h = clamp(vDir.y, -0.12, 1.0);',
        ' vec3 zen = vec3(0.13,0.30,0.62);',
        ' vec3 mid = vec3(0.45,0.62,0.86);',
        ' vec3 hor = vec3(1.00,0.72,0.45);',
        ' vec3 col = mix(hor, mid, smoothstep(0.0,0.20,h));',
        ' col = mix(col, zen, smoothstep(0.16,0.75,h));',
        ' float s = max(dot(normalize(vDir), sunDir), 0.0);',
        ' col += vec3(1.0,0.55,0.22) * pow(s, 14.0) * 0.42;',   // warm glow
        ' col += vec3(1.0,0.75,0.42) * pow(s, 160.0) * 0.85;',   // inner halo
        ' col += vec3(1.0,0.92,0.78) * smoothstep(0.99955,0.99985,s) * 2.0;', // disc
        ' gl_FragColor = vec4(col, 1.0); }'
      ].join('\n')
    });
    var sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -10;
    scene.add(sky);
    return sky;
  }

  function canvasTexture(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }

  function buildTerrain(scene) {
    var SIZE = 15000, SEG = 205;
    var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cSand = new THREE.Color(0xe8cf9a), cGrass = new THREE.Color(0x478c3c),
        cForest = new THREE.Color(0x22602f), cRock = new THREE.Color(0x7d7468),
        cSnow = new THREE.Color(0xf4f7fb), cSea = new THREE.Color(0x9a8a68),
        tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = terrainHeight(x, z);
      pos.setY(i, h);
      var slope = Math.abs(terrainHeight(x + 26, z) - h) + Math.abs(terrainHeight(x, z + 26) - h);
      var n = fbm(x * 0.004 + 3.1, z * 0.004 - 6.7, 3);
      if (h < 2.5) tmp.copy(cSea).lerp(cSand, smoothstep(-8, 2.5, h));
      else if (h < 9) tmp.copy(cSand);
      else {
        tmp.copy(cGrass).lerp(cForest, smoothstep(0.35, 0.75, n));
        tmp.lerp(cRock, smoothstep(190, 330, h) * 0.7);
        tmp.lerp(cSnow, smoothstep(360, 470, h));
      }
      tmp.lerp(cRock, smoothstep(16, 34, slope) * 0.85);
      var v = 0.92 + n * 0.16;
      colors[i * 3] = tmp.r * v; colors[i * 3 + 1] = tmp.g * v; colors[i * 3 + 2] = tmp.b * v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  function buildWater(scene) {
    var geo = new THREE.PlaneGeometry(30000, 30000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    var mat = new THREE.MeshPhongMaterial({
      color: 0x12557f, specular: 0xffc98a, shininess: 180,
      transparent: true, opacity: 0.92
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0;
    scene.add(mesh);
    return mesh;
  }

  function buildRunway(scene) {
    var group = new THREE.Group();
    var tex = canvasTexture(256, 1024, function (g, w, h) {
      g.fillStyle = '#33383f'; g.fillRect(0, 0, w, h);
      // asphalt noise
      for (var i = 0; i < 2600; i++) {
        g.fillStyle = 'rgba(' + (40 + Math.random() * 50 | 0) + ',' + (45 + Math.random() * 50 | 0) + ',' + (52 + Math.random() * 50 | 0) + ',.5)';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      g.fillStyle = '#f5f7fa';
      g.fillRect(6, 0, 5, h); g.fillRect(w - 11, 0, 5, h);           // edge lines
      for (var y = 30; y < h - 30; y += 86) g.fillRect(w / 2 - 4, y, 8, 48); // centreline
      // threshold piano keys, both ends
      [18, h - 78].forEach(function (yy) {
        for (var k = 0; k < 6; k++) g.fillRect(22 + k * 37, yy, 20, 60);
      });
      g.font = '900 74px Arial'; g.textAlign = 'center';
      g.save(); g.translate(w / 2, 190); g.fillText('09', 0, 0); g.restore();
      g.save(); g.translate(w / 2, h - 150); g.rotate(Math.PI); g.fillText('27', 0, 0); g.restore();
    });
    var strip = new THREE.Mesh(
      new THREE.PlaneGeometry(RUNWAY_HALF_WID * 2, RUNWAY_HALF_LEN * 2),
      new THREE.MeshLambertMaterial({ map: tex }));
    strip.rotation.x = -Math.PI / 2;
    strip.position.y = RUNWAY_Y + 0.15;
    strip.receiveShadow = true;
    group.add(strip);
    // apron + taxiway
    var apron = new THREE.Mesh(new THREE.PlaneGeometry(190, 150),
      new THREE.MeshLambertMaterial({ color: 0x4a5058 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(150, RUNWAY_Y + 0.1, 300);
    apron.receiveShadow = true;
    group.add(apron);
    // edge lights
    var lightGeo = new THREE.SphereGeometry(1.1, 8, 6);
    var lightMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
    var count = 0, positions = [];
    for (var z = -RUNWAY_HALF_LEN; z <= RUNWAY_HALF_LEN; z += 62) {
      positions.push([-RUNWAY_HALF_WID - 4, z]); positions.push([RUNWAY_HALF_WID + 4, z]);
    }
    var lights = new THREE.InstancedMesh(lightGeo, lightMat, positions.length);
    var m = new THREE.Matrix4();
    positions.forEach(function (p, i) {
      m.makeTranslation(p[0], RUNWAY_Y + 1.2, p[1]);
      lights.setMatrixAt(i, m); count++;
    });
    group.add(lights);
    // PAPI-style approach lights at the 09 threshold (south end, z=+470)
    var papiMat = new THREE.MeshBasicMaterial({ color: 0xff5545 });
    for (var i = 0; i < 4; i++) {
      var papi = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 1.6), papiMat);
      papi.position.set(-RUNWAY_HALF_WID - 14 - i * 7, RUNWAY_Y + 1.4, RUNWAY_HALF_LEN - 60);
      group.add(papi);
    }
    scene.add(group);
    return group;
  }

  function buildBuildings(scene) {
    var group = new THREE.Group();
    var wall = new THREE.MeshLambertMaterial({ color: 0xe8e2d4 });
    var wall2 = new THREE.MeshLambertMaterial({ color: 0xc9d4de });
    var roof = new THREE.MeshLambertMaterial({ color: 0xb5502f });
    var roof2 = new THREE.MeshLambertMaterial({ color: 0x37506b });
    function house(x, z, w, d, h, wm, rm, ry) {
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm);
      body.position.y = h / 2; body.castShadow = true; g.add(body);
      var top = new THREE.Mesh(new THREE.ConeGeometry(Math.sqrt(w * w + d * d) / 2, h * 0.62, 4), rm);
      top.position.y = h + h * 0.31; top.rotation.y = Math.PI / 4;
      top.scale.set(w / Math.sqrt(w * w + d * d) * 1.42, 1, d / Math.sqrt(w * w + d * d) * 1.42);
      top.castShadow = true; g.add(top);
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = ry || 0;
      group.add(g);
    }
    // hangars by the apron
    [[150, 240], [150, 330]].forEach(function (p) {
      var hangar = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 64, 14, 1, false, 0, Math.PI),
        new THREE.MeshLambertMaterial({ color: 0x8fa3b5, side: THREE.DoubleSide }));
      hangar.rotation.z = Math.PI / 2; hangar.rotation.y = Math.PI / 2;
      hangar.position.set(p[0], RUNWAY_Y, p[1]);
      hangar.castShadow = true;
      group.add(hangar);
    });
    // control tower
    var tower = new THREE.Group();
    var shaft = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 46, 10), wall2);
    shaft.position.y = 23; shaft.castShadow = true; tower.add(shaft);
    var cab = new THREE.Mesh(new THREE.CylinderGeometry(9, 7.5, 8, 8),
      new THREE.MeshPhongMaterial({ color: 0x9fd4ff, shininess: 120, specular: 0xffffff }));
    cab.position.y = 50; tower.add(cab);
    var cap = new THREE.Mesh(new THREE.ConeGeometry(10.5, 5, 8), roof2);
    cap.position.y = 56.5; tower.add(cap);
    tower.position.set(105, RUNWAY_Y, 150);
    group.add(tower);
    // village on the east shore
    var seed = 11;
    for (var i = 0; i < 26; i++) {
      seed = (seed * 16807) % 2147483647;
      var a = (seed / 2147483647) * Math.PI * 2;
      seed = (seed * 16807) % 2147483647;
      var r = 60 + (seed / 2147483647) * 260;
      var x = 1750 + Math.cos(a) * r, z = 950 + Math.sin(a) * r * 0.8;
      var h = terrainHeight(x, z);
      if (h < 6 || h > 120) continue;
      house(x, z, 22 + (i % 3) * 7, 18 + (i % 4) * 5, 13 + (i % 3) * 4,
        i % 2 ? wall : wall2, i % 3 ? roof : roof2, a);
    }
    // lighthouse on the north-west point
    var lx = -1980, lz = -1650, ly = Math.max(terrainHeight(lx, lz), 4);
    var lh = new THREE.Group();
    for (var s = 0; s < 5; s++) {
      var seg = new THREE.Mesh(new THREE.CylinderGeometry(9 - s * 0.9, 10 - s * 0.9, 15, 12),
        new THREE.MeshLambertMaterial({ color: s % 2 ? 0xf2f2f2 : 0xd23b2e }));
      seg.position.y = 7.5 + s * 15; seg.castShadow = true; lh.add(seg);
    }
    var lamp = new THREE.Mesh(new THREE.SphereGeometry(4.6, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
    lamp.position.y = 80; lh.add(lamp);
    var lhCap = new THREE.Mesh(new THREE.ConeGeometry(7, 8, 12), roof2);
    lhCap.position.y = 88; lh.add(lhCap);
    lh.position.set(lx, ly, lz);
    group.add(lh);
    group.userData.lighthouseLamp = lamp;
    scene.add(group);
    return group;
  }

  function buildVegetation(scene) {
    var trunkGeo = new THREE.CylinderGeometry(0.7, 1.1, 7, 5);
    trunkGeo.translate(0, 3.5, 0);
    var crownGeo = new THREE.ConeGeometry(6.5, 22, 7);
    crownGeo.translate(0, 16, 0);
    var trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f });
    var crownMat = new THREE.MeshLambertMaterial({ color: 0x2e6b34 });
    var spots = [], seed = 1234567;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    var tries = 0;
    while (spots.length < 2400 && tries < 30000) {
      tries++;
      var a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 3300;
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      var h = terrainHeight(x, z);
      if (h < 10 || h > 250) continue;
      if (Math.abs(x) < 190 && Math.abs(z) < 640) continue;         // keep airfield clear
      if (fbm(x * 0.0016 - 2.2, z * 0.0016 + 5.5, 3) < 0.52) continue; // forest patches
      spots.push([x, h, z, 0.75 + rnd() * 0.9, rnd() * Math.PI * 2]);
    }
    var trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    var crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion(),
        e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    var col = new THREE.Color();
    spots.forEach(function (p, i) {
      e.set(0, p[4], 0); q.setFromEuler(e);
      v.set(p[0], p[1] - 0.5, p[2]); sc.set(p[3], p[3] * (0.9 + (i % 5) * 0.08), p[3]);
      m.compose(v, q, sc);
      trunks.setMatrixAt(i, m); crowns.setMatrixAt(i, m);
      col.setHSL(0.33 + (i % 7) * 0.008, 0.5, 0.24 + (i % 5) * 0.03);
      crowns.setColorAt(i, col);
    });
    crowns.castShadow = false;
    scene.add(trunks); scene.add(crowns);
    // rocks on the high ground and shore
    var rockGeo = new THREE.DodecahedronGeometry(6, 0);
    var rocks = new THREE.InstancedMesh(rockGeo,
      new THREE.MeshLambertMaterial({ color: 0x8a8178 }), 260);
    var placed = 0; tries = 0;
    while (placed < 260 && tries < 6000) {
      tries++;
      var a2 = rnd() * Math.PI * 2, r2 = Math.sqrt(rnd()) * 3600;
      var x2 = Math.cos(a2) * r2, z2 = Math.sin(a2) * r2;
      var h2 = terrainHeight(x2, z2);
      if (h2 < 3 || (Math.abs(x2) < 160 && Math.abs(z2) < 600)) continue;
      e.set(rnd() * 3, rnd() * 3, rnd() * 3); q.setFromEuler(e);
      var s2 = 0.5 + rnd() * 1.8;
      v.set(x2, h2 + 1, z2); sc.set(s2, s2 * 0.75, s2);
      m.compose(v, q, sc);
      rocks.setMatrixAt(placed++, m);
    }
    rocks.count = placed;
    rocks.castShadow = false;
    scene.add(rocks);
  }

  function buildClouds(scene) {
    var tex = canvasTexture(256, 256, function (g) {
      g.clearRect(0, 0, 256, 256);
      for (var i = 0; i < 26; i++) {
        var x = 50 + Math.random() * 156, y = 95 + Math.random() * 66, r = 26 + Math.random() * 44;
        var grad = g.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, 'rgba(255,246,235,0.55)');
        grad.addColorStop(0.6, 'rgba(255,226,200,0.28)');
        grad.addColorStop(1, 'rgba(255,220,195,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
    });
    var group = new THREE.Group();
    var seed = 987654;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 90; i++) {
      var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false,
        opacity: 0.34 + rnd() * 0.3 });
      var sp = new THREE.Sprite(mat);
      var a = rnd() * Math.PI * 2, r = 700 + rnd() * 6500;
      sp.position.set(Math.cos(a) * r, 780 + rnd() * 640, Math.sin(a) * r);
      var w = 560 + rnd() * 950;
      sp.scale.set(w, w * 0.34, 1);
      group.add(sp);
    }
    scene.add(group);
    return group;
  }

  // ---- sky-rings -------------------------------------------------------------
  // A hand-flown circuit: climb out north, sweep the west coast past the
  // lighthouse, over the ridge, down to the village, and back for landing.
  var RING_DEFS = [
    { p: [0, 210, -1150],    look: [0, 230, -2400] },
    { p: [-850, 300, -1950], look: [-1750, 330, -2300] },
    { p: [-1980, 380, -1650],look: [-2400, 360, -600] },   // lighthouse
    { p: [-2350, 330, -350], look: [-1900, 380, 800] },
    { p: [-1500, 470, 750],  look: [-500, 520, 1300] },
    { p: [-350, 560, 1400],  look: [800, 520, 1500] },     // over the ridge
    { p: [900, 480, 1450],   look: [1750, 360, 1050] },
    { p: [1780, 300, 950],   look: [2150, 250, 150] },     // village
    { p: [2250, 240, -250],  look: [1750, 300, -1150] },
    { p: [1500, 360, -1350], look: [650, 330, -1750] },
    { p: [450, 300, -1750],  look: [60, 230, -1200] },
    { p: [0, 200, -1050],    look: [0, 90, 0] }           // final approach gate
  ];
  var RING_RADIUS = 46;

  function buildRings(scene) {
    var rings = [];
    RING_DEFS.forEach(function (def, i) {
      var group = new THREE.Group();
      var pos = new THREE.Vector3(def.p[0], def.p[1], def.p[2]);
      var look = new THREE.Vector3(def.look[0], def.look[1], def.look[2]);
      var normal = look.clone().sub(pos).normalize();
      var torus = new THREE.Mesh(
        new THREE.TorusGeometry(RING_RADIUS, 2.6, 12, 48),
        new THREE.MeshBasicMaterial({ color: 0x3d7ea6 }));
      group.add(torus);
      var inner = new THREE.Mesh(
        new THREE.TorusGeometry(RING_RADIUS - 5, 0.9, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0x9fd8f2, transparent: true, opacity: 0.7 }));
      group.add(inner);
      // light pillar so the next ring reads from far away
      var pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(3.2, 3.2, 900, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffd23e, transparent: true, opacity: 0.16,
          side: THREE.DoubleSide, depthWrite: false }));
      pillar.position.y = -450;
      group.add(pillar);
      // chevrons pointing through the ring
      for (var k = 0; k < 4; k++) {
        var ang = k * Math.PI / 2 + Math.PI / 4;
        var dot = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xffffff }));
        dot.position.set(Math.cos(ang) * RING_RADIUS, Math.sin(ang) * RING_RADIUS, 0);
        group.add(dot);
      }
      group.position.copy(pos);
      group.lookAt(look);
      scene.add(group);
      rings.push({ group: group, torus: torus, inner: inner, pillar: pillar,
                   pos: pos, normal: normal, index: i, passed: false });
    });
    return rings;
  }

  function setRingState(ring, state, t) {
    // state: 'next' | 'todo' | 'done'
    if (state === 'next') {
      var pulse = 0.5 + 0.5 * Math.sin(t * 5);
      ring.torus.material.color.setRGB(1, 0.72 + pulse * 0.2, 0.12);
      ring.inner.material.color.setRGB(1, 0.95, 0.6);
      ring.inner.material.opacity = 0.95;
      ring.pillar.visible = true;
      ring.pillar.material.opacity = 0.07 + pulse * 0.06;
      var s = 1 + pulse * 0.035;
      ring.group.scale.set(s, s, s);
    } else if (state === 'done') {
      ring.torus.material.color.setHex(0x2ee6a8);
      ring.inner.material.color.setHex(0xb8ffe2);
      ring.inner.material.opacity = 0.35;
      ring.pillar.visible = false;
      ring.group.scale.set(1, 1, 1);
    } else {
      ring.torus.material.color.setHex(0x2f6f96);
      ring.inner.material.color.setHex(0x7fc4e8);
      ring.inner.material.opacity = 0.45;
      ring.pillar.visible = false;
      ring.group.scale.set(1, 1, 1);
    }
  }

  return {
    terrainHeight: terrainHeight,
    RUNWAY_Y: RUNWAY_Y, RUNWAY_HALF_LEN: RUNWAY_HALF_LEN, RUNWAY_HALF_WID: RUNWAY_HALF_WID,
    RING_RADIUS: RING_RADIUS, SUN_DIR: SUN_DIR,
    clamp: clamp, lerp: lerp, smoothstep: smoothstep,
    buildSky: buildSky, buildTerrain: buildTerrain, buildWater: buildWater,
    buildRunway: buildRunway, buildBuildings: buildBuildings,
    buildVegetation: buildVegetation, buildClouds: buildClouds,
    buildRings: buildRings, setRingState: setRingState
  };
})();
