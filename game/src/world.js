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

  function buildAuroraSky(scene) {
    var geo = new THREE.SphereGeometry(16000, 40, 24);
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: SUN_DIR }, uTime: { value: 0 }, uAurora: { value: 1.0 }, uNight: { value: 0 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position);' +
        ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec3 vDir; uniform vec3 sunDir; uniform float uTime; uniform float uAurora; uniform float uNight;',
        'float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }',
        'void main(){',
        ' vec3 d = normalize(vDir);',
        ' float h = clamp(d.y, -0.12, 1.0);',
        ' vec3 zen = mix(vec3(0.04,0.16,0.52), vec3(0.008,0.02,0.09), uNight);',
        ' vec3 mid = mix(vec3(0.10,0.42,0.92), vec3(0.02,0.07,0.22), uNight);',
        ' vec3 hor = mix(vec3(1.05,0.58,0.22), vec3(0.05,0.14,0.28), uNight);',
        ' vec3 col = mix(hor, mid, smoothstep(-0.02,0.11,h));',
        ' col = mix(col, zen, smoothstep(0.10,0.62,h));',
        ' float s = max(dot(d, sunDir), 0.0);',
        ' float dayF = 1.0 - uNight * 0.92;',
        ' col += vec3(1.0,0.48,0.18) * pow(s, 7.0) * 0.55 * dayF;',    // sunset wash
        ' col += vec3(1.0,0.62,0.26) * pow(s, 42.0) * 0.75 * dayF;',   // warm glow
        ' col += vec3(1.0,0.80,0.48) * pow(s, 240.0) * 1.15 * dayF;',  // inner halo
        ' col += vec3(1.0,0.94,0.82) * smoothstep(0.99945,0.99982,s) * 2.4 * dayF;', // disc
        // moon with a soft halo, rising over the south-east sea at night
        ' vec3 moonDir = normalize(vec3(0.52, 0.40, 0.50));',
        ' float md = max(dot(d, moonDir), 0.0);',
        ' col += vec3(0.75,0.85,1.0) * pow(md, 90.0) * 0.35 * uNight;',
        ' col += vec3(0.92,0.96,1.0) * smoothstep(0.99955,0.99985,md) * 1.9 * uNight;',
        // stars fading in overhead, away from the sunset
        ' vec3 cell = floor(d * 220.0);',
        ' float star = step(0.9975 - uNight * 0.004, hash(cell)) * smoothstep(0.10,0.55,h) * (1.0 - pow(s,3.0) * dayF);',
        ' col += vec3(0.85,0.92,1.0) * star * (0.55 + 0.45 * sin(uTime * 2.0 + hash(cell + 7.0) * 40.0)) * (0.7 + uNight * 0.9);',
        // aurora ribbons: two flowing curtains of green/teal/violet light
        ' float az = atan(d.x, d.z);',
        ' for (int i = 0; i < 2; i++) {',
        '   float fi = float(i);',
        '   float wave = sin(az * (2.0 + fi) + uTime * (0.10 + fi * 0.05) + fi * 2.4)',
        '              + 0.55 * sin(az * 5.0 - uTime * 0.07 + fi * 1.3);',
        '   float centre = 0.36 + fi * 0.15 - uNight * 0.02 + wave * 0.045;',
        '   float band = exp(-pow((h - centre) * (7.5 - fi * 1.6), 2.0));',
        '   float rays = 0.82 + 0.18 * sin(az * 46.0 + wave * 4.0 + uTime * 0.35);',
        '   vec3 acol = mix(vec3(0.10,0.95,0.55), vec3(0.15,0.55,1.0), clamp((h - centre) * 3.0 + 0.5, 0.0, 1.0));',
        '   acol = mix(acol, vec3(0.62,0.25,0.95), smoothstep(0.55,0.95,h) * 0.55);',
        '   col += acol * band * rays * (0.40 - fi * 0.11) * uAurora * (1.0 + uNight * 0.20) * smoothstep(0.05,0.20,h);',
        ' }',
        // a periodic meteor streaking the aurora night (menu shot)
        ' float mt = fract(uTime * 0.09 + 0.16);',
        ' vec3 mA = normalize(vec3(0.10, 0.78, -0.62));',
        ' vec3 mB = normalize(vec3(0.72, 0.42, -0.55));',
        ' vec3 mHead = normalize(mix(mA, mB, mt));',
        ' vec3 mN = normalize(cross(mA, mB));',
        ' float mDist = abs(dot(d, mN));',
        ' float mAlong = dot(d, normalize(mix(mA, mB, 0.5)));',
        ' float mTrail = exp(-mDist * mDist * 2600.0) * smoothstep(0.86, 0.985, mAlong)',
        '              * smoothstep(0.0, 0.12, mt) * smoothstep(1.0, 0.72, mt);',
        ' float mGlow = pow(max(dot(d, mHead), 0.0), 900.0);',
        ' col += (vec3(0.75,0.90,1.0) * mTrail * 0.8 + vec3(1.0) * mGlow * 1.6) * uNight;',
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
    var SIZE = 15000, SEG = 250;
    var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cSand = new THREE.Color(0xf6dc9e), cGrass = new THREE.Color(0x1e7a2e),
        cForest = new THREE.Color(0x0a4a24), cRock = new THREE.Color(0x7a6a58),
        cSnow = new THREE.Color(0xffffff), cSea = new THREE.Color(0x9a8a5e),
        cFieldGold = new THREE.Color(0xd9940d), cFieldGreen = new THREE.Color(0x4da324),
        cFieldPlough = new THREE.Color(0x8a4a24), cFieldPale = new THREE.Color(0x9cc53a),
        cMeadow = new THREE.Color(0x2f9e44), cHedge = new THREE.Color(0x14532a),
        cFoam = new THREE.Color(0xffffff), cDry = new THREE.Color(0xb08a2a),
        tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = terrainHeight(x, z);
      pos.setY(i, h);
      var slope = Math.abs(terrainHeight(x + 26, z) - h) + Math.abs(terrainHeight(x, z + 26) - h);
      var n = fbm(x * 0.004 + 3.1, z * 0.004 - 6.7, 3);
      if (h < 2.5) tmp.copy(cSea).lerp(cSand, smoothstep(-8, 2.5, h));
      else if (h < 5.5) tmp.copy(cSand).lerp(cFoam, smoothstep(4.6, 2.8, h) * 0.75); // surf line
      else if (h < 10) tmp.copy(cSand);
      else {
        tmp.copy(cGrass).lerp(cForest, smoothstep(0.30, 0.78, n));
        tmp.lerp(cMeadow, smoothstep(0.58, 0.9, fbm(x * 0.0011 - 8.0, z * 0.0011 + 4.0, 3)) * 0.65);
        tmp.lerp(cDry, smoothstep(0.66, 0.92, fbm(x * 0.0008 + 5.0, z * 0.0008 - 3.0, 3)) * 0.5);
        // patchwork farm fields with dark hedgerow borders on the lowland
        var field = fbm(x * 0.00042 + 12.0, z * 0.00042 - 9.0, 2);
        var lowland = smoothstep(160, 55, h) * smoothstep(0.42, 0.58, field);
        if (lowland > 0.02) {
          var px = Math.floor(x / 240), pz = Math.floor(z / 240);
          var plot = hash2(px, pz);
          var plotCol = plot > 0.72 ? cFieldGold : plot > 0.48 ? cFieldGreen
            : plot > 0.26 ? cFieldPale : cFieldPlough;
          tmp.lerp(plotCol, lowland * 0.88);
          var ex = Math.abs(((x / 240) % 1 + 1) % 1 - 0.5), ez = Math.abs(((z / 240) % 1 + 1) % 1 - 0.5);
          tmp.lerp(cHedge, lowland * smoothstep(0.40, 0.5, Math.max(ex, ez)) * 0.9);
        }
        // banded rock strata on the high ground, snow lower down the peaks
        tmp.lerp(cRock, smoothstep(140, 280, h) * 0.8);
        var strata = 0.5 + 0.5 * Math.sin(h * 0.11 + n * 3.0);
        tmp.multiplyScalar(1 - smoothstep(150, 300, h) * strata * 0.16);
        tmp.lerp(cSnow, smoothstep(265, 400, h));
      }
      tmp.lerp(cRock, smoothstep(11, 26, slope) * 0.9);
      var v = 0.88 + n * 0.26;
      colors[i * 3] = tmp.r * v; colors[i * 3 + 1] = tmp.g * v; colors[i * 3 + 2] = tmp.b * v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // at night the land keeps a faint self-lit outline of its own colours,
    // so fields and coast still read under the aurora instead of going black
    var nightGlow = { value: 0 };
    mat.userData.nightGlow = nightGlow;
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uNightGlow = nightGlow;
      shader.fragmentShader = 'uniform float uNightGlow;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor * uNightGlow;');
    };
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  function buildSunGlitterWater(scene) {
    var geo = new THREE.PlaneGeometry(30000, 30000, 96, 96);
    geo.rotateX(-Math.PI / 2);
    var mat = new THREE.ShaderMaterial({
      transparent: true, fog: false,
      uniforms: { uTime: { value: 0 }, sunDir: { value: SUN_DIR }, uNight: { value: 0 } },
      vertexShader: [
        'varying vec3 vWorld; uniform float uTime;',
        'void main(){ vec4 wp = modelMatrix * vec4(position, 1.0);',
        ' wp.y += sin(wp.x * 0.012 + uTime * 0.9) * cos(wp.z * 0.010 - uTime * 0.7) * 1.1;',
        ' vWorld = wp.xyz;',
        ' gl_Position = projectionMatrix * viewMatrix * wp; }'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vWorld; uniform float uTime; uniform vec3 sunDir; uniform float uNight;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
        'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        ' return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),',
        '            mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }',
        'void main(){',
        ' vec2 p = vWorld.xz;',
        ' float n1 = noise(p * 0.020 + vec2(uTime * 0.55, uTime * 0.32));',
        ' float n2 = noise(p * 0.055 - vec2(uTime * 0.38, -uTime * 0.61));',
        ' float n3 = noise(p * 0.16 + vec2(-uTime * 0.9, uTime * 0.7));',
        ' vec3 deep = mix(vec3(0.03,0.22,0.42), vec3(0.004,0.03,0.09), uNight);',
        ' vec3 shallow = mix(vec3(0.05,0.42,0.58), vec3(0.01,0.09,0.18), uNight);',
        ' vec3 col = mix(deep, shallow, n1 * 0.65 + n2 * 0.35);',
        ' float coastD = length(p);',
        ' col = mix(vec3(0.05,0.55,0.62) * (1.0 - uNight * 0.82), col, smoothstep(2950.0, 4300.0, coastD));', // turquoise lagoon
        ' col += vec3(0.9,0.98,1.0) * smoothstep(0.62,0.92,n3) * smoothstep(3600.0,2950.0,coastD) * smoothstep(2300.0,2900.0,coastD) * 0.35 * (1.0-uNight*0.6);', // surf foam
        ' vec3 viewDir = normalize(cameraPosition - vWorld);',
        ' float fres = pow(1.0 - max(viewDir.y, 0.0), 2.2);',
        ' col = mix(col, mix(vec3(0.98,0.55,0.28), vec3(0.05,0.22,0.30), uNight), fres * 0.42);',   // sky reflection
        ' vec3 nrm = normalize(vec3((n2 - 0.5) * 0.55 + (n3 - 0.5) * 0.3, 1.0,',
        '                           (n1 - 0.5) * 0.55 + (n3 - 0.5) * 0.3));',
        ' vec3 hv = normalize(viewDir + sunDir);',
        ' float spec = pow(max(dot(nrm, hv), 0.0), 260.0);',
        ' col += vec3(1.0,0.66,0.30) * spec * 3.4 * (1.0 - uNight * 0.9);',  // sun glitter path
        // moon glitter + aurora shimmer on the night sea
        ' vec3 moonDir = normalize(vec3(0.52, 0.40, 0.50));',
        ' vec3 mhv = normalize(viewDir + moonDir);',
        ' col += vec3(0.80,0.88,1.0) * pow(max(dot(nrm, mhv), 0.0), 220.0) * 3.0 * uNight;',
        ' col += vec3(0.10,0.85,0.50) * smoothstep(0.72,0.97,n2) * fres * 0.35 * uNight;',
        ' col += vec3(0.20,0.45,1.0) * smoothstep(0.78,0.98,n1) * fres * 0.22 * uNight;',
        ' col += vec3(0.75,0.95,0.85) * smoothstep(0.86,0.98,n3) * 0.10;', // foam flecks
        ' float dist = length(cameraPosition - vWorld);',
        ' col = mix(col, mix(vec3(0.93,0.62,0.40), vec3(0.03,0.09,0.17), uNight), smoothstep(4200.0, 16500.0, dist) * 0.75);',
        ' gl_FragColor = vec4(col, 0.96); }'
      ].join('\n')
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
      new THREE.MeshLambertMaterial({ map: tex, emissive: 0x1c1206 }));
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
    var wall = new THREE.MeshLambertMaterial({ color: 0xf6ead2 });
    var wall2 = new THREE.MeshLambertMaterial({ color: 0xcfe0ee });
    var wall3 = new THREE.MeshLambertMaterial({ color: 0xf3c6a5 });
    var wall4 = new THREE.MeshLambertMaterial({ color: 0xd8ecc8 });
    var roof = new THREE.MeshLambertMaterial({ color: 0xc0392b });
    var roof2 = new THREE.MeshLambertMaterial({ color: 0x2e4a6b });
    var roof3 = new THREE.MeshLambertMaterial({ color: 0xe67e22 });
    // warm lit windows: quiet at dawn, glowing village lights at night
    var windowMat = new THREE.MeshBasicMaterial({ color: 0x8a6a3a });
    function house(x, z, w, d, h, wm, rm, ry) {
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm);
      body.position.y = h / 2; body.castShadow = true; g.add(body);
      var top = new THREE.Mesh(new THREE.ConeGeometry(Math.sqrt(w * w + d * d) / 2, h * 0.62, 4), rm);
      top.position.y = h + h * 0.31; top.rotation.y = Math.PI / 4;
      top.scale.set(w / Math.sqrt(w * w + d * d) * 1.42, 1, d / Math.sqrt(w * w + d * d) * 1.42);
      top.castShadow = true; g.add(top);
      for (var wi = 0; wi < 4; wi++) {
        var win = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.4, 0.4), windowMat);
        win.position.set(-w / 4 + (wi % 2) * w / 2, h * (0.38 + Math.floor(wi / 2) * 0.34), d / 2 + 0.25);
        g.add(win);
      }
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
    for (var i = 0; i < 84; i++) {
      seed = (seed * 16807) % 2147483647;
      var a = (seed / 2147483647) * Math.PI * 2;
      seed = (seed * 16807) % 2147483647;
      var r = 50 + (seed / 2147483647) * 330;
      var x = 1750 + Math.cos(a) * r, z = 950 + Math.sin(a) * r * 0.8;
      var h = terrainHeight(x, z);
      if (h < 6 || h > 120) continue;
      house(x, z, 30 + (i % 3) * 9, 24 + (i % 4) * 6, 17 + (i % 3) * 5,
        [wall, wall2, wall3, wall4][i % 4], [roof, roof2, roof3][i % 3], a);
    }
    // village church with a tall spire, the landmark over the east shore
    var church = new THREE.Group();
    var nave = new THREE.Mesh(new THREE.BoxGeometry(30, 22, 52), wall);
    nave.position.y = 11; nave.castShadow = true; church.add(nave);
    var naveRoof = new THREE.Mesh(new THREE.ConeGeometry(30, 16, 4), roof2);
    naveRoof.position.y = 30; naveRoof.rotation.y = Math.PI / 4;
    naveRoof.scale.set(0.72, 1, 1.28); naveRoof.castShadow = true; church.add(naveRoof);
    var steeple = new THREE.Mesh(new THREE.BoxGeometry(13, 44, 13), wall);
    steeple.position.set(0, 22, -30); steeple.castShadow = true; church.add(steeple);
    var spire = new THREE.Mesh(new THREE.ConeGeometry(10, 30, 4),
      new THREE.MeshLambertMaterial({ color: 0x1f6f5b }));
    spire.position.set(0, 59, -30); spire.rotation.y = Math.PI / 4;
    spire.castShadow = true; church.add(spire);
    var churchClock = new THREE.Mesh(new THREE.CircleGeometry(4.2, 20),
      new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
    churchClock.position.set(0, 38, -36.8); churchClock.rotation.y = Math.PI;
    church.add(churchClock);
    church.scale.set(1.35, 1.35, 1.35);
    church.position.set(1760, terrainHeight(1760, 900), 900);
    church.rotation.y = 0.5;
    group.add(church);
    var lampGeo = new THREE.SphereGeometry(2.0, 8, 6);
    for (var vl = 0; vl < 26; vl++) {
      var va = vl * 2.399, vr = 40 + (vl % 7) * 46;
      var vx = 1750 + Math.cos(va) * vr, vz = 950 + Math.sin(va) * vr * 0.8;
      var vh = terrainHeight(vx, vz);
      if (vh < 6) continue;
      var vlamp = new THREE.Mesh(lampGeo, windowMat);
      vlamp.position.set(vx, vh + 13, vz);
      group.add(vlamp);
    }
    // harbour pier reaching into the bay below the village
    var pier = new THREE.Mesh(new THREE.BoxGeometry(16, 4, 320),
      new THREE.MeshLambertMaterial({ color: 0x7a5c3e }));
    pier.position.set(2260, 3, 980); pier.rotation.y = 0.35;
    group.add(pier);
    for (var pl = 0; pl < 6; pl++) {
      var pierLamp = new THREE.Mesh(new THREE.SphereGeometry(1.7, 8, 6), windowMat);
      var pt = -140 + pl * 56;
      pierLamp.position.set(2260 + Math.sin(0.35) * pt, 11, 980 + Math.cos(0.35) * pt);
      group.add(pierLamp);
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
    lh.scale.set(1.35, 1.35, 1.35);
    lh.position.set(lx, ly, lz);
    group.add(lh);
    group.userData.lighthouseLamp = lamp;
    group.userData.windowMat = windowMat;
    // rotating lighthouse beam, a translucent cone sweeping the bay
    var beam = new THREE.Mesh(new THREE.ConeGeometry(46, 950, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.10,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.geometry.translate(0, -475, 0);
    beam.position.set(lx, ly + 80, lz);
    beam.rotation.z = Math.PI / 2 - 0.06;
    var beamPivot = new THREE.Group();
    beamPivot.position.set(lx, ly + 80, lz);
    beam.position.set(0, 0, 0);
    beamPivot.add(beam);
    group.add(beamPivot);
    group.userData.beamPivot = beamPivot;
    group.userData.beamMat = beam.material;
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
    while (spots.length < 5400 && tries < 80000) {
      tries++;
      var a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 3300;
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      var h = terrainHeight(x, z);
      if (h < 10 || h > 250) continue;
      if (Math.abs(x) < 190 && Math.abs(z) < 640) continue;         // keep airfield clear
      if (fbm(x * 0.0016 - 2.2, z * 0.0016 + 5.5, 3) < 0.46) continue; // forest patches
      spots.push([x, h, z, 0.9 + rnd() * 1.15, rnd() * Math.PI * 2]);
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
      if (i % 7 === 0) col.setHSL(0.06 + (i % 3) * 0.018, 0.85, 0.42);        // autumn gold/red
      else if (i % 13 === 0) col.setHSL(0.97, 0.65, 0.52);                    // blossom pink
      else col.setHSL(0.30 + (i % 7) * 0.011, 0.68, 0.17 + (i % 5) * 0.032);
      crowns.setColorAt(i, col);
    });
    crowns.castShadow = false;
    scene.add(trunks); scene.add(crowns);
    // broadleaf round-canopy trees clustered on the lowland and round the village
    var blobGeo = new THREE.IcosahedronGeometry(9, 1);
    blobGeo.translate(0, 13, 0);
    var blobs = new THREE.InstancedMesh(blobGeo,
      new THREE.MeshLambertMaterial({ color: 0xffffff }), 1100);
    var bPlaced = 0; tries = 0;
    while (bPlaced < 1100 && tries < 30000) {
      tries++;
      var ba = rnd() * Math.PI * 2, br = Math.sqrt(rnd()) * 3200;
      var bx = Math.cos(ba) * br, bz = Math.sin(ba) * br;
      var bh = terrainHeight(bx, bz);
      if (bh < 9 || bh > 150) continue;
      if (Math.abs(bx) < 200 && Math.abs(bz) < 660) continue;
      if (fbm(bx * 0.0013 + 4.4, bz * 0.0013 - 1.2, 3) < 0.5) continue;
      e.set(0, rnd() * Math.PI * 2, 0); q.setFromEuler(e);
      var bs = 0.5 + rnd() * 0.72;
      v.set(bx, bh - 0.5, bz); sc.set(bs, bs * 0.85, bs);
      m.compose(v, q, sc);
      blobs.setMatrixAt(bPlaced, m);
      if (bPlaced % 6 === 0) col.setHSL(0.08, 0.85, 0.27);
      else if (bPlaced % 11 === 0) col.setHSL(0.95, 0.6, 0.42);
      else col.setHSL(0.29 + (bPlaced % 6) * 0.012, 0.68, 0.145 + (bPlaced % 4) * 0.028);
      blobs.setColorAt(bPlaced, col);
      bPlaced++;
    }
    blobs.count = bPlaced;
    scene.add(blobs);
    // rocks on the high ground and shore
    var rockGeo = new THREE.DodecahedronGeometry(6, 0);
    var rocks = new THREE.InstancedMesh(rockGeo,
      new THREE.MeshLambertMaterial({ color: 0x9a8a76 }), 220);
    var placed = 0; tries = 0;
    while (placed < 220 && tries < 6000) {
      tries++;
      var a2 = rnd() * Math.PI * 2, r2 = Math.sqrt(rnd()) * 3600;
      var x2 = Math.cos(a2) * r2, z2 = Math.sin(a2) * r2;
      var h2 = terrainHeight(x2, z2);
      if (h2 < 3 || (Math.abs(x2) < 310 && Math.abs(z2) < 780)) continue;
      e.set(rnd() * 3, rnd() * 3, rnd() * 3); q.setFromEuler(e);
      var s2 = 0.4 + rnd() * 1.2;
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
        grad.addColorStop(0, 'rgba(255,250,240,0.72)');
        grad.addColorStop(0.6, 'rgba(255,214,178,0.36)');
        grad.addColorStop(1, 'rgba(255,220,195,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
    });
    var group = new THREE.Group();
    var seed = 987654;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 135; i++) {
      var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false,
        opacity: 0.22 + rnd() * 0.26, color: 0xfff0dd });
      var sp = new THREE.Sprite(mat);
      var a = rnd() * Math.PI * 2, r = 700 + rnd() * 6500;
      sp.position.set(Math.cos(a) * r, 780 + rnd() * 640, Math.sin(a) * r);
      var w = 560 + rnd() * 950;
      sp.scale.set(w, w * 0.34, 1);
      sp.userData.baseOpacity = mat.opacity;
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
        new THREE.TorusGeometry(RING_RADIUS, 4.6, 14, 56),
        new THREE.MeshBasicMaterial({ color: 0x3d7ea6 }));
      group.add(torus);
      var halo = new THREE.Mesh(
        new THREE.TorusGeometry(RING_RADIUS, 10.5, 12, 56),
        new THREE.MeshBasicMaterial({ color: 0xffc93e, transparent: true, opacity: 0.0,
          depthWrite: false }));
      group.add(halo);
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
        var dot = new THREE.Mesh(new THREE.SphereGeometry(4.4, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xffffff }));
        dot.position.set(Math.cos(ang) * RING_RADIUS, Math.sin(ang) * RING_RADIUS, 0);
        group.add(dot);
      }
      // soft radial glow so the golden ring blooms against sky and sea
      var glowTex = canvasTexture(128, 128, function (g) {
        var grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
        grad.addColorStop(0, 'rgba(255,220,130,0.85)');
        grad.addColorStop(0.45, 'rgba(255,190,70,0.32)');
        grad.addColorStop(1, 'rgba(255,180,60,0)');
        g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
      });
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true,
        opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.scale.set(185, 185, 1);
      group.add(glow);
      group.position.copy(pos);
      group.lookAt(look);
      scene.add(group);
      rings.push({ group: group, torus: torus, inner: inner, pillar: pillar, halo: halo, glow: glow,
                   pos: pos, normal: normal, index: i, passed: false });
    });
    return rings;
  }

  function setRingState(ring, state, t) {
    // state: 'next' | 'todo' | 'done'
    if (state === 'next') {
      var pulse = 0.5 + 0.5 * Math.sin(t * 5);
      ring.torus.material.color.setRGB(1, 0.52 + pulse * 0.18, 0.04);
      ring.inner.material.color.setRGB(1, 0.95, 0.6);
      ring.inner.material.opacity = 0.95;
      ring.halo.material.opacity = 0.22 + pulse * 0.18;
      if (ring.glow) { ring.glow.material.opacity = 0.34 + pulse * 0.20; ring.glow.material.color.setHex(0xffd98a); }
      ring.pillar.visible = true;
      ring.pillar.material.opacity = 0.11 + pulse * 0.09;
      var s = 1 + pulse * 0.035;
      ring.group.scale.set(s, s, s);
    } else if (state === 'done') {
      ring.torus.material.color.setHex(0x2ee6a8);
      ring.inner.material.color.setHex(0xb8ffe2);
      ring.inner.material.opacity = 0.35;
      ring.halo.material.opacity = 0.05;
      ring.halo.material.color.setHex(0x2ee6a8);
      if (ring.glow) { ring.glow.material.opacity = 0.08; ring.glow.material.color.setHex(0x2ee6a8); }
      ring.pillar.visible = false;
      ring.group.scale.set(1, 1, 1);
    } else {
      ring.torus.material.color.setHex(0x1e9fd8);
      ring.inner.material.color.setHex(0xbdeaff);
      ring.inner.material.opacity = 0.65;
      ring.halo.material.opacity = 0.0;
      ring.halo.material.color.setHex(0xffc93e);
      if (ring.glow) { ring.glow.material.opacity = 0.06; ring.glow.material.color.setHex(0x7fd4ff); }
      ring.pillar.visible = false;
      ring.group.scale.set(1, 1, 1);
    }
  }

  // ---- golden star pickups strung between the rings -------------------------
  // Optional detours off the racing line: fly through one for bonus points.
  function buildStarPickups(scene) {
    var glowTex = canvasTexture(128, 128, function (g) {
      var grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,235,160,0.95)');
      grad.addColorStop(0.4, 'rgba(255,205,80,0.38)');
      grad.addColorStop(1, 'rgba(255,190,60,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    });
    var stars = [];
    for (var i = 0; i < RING_DEFS.length; i++) {
      var a = RING_DEFS[i].p, b = RING_DEFS[(i + 1) % RING_DEFS.length].p;
      [0.38, 0.72].forEach(function (f, k) {
        if (i === RING_DEFS.length - 1 && k === 1) return; // keep final approach clean
        var side = (i + k) % 2 ? 1 : -1;
        var pos = new THREE.Vector3(
          a[0] + (b[0] - a[0]) * f + side * 95,
          a[1] + (b[1] - a[1]) * f + 42 + k * 26,
          a[2] + (b[2] - a[2]) * f + side * 60);
        var mesh = new THREE.Mesh(new THREE.OctahedronGeometry(11.5, 0),
          new THREE.MeshBasicMaterial({ color: 0xffae00 }));
        mesh.position.copy(pos);
        mesh.scale.y = 1.7;
        scene.add(mesh);
        var halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true,
          opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
        halo.scale.set(64, 64, 1);
        halo.position.copy(pos);
        scene.add(halo);
        stars.push({ mesh: mesh, halo: halo, pos: pos, baseY: pos.y,
                     phase: stars.length * 0.9, taken: false });
      });
    }
    return stars;
  }

  // ---- ambient life: balloons, sailboats, wind turbines, bird flocks -------
  function buildHotAirBalloons(scene) {
    var group = new THREE.Group();
    var palettes = [[0xe8432f, 0xffd23e], [0x2e7fd9, 0xffffff], [0x8e44ad, 0xff9fd0],
                    [0x16a085, 0xf6e58d], [0xe67e22, 0x2e4a6b]];
    var spots = [[1280, 650, 1180], [180, 730, 1950], [-1620, 610, -1180],
                 [2150, 580, -650], [-60, 760, -2150]];
    spots.forEach(function (p, i) {
      var balloon = new THREE.Group();
      var tex = canvasTexture(256, 128, function (g, w, h) {
        for (var k = 0; k < 12; k++) {
          g.fillStyle = '#' + new THREE.Color(palettes[i][k % 2]).getHexString();
          g.fillRect(k * w / 12, 0, w / 12 + 1, h);
        }
        g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, h * 0.44, w, h * 0.12);
      });
      var envelope = new THREE.Mesh(new THREE.SphereGeometry(54, 24, 18),
        new THREE.MeshLambertMaterial({ map: tex }));
      envelope.scale.y = 1.18; envelope.castShadow = true;
      balloon.add(envelope);
      var basket = new THREE.Mesh(new THREE.BoxGeometry(18, 15, 18),
        new THREE.MeshLambertMaterial({ color: 0x8a5a33 }));
      basket.position.y = -78; balloon.add(basket);
      [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sz) {
          var rope = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 30, 4),
            new THREE.MeshBasicMaterial({ color: 0x333333 }));
          rope.position.set(sx * 8, -44, sz * 8);
          rope.rotation.z = sx * 0.32; rope.rotation.x = -sz * 0.32;
          balloon.add(rope);
        });
      });
      balloon.position.set(p[0], p[1], p[2]);
      balloon.userData = { baseY: p[1], phase: i * 1.7, drift: 3 + i };
      group.add(balloon);
    });
    scene.add(group);
    return group;
  }

  function buildSailboatsAndHarbor(scene) {
    var group = new THREE.Group();
    var hullCols = [0xf4f6f8, 0xe8432f, 0x2e7fd9, 0xffd23e, 0x16a085, 0xf4f6f8, 0x8e44ad, 0xe67e22];
    for (var i = 0; i < 9; i++) {
      var boat = new THREE.Group();
      var hull = new THREE.Mesh(new THREE.CylinderGeometry(4, 1.6, 26, 8),
        new THREE.MeshLambertMaterial({ color: hullCols[i % hullCols.length] }));
      hull.rotation.x = Math.PI / 2; hull.scale.x = 0.62; hull.position.y = 2;
      boat.add(hull);
      var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 34, 6),
        new THREE.MeshLambertMaterial({ color: 0x6b4a2f }));
      mast.position.y = 19; boat.add(mast);
      var sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0); sailShape.lineTo(0, 30); sailShape.lineTo(15, 1); sailShape.closePath();
      var sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape),
        new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
      sail.position.set(0.4, 5, 0); sail.rotation.y = Math.PI / 2;
      boat.add(sail);
      var jibShape = new THREE.Shape();
      jibShape.moveTo(0, 0); jibShape.lineTo(0, 24); jibShape.lineTo(-10, 1); jibShape.closePath();
      var jib = new THREE.Mesh(new THREE.ShapeGeometry(jibShape),
        new THREE.MeshLambertMaterial({ color: 0xffe9a8, side: THREE.DoubleSide }));
      jib.position.set(-0.4, 5, 0); jib.rotation.y = Math.PI / 2;
      boat.add(jib);
      var a = i * 2.4 + 0.6, r = 3350 + (i % 3) * 480;
      boat.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      boat.rotation.y = a + 1.2;
      boat.userData = { phase: i * 1.3, heading: a + 1.2 };
      group.add(boat);
    }
    scene.add(group);
    return group;
  }

  function buildWindTurbines(scene) {
    var group = new THREE.Group();
    var white = new THREE.MeshLambertMaterial({ color: 0xf2f5f8 });
    [[-1450, 1050], [-1150, 1350], [-820, 1600], [1250, 1750], [1580, 1500], [-1850, 420]]
      .forEach(function (p, i) {
        var turbine = new THREE.Group();
        var towerH = 95;
        var tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 4.2, towerH, 10), white);
        tower.position.y = towerH / 2; tower.castShadow = true;
        turbine.add(tower);
        var rotor = new THREE.Group();
        rotor.position.set(0, towerH, 5);
        for (var b = 0; b < 3; b++) {
          var blade = new THREE.Mesh(new THREE.BoxGeometry(2.4, 42, 0.7), white);
          blade.position.y = 21;
          var holder = new THREE.Group();
          holder.add(blade); holder.rotation.z = b * Math.PI * 2 / 3;
          rotor.add(holder);
        }
        var hub = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), white);
        rotor.add(hub);
        turbine.add(rotor);
        turbine.position.set(p[0], terrainHeight(p[0], p[1]) - 2, p[1]);
        turbine.rotation.y = 0.7 + i * 0.22;
        turbine.userData = { rotor: rotor, speed: 0.55 + (i % 3) * 0.14 };
        group.add(turbine);
      });
    scene.add(group);
    return group;
  }

  function buildBirdFlocks(scene) {
    var group = new THREE.Group();
    var mat = new THREE.MeshBasicMaterial({ color: 0x22304a, side: THREE.DoubleSide });
    for (var f = 0; f < 3; f++) {
      var flock = new THREE.Group();
      for (var i = 0; i < 9; i++) {
        var bird = new THREE.Group();
        [-1, 1].forEach(function (side) {
          var wing = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.8), mat);
          wing.position.x = side * 3.4;
          wing.rotation.z = side * 0.42;
          bird.add(wing);
        });
        var row = Math.ceil(i / 2), side2 = i === 0 ? 0 : (i % 2 ? 1 : -1);
        bird.position.set(side2 * row * 15, -row * 1.6, row * 17);
        flock.add(bird);
      }
      flock.userData = { radius: 1500 + f * 650, height: 520 + f * 130,
                         speed: 0.016 + f * 0.004, phase: f * 2.2 };
      group.add(flock);
    }
    scene.add(group);
    return group;
  }

  function animateAmbientLife(life, t, dt) {
    life.balloons.children.forEach(function (b) {
      b.position.y = b.userData.baseY + Math.sin(t * 0.24 + b.userData.phase) * 22;
      b.position.x += Math.sin(t * 0.05 + b.userData.phase) * dt * b.userData.drift;
      b.rotation.y += dt * 0.03;
    });
    life.boats.children.forEach(function (boat) {
      boat.position.y = Math.sin(t * 0.8 + boat.userData.phase) * 1.1;
      boat.rotation.z = Math.sin(t * 0.62 + boat.userData.phase) * 0.045;
      boat.position.x += Math.sin(boat.userData.heading) * dt * 3.2;
      boat.position.z += Math.cos(boat.userData.heading) * dt * 3.2;
    });
    life.turbines.children.forEach(function (turbine) {
      turbine.userData.rotor.rotation.z += dt * turbine.userData.speed * 2.4;
    });
    life.flocks.children.forEach(function (flock) {
      var u = flock.userData, a = t * u.speed + u.phase;
      flock.position.set(Math.cos(a) * u.radius, u.height + Math.sin(t * 0.4 + u.phase) * 26,
                         Math.sin(a) * u.radius);
      flock.rotation.y = -a;
      flock.children.forEach(function (bird, i) {
        bird.children.forEach(function (wing, w) {
          wing.rotation.z = (w === 0 ? -1 : 1) * (0.42 + Math.sin(t * 7 + i) * 0.38);
        });
      });
    });
  }

  // ---- roads, rivers, streetlights: ribbons draped over the terrain ------
  function ribbon(points, width, mat, yOff, uvScale) {
    var curve = new THREE.CatmullRomCurve3(points.map(function (p) {
      return new THREE.Vector3(p[0], 0, p[1]);
    }));
    var N = 140, verts = [], uvs = [], idx = [];
    for (var i = 0; i <= N; i++) {
      var t = i / N, pt = curve.getPoint(t), tan = curve.getTangent(t);
      var nx = -tan.z, nz = tan.x, nl = Math.sqrt(nx * nx + nz * nz) || 1;
      nx /= nl; nz /= nl;
      [-1, 1].forEach(function (side, k) {
        var x = pt.x + nx * side * width / 2, z = pt.z + nz * side * width / 2;
        verts.push(x, Math.max(terrainHeight(x, z), -2) + yOff, z);
        uvs.push(k, t * (uvScale || 60));
      });
      if (i < N) { var a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return { mesh: mesh, curve: curve };
  }

  function buildRoadsAndRivers(scene) {
    var group = new THREE.Group();
    var roadTex = canvasTexture(64, 64, function (g, w, h) {
      g.fillStyle = '#4a4f57'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f5f7fa'; g.fillRect(2, 0, 3, h); g.fillRect(w - 5, 0, 3, h);
      g.fillStyle = '#ffd23e'; g.fillRect(w / 2 - 2, 4, 4, 26);
    });
    roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
    var roadMat = new THREE.MeshLambertMaterial({ map: roadTex });
    var riverMat = new THREE.MeshLambertMaterial({ color: 0x22b8dc, emissive: 0x0b5a78,
      transparent: true, opacity: 0.92 });
    var mainRoad = ribbon([[140, 320], [520, 720], [980, 1080], [1400, 1010], [1720, 945]],
      17, roadMat, 0.8, 90);
    group.add(mainRoad.mesh);
    group.add(ribbon([[1780, 900], [2080, 480], [2230, -120], [1980, -820]], 15, roadMat, 0.8, 90).mesh);
    group.add(ribbon([[60, 520], [-620, 760], [-1180, 1080], [-1520, 620], [-1650, 60]],
      15, roadMat, 0.8, 90).mesh);
    // two rivers: south to the bay under the cover shot, east past the village
    group.add(ribbon([[-1450, 520], [-820, 1020], [-160, 1420], [520, 1820], [980, 2400], [1150, 3050]],
      30, riverMat, 0.55, 10).mesh);
    group.add(ribbon([[560, -1500], [1020, -760], [1520, -240], [1980, 260], [2380, 620]],
      27, riverMat, 0.55, 10).mesh);
    // streetlights along the village road
    var lampMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
    var lampGeo = new THREE.SphereGeometry(1.9, 8, 6);
    var lampPts = [];
    for (var i = 0; i <= 22; i++) lampPts.push(mainRoad.curve.getPoint(i / 22));
    var lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampPts.length);
    var m4 = new THREE.Matrix4();
    lampPts.forEach(function (pt, i) {
      m4.makeTranslation(pt.x + 11, Math.max(terrainHeight(pt.x + 11, pt.z), 0) + 12, pt.z);
      lamps.setMatrixAt(i, m4);
    });
    group.add(lamps);
    scene.add(group);
    return group;
  }

  // ---- distant snow peaks ringing the horizon ------------------------------
  function buildDistantPeaks(scene) {
    var group = new THREE.Group();
    var rockMat = new THREE.MeshPhongMaterial({ color: 0x54719e, shininess: 0, flatShading: true, fog: false });
    rockMat.userData.baseColor = rockMat.color.clone();
    var snowMat = new THREE.MeshPhongMaterial({ color: 0xe8f1fc, shininess: 0, flatShading: true, fog: false });
    snowMat.userData.baseColor = snowMat.color.clone();
    var seed = 424242;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 16; i++) {
      var a = (i / 16) * Math.PI * 2 + rnd() * 0.3;
      var r = 8800 + rnd() * 2600, h = 560 + rnd() * 420, base = 2300 + rnd() * 1400;
      var peak = new THREE.Mesh(new THREE.ConeGeometry(base, h, 7), rockMat);
      peak.position.set(Math.cos(a) * r, h / 2 - 60, Math.sin(a) * r);
      peak.rotation.y = rnd() * Math.PI;
      group.add(peak);
      var capH = h * 0.30;
      var cap = new THREE.Mesh(new THREE.ConeGeometry(base * 0.30, capH, 7), snowMat);
      cap.position.set(peak.position.x, h - capH / 2 - 58, peak.position.z);
      cap.rotation.y = peak.rotation.y;
      group.add(cap);
    }
    group.userData.mats = [rockMat, snowMat];
    scene.add(group);
    return group;
  }

  // ---- rainbow over the south-east sea (opposite the dawn sun) -------------
  function buildRainbow(scene) {
    var group = new THREE.Group();
    var cols = [0xff4040, 0xff8a2a, 0xffd23e, 0x3ed95e, 0x2a9fd8, 0x7a4ae0];
    var mats = [];
    cols.forEach(function (c, i) {
      var mat = new THREE.MeshBasicMaterial({ color: c, transparent: true,
        opacity: 0.52 - i * 0.03, depthWrite: false, fog: false });
      mat.userData.baseOpacity = mat.opacity;
      mats.push(mat);
      var arc = new THREE.Mesh(
        new THREE.TorusGeometry(2950 - i * 50, 24, 8, 64, Math.PI), mat);
      group.add(arc);
    });
    group.position.set(3850, -520, 3500);
    group.rotation.y = 0.83;
    group.userData.mats = mats;
    scene.add(group);
    return group;
  }

  return {
    terrainHeight: terrainHeight,
    RUNWAY_Y: RUNWAY_Y, RUNWAY_HALF_LEN: RUNWAY_HALF_LEN, RUNWAY_HALF_WID: RUNWAY_HALF_WID,
    RING_RADIUS: RING_RADIUS, SUN_DIR: SUN_DIR,
    clamp: clamp, lerp: lerp, smoothstep: smoothstep,
    buildSky: buildAuroraSky, buildAuroraSky: buildAuroraSky,
    buildTerrain: buildTerrain, buildWater: buildSunGlitterWater,
    buildSunGlitterWater: buildSunGlitterWater,
    buildHotAirBalloons: buildHotAirBalloons,
    buildSailboatsAndHarbor: buildSailboatsAndHarbor,
    buildWindTurbines: buildWindTurbines, buildBirdFlocks: buildBirdFlocks,
    animateAmbientLife: animateAmbientLife,
    buildRunway: buildRunway, buildBuildings: buildBuildings,
    buildVegetation: buildVegetation, buildClouds: buildClouds,
    buildRings: buildRings, setRingState: setRingState,
    buildStarPickups: buildStarPickups,
    buildRoadsAndRivers: buildRoadsAndRivers,
    buildDistantPeaks: buildDistantPeaks, buildRainbow: buildRainbow
  };
})();
