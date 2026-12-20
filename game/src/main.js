// Skyward — Aurora Ring Run. A complete arcade flight game: take off, thread
// 12 sky-rings in order around Aurelia Island under sunset and aurora, past
// hot-air balloons, sailboats, wind turbines and bird flocks, then land home.
// Three flight modes (Dawn Patrol / Aurora Night / Storm Run), gusting wind,
// retractable landing gear, wingtip contrails, golden star pickups between
// the rings, a rotating lighthouse beam, lit village windows at night,
// chase/cockpit cameras,
// keyboard + mouse, synthesised WebAudio, no network use.
'use strict';
(function () {
  var clamp = World.clamp, lerp = World.lerp;

  // ---------------- renderer / scene ----------------
  var canvas = document.getElementById('gl');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xeebd96, 4200, 16500);
  var camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.5, 40000);

  var hemi = new THREE.HemisphereLight(0xbdd8ff, 0x8a6b4a, 0.52);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffd9a8, 1.22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.left = -240; sun.shadow.camera.right = 240;
  sun.shadow.camera.top = 240; sun.shadow.camera.bottom = -240;
  sun.shadow.camera.near = 100; sun.shadow.camera.far = 6000;
  sun.shadow.bias = -0.0006;
  scene.add(sun); scene.add(sun.target);

  var sky = World.buildAuroraSky(scene);
  var terrain = World.buildTerrain(scene);
  World.buildRoadsAndRivers(scene);
  var peaks = World.buildDistantPeaks(scene);
  var rainbow = World.buildRainbow(scene);
  var water = World.buildSunGlitterWater(scene);
  World.buildRunway(scene);
  var buildings = World.buildBuildings(scene);
  World.buildVegetation(scene);
  var clouds = World.buildClouds(scene);
  var ambientLife = {
    balloons: World.buildHotAirBalloons(scene),
    boats: World.buildSailboatsAndHarbor(scene),
    turbines: World.buildWindTurbines(scene),
    flocks: World.buildBirdFlocks(scene)
  };
  var rings = World.buildRings(scene);
  var starPickups = World.buildStarPickups(scene);
  var planeMesh = Plane.build();
  scene.add(planeMesh);

  // ---------------- particles ----------------
  var MAXP = 1600;
  var pGeo = new THREE.BufferGeometry();
  var pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  var puffCanvas = document.createElement('canvas');
  puffCanvas.width = puffCanvas.height = 64;
  var puffCtx = puffCanvas.getContext('2d');
  var puffGrad = puffCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  puffGrad.addColorStop(0, 'rgba(255,255,255,1)');
  puffGrad.addColorStop(0.45, 'rgba(255,255,255,.55)');
  puffGrad.addColorStop(1, 'rgba(255,255,255,0)');
  puffCtx.fillStyle = puffGrad; puffCtx.fillRect(0, 0, 64, 64);
  var points = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: 1.9, map: new THREE.CanvasTexture(puffCanvas), vertexColors: true,
    transparent: true, opacity: 0.85, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  points.frustumCulled = false;
  scene.add(points);
  var particles = [];
  function burst(pos, colorHex, count, speed, life, up) {
    var c = new THREE.Color(colorHex);
    for (var i = 0; i < count; i++) {
      if (particles.length >= MAXP) particles.shift();
      var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      var sp = speed * (0.35 + Math.random() * 0.85);
      particles.push({
        x: pos.x, y: pos.y, z: pos.z,
        vx: Math.sin(ph) * Math.cos(th) * sp,
        vy: Math.cos(ph) * sp + (up || 0),
        vz: Math.sin(ph) * Math.sin(th) * sp,
        life: life * (0.6 + Math.random() * 0.7), maxLife: life,
        r: c.r, g: c.g, b: c.b, grav: -6
      });
    }
  }
  // Wingtip contrails: twin white ribbons that stream behind the Kestrel
  // whenever she is fast or pulling hard through a banked turn.
  var contrailAcc = 0;
  function emitWingtipContrails(dt) {
    if (S.onGround || S.speed < 34) return;
    contrailAcc += dt * (26 + S.speed * 0.55 + Math.abs(S.roll) * 46);
    computeAxes();
    while (contrailAcc >= 1) {
      contrailAcc -= 1;
      [-1, 1].forEach(function (side) {
        if (particles.length >= MAXP) particles.shift();
        var tip = S.pos.clone().addScaledVector(_right, side * 11.4)
          .addScaledVector(_up, -0.5).addScaledVector(_fwd, -1.5);
        particles.push({
          x: tip.x, y: tip.y, z: tip.z,
          vx: -_fwd.x * 4 + (Math.random() - 0.5) * 1.6,
          vy: -0.7 + (Math.random() - 0.5) * 1.2,
          vz: -_fwd.z * 4 + (Math.random() - 0.5) * 1.6,
          life: 1.5 + Math.random() * 0.8, maxLife: 2.0,
          r: 0.42, g: 0.46, b: 0.52, grav: -0.6
        });
      });
    }
  }
  function updateParticles(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    for (var j = 0; j < MAXP; j++) {
      if (j < particles.length) {
        var q = particles[j], f = Math.max(q.life / q.maxLife, 0);
        pPos[j * 3] = q.x; pPos[j * 3 + 1] = q.y; pPos[j * 3 + 2] = q.z;
        pCol[j * 3] = q.r * f; pCol[j * 3 + 1] = q.g * f; pCol[j * 3 + 2] = q.b * f;
      } else {
        pPos[j * 3 + 1] = -9999;
      }
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  // ---------------- game state ----------------
  var GEAR_H = 3.9;
  var S = {};
  function resetState() {
    S = {
      mode: 'menu',           // menu | fly | pause | crash | finish
      pos: new THREE.Vector3(0, World.RUNWAY_Y + GEAR_H, 385),
      heading: 0, pitch: 0.015, roll: 0,
      speed: 0, throttle: 0, onGround: true, airborneOnce: false,
      score: 0, ringsDone: 0, combo: 0, lastRingAt: -99,
      time: 0, camMode: 'chase', shake: 0, endTimer: 0,
      stall: false, warning: '', prevRingSide: null, nearMissArmed: true,
      landingQuality: 0, crashed: false, propAngle: 0, stallBeepAt: 0,
      objective: 'Take off from runway 09', stars: 0,
      flightMode: selectedMode, gearDown: true,
      windX: 0, windZ: 0, windKnots: 0, gustPhase: Math.random() * 40,
      medal: '', bestScore: bestScore
    };
    rings.forEach(function (r) { r.passed = false; });
    starPickups.forEach(function (st) {
      st.taken = false; st.mesh.visible = true; st.halo.visible = true;
    });
    particles.length = 0;
  }
  // ---- flight modes: Dawn Patrol / Aurora Night / Storm Run -----------------
  var FLIGHT_MODES = {
    dawn:   { label: 'DAWN PATROL',  scoreMultiplier: 1.0,  windStrength: 0.35, aurora: 0.70, night: 0 },
    aurora: { label: 'AURORA NIGHT', scoreMultiplier: 1.25, windStrength: 0.55, aurora: 1.45, night: 1 },
    storm:  { label: 'STORM RUN',    scoreMultiplier: 1.6,  windStrength: 2.3,  aurora: 0.45, night: 0.45 }
  };
  var selectedMode = 'dawn';
  var bestScore = 0;
  try { bestScore = parseInt(window.localStorage.getItem('skywardBest') || '0', 10) || 0; } catch (e) { bestScore = 0; }
  function selectFlightMode(name) {
    if (!FLIGHT_MODES[name]) return;
    selectedMode = name;
    var fm = FLIGHT_MODES[name];
    sky.material.uniforms.uAurora.value = fm.aurora;
    sky.material.uniforms.uNight.value = fm.night;
    water.material.uniforms.uNight.value = fm.night;
    // whole-scene lighting follows the mode: golden dawn, moonlit aurora
    // night with glowing windows, grey storm dusk
    scene.fog.color.setHex(0xeebd96).lerp(new THREE.Color(0x0a1830), fm.night);
    hemi.intensity = 0.47 - fm.night * 0.21;
    hemi.color.setHex(0xbdd8ff).lerp(new THREE.Color(0x5f7fb8), fm.night);
    hemi.groundColor.setHex(0x8a6b4a).lerp(new THREE.Color(0x1c2a3a), fm.night);
    sun.intensity = 1.14 - fm.night * 0.74;
    sun.color.setHex(0xffd9a8).lerp(new THREE.Color(0xa9c4ff), fm.night);
    renderer.toneMappingExposure = 1.05 - fm.night * 0.03;
    if (terrain.material.userData.nightGlow) {
      terrain.material.userData.nightGlow.value = fm.night * 0.15;
    }
    rainbow.userData.mats.forEach(function (m) {
      m.opacity = m.userData.baseOpacity * (1 - fm.night * 0.94);
    });
    peaks.userData.mats.forEach(function (m) {
      m.color.copy(m.userData.baseColor).multiplyScalar(1 - fm.night * 0.78);
    });
    if (buildings.userData.windowMat) {
      buildings.userData.windowMat.color.setRGB(
        0.54 + fm.night * 1.25, 0.42 + fm.night * 0.78, 0.23 + fm.night * 0.28);
    }
    if (buildings.userData.beamMat) {
      buildings.userData.beamMat.opacity = 0.05 + fm.night * 0.13;
    }
    clouds.children.forEach(function (c) {
      c.material.color.setHex(0xfff0dd).lerp(new THREE.Color(0x8fb0d8), fm.night);
      c.material.opacity = (c.userData.baseOpacity || 0.4) * (1 - fm.night * 0.55);
    });
    ['modeDawn', 'modeAurora', 'modeStorm'].forEach(function (id) {
      document.getElementById(id).classList.remove('sel');
    });
    document.getElementById(name === 'dawn' ? 'modeDawn' : name === 'aurora' ? 'modeAurora' : 'modeStorm')
      .classList.add('sel');
    if (S.mode === 'menu') S.flightMode = name;
  }
  resetState();

  var shotMode = null;
  (function () {
    var m = /[?&]shot=([a-z]+)/.exec(window.location.search);
    if (m) shotMode = m[1];
  })();

  function applyShot(name) {
    // Deterministic staged scenes for the entry screenshots: real renders of
    // the game's own code and HUD, physics frozen.
    if (name === 'menu') { S.mode = 'menu'; selectFlightMode('aurora'); S.flightMode = 'aurora'; return; }
    S.mode = 'fly'; S.onGround = false; S.airborneOnce = true;
    document.getElementById('menu').classList.add('hidden');
    HUD.show();
    if (name === 'cover') {
      // Golden-hour hero shot: banked low over the patchwork fields and river
      // toward ring 7, the colourful village, harbour and a balloon beyond,
      // turquoise bay to the right, snow peaks on the horizon
      selectFlightMode('dawn'); S.flightMode = 'dawn';
      S.pos.set(500, 472, 1660);
      S.heading = Math.atan2(900 - S.pos.x, -(1450 - S.pos.z));
      S.pitch = 0.03; S.roll = -0.36; S.speed = 78; S.throttle = 0.88;
      S.score = 16250; S.ringsDone = 6; S.combo = 5; S.time = 151.6; S.stars = 5;
      S.gearDown = false; S.windKnots = 9;
      for (var j = 0; j < 6; j++) rings[j].passed = true;
      S.objective = 'Thread ring 7 — over the village bay';
      HUD.showMessage('RING 6 / 12  +2,190', 'Combo ×5 — golden hour over the bay!', 99);
      burst(rings[6].pos.clone().add(new THREE.Vector3(0, 16, 0)), 0xffd23e, 42, 26, 2.6, 4);
      burst(rings[6].pos.clone().add(new THREE.Vector3(0, 16, 0)), 0x2ee6a8, 28, 20, 2.4, 4);
      burst(rings[6].pos.clone().add(new THREE.Vector3(0, 16, 0)), 0xff6b9d, 20, 17, 2.3, 4);
    } else if (name === 'rings') {
      // Dawn Patrol: banked toward ring 6 over the ridge, rainbow over the
      // south-east sea ahead, turbines and a balloon on the racing line
      selectFlightMode('dawn'); S.flightMode = 'dawn';
      S.pos.set(-810, 608, 1000);
      S.heading = Math.atan2(-350 - S.pos.x, -(1400 - S.pos.z));
      S.pitch = -0.01; S.roll = 0.44; S.speed = 76; S.throttle = 0.86;
      S.score = 13900; S.ringsDone = 5; S.combo = 4; S.time = 132.4; S.stars = 4;
      S.gearDown = false; S.windKnots = 12;
      for (var i = 0; i < 5; i++) rings[i].passed = true;
      S.objective = 'Thread ring 6 — over the ridge';
      HUD.showMessage('RING 5 / 12  +1,875', 'Combo ×4 — dead centre!', 99);
      burst(rings[5].pos.clone().add(new THREE.Vector3(0, 14, 0)), 0xffd23e, 38, 24, 2.6, 4);
      burst(rings[5].pos.clone().add(new THREE.Vector3(0, 14, 0)), 0xff8a3e, 24, 18, 2.4, 4);
    } else if (name === 'landing') {
      selectFlightMode('dawn'); S.flightMode = 'dawn';
      S.pos.set(18, 136, -690);
      S.heading = Math.PI; // southbound, runway 27 ahead
      S.pitch = -0.065; S.roll = 0.06; S.speed = 41; S.throttle = 0.34;
      S.score = 29850; S.ringsDone = 12; S.combo = 0; S.time = 261.4; S.stars = 11;
      S.gearDown = true; S.windKnots = 6;
      rings.forEach(function (r) { r.passed = true; });
      S.objective = 'Land on the runway to finish';
      HUD.showMessage('ALL 12 RINGS!', 'Gear down — land on the runway to finish', 99);
    }
    // staged contrail ribbons so the stills show the speed
    computeAxes();
    for (var ct = 0; ct < 38; ct++) {
      [-1, 1].forEach(function (side) {
        var back = ct * 4.3;
        var tip = S.pos.clone().addScaledVector(_right, side * 11.4)
          .addScaledVector(_up, -0.5 - ct * 0.06).addScaledVector(_fwd, -1.5 - back);
        var fade = 1 - ct / 38;
        particles.push({ x: tip.x, y: tip.y, z: tip.z, vx: 0, vy: 0, vz: 0,
          life: 2.9 - ct * 0.032, maxLife: 3.4,
          r: (0.95 * fade + 0.10) * 0.48, g: (0.72 * fade + 0.55) * 0.48,
          b: (0.35 * fade + 0.62) * 0.48, grav: 0 });
      });
    }
    syncPlaneMesh(0);
    updateCamera(10, true); // snap
  }

  // ---------------- input ----------------
  var keys = {};
  var mouse = { x: 0, y: 0, active: false };
  window.addEventListener('keydown', function (ev) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(ev.code) >= 0) ev.preventDefault();
    keys[ev.code] = true;
    if (ev.code === 'Enter' && S.mode === 'menu') startFlight();
    if (ev.code === 'KeyR' && S.mode !== 'menu') { restart(); }
    if (ev.code === 'KeyP') togglePause();
    if (ev.code === 'KeyC' && S.mode === 'fly') toggleCamera();
    if (ev.code === 'KeyG' && S.mode === 'fly') toggleLandingGear();
    if (ev.code === 'Digit1') selectFlightMode('dawn');
    if (ev.code === 'Digit2') selectFlightMode('aurora');
    if (ev.code === 'Digit3') selectFlightMode('storm');
    if (ev.code === 'KeyM') {
      var muted = GameAudio.toggleMute();
      HUD.showMessage(muted ? 'SOUND OFF' : 'SOUND ON', '', 1.1);
    }
  });
  window.addEventListener('keyup', function (ev) { keys[ev.code] = false; });
  window.addEventListener('mousemove', function (ev) {
    mouse.x = (ev.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (ev.clientY / window.innerHeight) * 2 - 1;
    mouse.active = true;
  });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  document.getElementById('modeDawn').addEventListener('click', function () { selectFlightMode('dawn'); });
  document.getElementById('modeAurora').addEventListener('click', function () { selectFlightMode('aurora'); });
  document.getElementById('modeStorm').addEventListener('click', function () { selectFlightMode('storm'); });
  document.getElementById('startBtn').addEventListener('click', startFlight);
  document.getElementById('againBtn').addEventListener('click', restart);

  function startFlight() {
    GameAudio.init(); GameAudio.click();
    resetState();
    S.mode = 'fly';
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('endScreen').classList.add('hidden');
    HUD.show();
    HUD.showMessage('RUNWAY 09 — CLEARED FOR TAKEOFF',
      FLIGHT_MODES[S.flightMode].label + ' · W for full throttle, mouse to steer', 3.2);
    syncPlaneMesh(0); updateCamera(10, true);
  }
  function restart() {
    GameAudio.init(); GameAudio.click();
    var cam = S.camMode;
    resetState(); S.camMode = cam; S.mode = 'fly';
    document.getElementById('endScreen').classList.add('hidden');
    document.getElementById('pauseScreen').classList.add('hidden');
    document.getElementById('menu').classList.add('hidden');
    HUD.show();
    HUD.showMessage('RUNWAY 09 — CLEARED FOR TAKEOFF', 'W for full throttle, mouse to steer', 3.2);
    syncPlaneMesh(0); updateCamera(10, true);
  }
  function togglePause() {
    if (S.mode === 'fly') {
      S.mode = 'pause';
      document.getElementById('pauseScreen').classList.remove('hidden');
    } else if (S.mode === 'pause') {
      S.mode = 'fly';
      document.getElementById('pauseScreen').classList.add('hidden');
    }
  }
  function toggleLandingGear() {
    if (S.onGround && S.gearDown) {
      HUD.showMessage('GEAR LOCKED DOWN', 'Retract after takeoff', 1.4);
      return;
    }
    S.gearDown = !S.gearDown;
    GameAudio.click();
    HUD.showMessage(S.gearDown ? 'GEAR DOWN' : 'GEAR UP',
      S.gearDown ? 'Ready to land' : 'Cleaner airflow — faster', 1.3);
  }
  function toggleCamera() {
    S.camMode = S.camMode === 'chase' ? 'cockpit' : 'chase';
    document.getElementById('cockpitFrame').style.opacity = S.camMode === 'cockpit' ? '1' : '0';
    HUD.showMessage(S.camMode === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', '', 1.1);
  }

  // ---------------- flight model ----------------
  var _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  var _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();
  function computeAxes() {
    _euler.set(S.pitch, -S.heading, -S.roll);
    planeMesh.quaternion.setFromEuler(_euler);
    _fwd.set(0, 0, -1).applyQuaternion(planeMesh.quaternion);
    _up.set(0, 1, 0).applyQuaternion(planeMesh.quaternion);
    _right.set(1, 0, 0).applyQuaternion(planeMesh.quaternion);
  }
  function syncPlaneMesh(dt) {
    planeMesh.position.copy(S.pos);
    computeAxes();
    var rpm = S.mode === 'menu' ? 0.14 : (0.18 + S.throttle * 0.82);
    S.propAngle += dt * (6 + rpm * 95);
    var ud = planeMesh.userData;
    ud.prop.rotation.z = S.propAngle;
    ud.blur.material.opacity = clamp((rpm - 0.3) * 0.5, 0, 0.34);
    ud.prop.visible = rpm < 0.85;
    var t = performance.now() / 1000;
    ud.strobe.material.color.setScalar((t % 1.4) < 0.07 ? 3 : 0.25);
    if (ud.gear) ud.gear.visible = S.gearDown;
    ud.navL.material.color.setRGB(1, 0.12, 0.12);
    ud.navR.material.color.setRGB(0.12, 1, 0.3);
  }

  function dead(v, dz) { return Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz); }

  function stepFlight(dt) {
    S.time += dt;
    // throttle
    if (keys.KeyW) S.throttle += dt * 0.55;
    if (keys.KeyS) S.throttle -= dt * 0.65;
    S.throttle = clamp(S.throttle, 0, 1);
    var boost = (keys.ShiftLeft || keys.ShiftRight) ? 1 : 0;
    var airbrake = (keys.ControlLeft || keys.ControlRight) ? 1 : 0;

    // control inputs: mouse position steers, arrows override
    var pitchIn = mouse.active ? -dead(mouse.y, 0.07) : 0;   // mouse up = climb
    var rollIn = mouse.active ? dead(mouse.x, 0.07) : 0;
    if (keys.ArrowUp) pitchIn = 1;
    if (keys.ArrowDown) pitchIn = -1;
    if (keys.ArrowLeft) rollIn = -1;
    if (keys.ArrowRight) rollIn = 1;
    pitchIn = clamp(pitchIn, -1, 1); rollIn = clamp(rollIn, -1, 1);
    var rudder = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);

    var authority = clamp(S.speed / 46, 0.22, 1);
    if (S.onGround) {
      // steering with rudder; rotate only at flying speed
      S.heading += rudder * dt * clamp(S.speed / 26, 0, 1) * 0.85;
      S.roll = lerp(S.roll, 0, dt * 6);
      if (S.speed > 27) {
        S.pitch += pitchIn * dt * 0.85;
        S.pitch = clamp(S.pitch, -0.02, 0.34);
      } else {
        S.pitch = lerp(S.pitch, 0.015, dt * 5);
      }
    } else {
      S.pitch += pitchIn * dt * 1.12 * authority;
      S.pitch = clamp(S.pitch, -1.15, 1.05);
      var targetRoll = rollIn * 1.18;
      S.roll += clamp(targetRoll - S.roll, -dt * 2.6, dt * 2.6);
      // coordinated turn from bank + a little rudder
      var turnRate = 9.81 * Math.tan(clamp(S.roll, -1.2, 1.2)) / Math.max(S.speed, 24) * 2.15;
      S.heading += (turnRate + rudder * 0.22) * dt;
    }

    // gusting wind: a slow veering breeze plus turbulence, fierce in Storm Run
    updateWindGusts(dt);
    // speed: engine vs drag vs gravity along the flight path; gear up is faster
    var target = S.onGround ? S.throttle * 64
      : 17 + S.throttle * 76 + boost * 24 - airbrake * 26 + (S.gearDown ? 0 : 9);
    target = Math.max(target, S.onGround ? 0 : 15);
    S.speed += (target - S.speed) * dt * (S.onGround ? 0.4 : 0.24);
    if (!S.onGround) S.speed -= Math.sin(S.pitch) * 12.5 * dt;
    if (keys.KeyB && S.onGround) S.speed = Math.max(0, S.speed - dt * 26);
    S.speed = clamp(S.speed, 0, 132);

    computeAxes();
    var prevPos = S.pos.clone();
    S.pos.addScaledVector(_fwd, S.speed * dt);
    if (!S.onGround) { S.pos.x += S.windX * dt; S.pos.z += S.windZ * dt; }

    // stall: too slow and airborne -> sink + nose drop + warning
    S.stall = !S.onGround && S.speed < 27;
    S.warning = '';
    if (S.stall) {
      S.pos.y -= (27 - S.speed) * 0.62 * dt;
      S.pitch -= dt * 0.55 * clamp((27 - S.speed) / 10, 0, 1);
      S.warning = 'STALL';
      if (S.time - S.stallBeepAt > 0.55) { S.stallBeepAt = S.time; GameAudio.stallWarn(); }
    }
    var distC = Math.sqrt(S.pos.x * S.pos.x + S.pos.z * S.pos.z);
    if (distC > 7200) S.warning = 'TURN BACK — LEAVING THE ISLAND';
    if (S.pos.y > 1500) { S.pos.y = 1500; S.warning = 'CEILING 4,900 FT'; }

    // ground contact
    var groundY = World.terrainHeight(S.pos.x, S.pos.z) + GEAR_H;
    if (S.onGround) {
      S.pos.y = groundY;
      if (S.speed > 33 && S.pitch > 0.13) {
        S.onGround = false;
        if (!S.airborneOnce) {
          S.airborneOnce = true;
          HUD.showMessage('AIRBORNE', 'Follow the golden pillar to ring 1', 2.6);
        }
        S.pos.y = groundY + 0.4;
      }
    } else if (S.pos.y <= groundY) {
      touchdown(prevPos, groundY);
    }

    checkRing(prevPos);
    checkStars();
    GameAudio.update(S.throttle, S.speed, true);
  }

  function updateWindGusts(dt) {
    var strength = FLIGHT_MODES[S.flightMode].windStrength;
    S.gustPhase += dt;
    var t = S.gustPhase;
    var dir = 2.2 + Math.sin(t * 0.021) * 1.1;
    var gust = (0.55 + 0.45 * Math.sin(t * 0.37) * Math.sin(t * 0.113 + 2.0)) * strength;
    S.windKnots = Math.round(gust * 14);
    S.windX = Math.sin(dir) * gust * 7.2;
    S.windZ = Math.cos(dir) * gust * 7.2;
    if (!S.onGround && strength > 1.4) {
      // storm turbulence rolls and pitches the Kestrel
      S.roll += Math.sin(t * 2.7) * dt * 0.34;
      S.pitch += Math.sin(t * 3.4 + 1.0) * dt * 0.10;
      if (S.windKnots >= 26 && !S.warning) S.warning = 'GUSTING ' + S.windKnots + ' KT';
    }
  }
  function onRunway(x, z) {
    return Math.abs(x) < World.RUNWAY_HALF_WID + 6 && Math.abs(z) < World.RUNWAY_HALF_LEN + 30;
  }
  function touchdown(prevPos, groundY) {
    computeAxes();
    var vspeed = _fwd.y * S.speed;
    var terrainH = groundY - GEAR_H;
    var slope = Math.abs(World.terrainHeight(S.pos.x + 22, S.pos.z) - terrainH) +
                Math.abs(World.terrainHeight(S.pos.x, S.pos.z + 22) - terrainH);
    var hard = vspeed < -13.5 || Math.abs(S.roll) > 0.52 || S.pitch < -0.14 || S.pitch > 0.6 || !S.gearDown;
    var rough = slope > 13 && !onRunway(S.pos.x, S.pos.z);
    var waterHit = terrainH < 1.5;
    S.pos.y = groundY;
    if (hard || rough || waterHit) {
      crash(waterHit ? 'DITCHED IN THE SEA' : (!S.gearDown ? 'BELLY LANDING — GEAR WAS UP'
        : (rough ? 'ROUGH TERRAIN' : 'HARD IMPACT')));
      return;
    }
    // a landing
    var quality = clamp(1 - Math.abs(vspeed) / 11, 0, 1);
    if (onRunway(S.pos.x, S.pos.z)) quality = clamp(quality + 0.25, 0, 1);
    S.landingQuality = Math.max(S.landingQuality, quality);
    S.onGround = true;
    S.pitch = 0.015; S.roll = 0;
    GameAudio.touchdown(quality);
    burst(new THREE.Vector3(S.pos.x, groundY - GEAR_H + 1, S.pos.z), 0xd8cfc0, 26, 9, 0.9, 3);
    if (S.ringsDone >= rings.length && onRunway(S.pos.x, S.pos.z)) {
      HUD.showMessage(quality > 0.8 ? 'GREASED IT!' : 'TOUCHDOWN',
        'Brake with B and roll to a stop', 2.8);
    } else if (S.airborneOnce) {
      HUD.showMessage('TOUCHDOWN', onRunway(S.pos.x, S.pos.z)
        ? 'Back on the runway — throttle up to fly again'
        : 'Off-field landing — careful taking off again', 2.8);
    }
  }

  function crash(reason) {
    S.mode = 'crash'; S.crashed = true; S.endTimer = 0; S.shake = 1.4;
    burst(S.pos, 0xff8a3e, 130, 30, 1.6, 14);
    burst(S.pos, 0xffd23e, 80, 20, 1.1, 10);
    burst(S.pos, 0x555c66, 70, 12, 2.6, 16);
    GameAudio.crash();
    GameAudio.update(0, 0, false);
    HUD.showMessage('CRASHED', reason, 3);
    S.crashReason = reason;
  }

  function checkRing(prevPos) {
    if (S.ringsDone >= rings.length || S.onGround) return;
    var ring = rings[S.ringsDone];
    var sidePrev = prevPos.clone().sub(ring.pos).dot(ring.normal);
    var sideNow = S.pos.clone().sub(ring.pos).dot(ring.normal);
    var dist = S.pos.distanceTo(ring.pos);
    if (sidePrev < 0 && sideNow >= 0) {
      var t = sidePrev / (sidePrev - sideNow);
      var cross = prevPos.clone().lerp(S.pos, t);
      var off = cross.distanceTo(ring.pos);
      if (off < World.RING_RADIUS - 2) {
        ring.passed = true;
        S.ringsDone++;
        S.combo = (S.time - S.lastRingAt < 16) ? S.combo + 1 : 1;
        S.lastRingAt = S.time;
        var centre = Math.round(clamp(1 - off / World.RING_RADIUS, 0, 1) * 500);
        var gained = Math.round((1000 + centre) * (1 + (S.combo - 1) * 0.25)
          * FLIGHT_MODES[S.flightMode].scoreMultiplier);
        S.score += gained;
        burst(ring.pos, 0xffd23e, 90, 26, 1.3, 0);
        burst(ring.pos, 0x2ee6a8, 50, 18, 1.1, 0);
        GameAudio.ring(S.combo);
        if (S.ringsDone >= rings.length) {
          HUD.showMessage('ALL 12 RINGS!', 'Now land on the runway to finish', 3.4);
          S.objective = 'Land on the runway to finish';
        } else {
          HUD.showMessage('RING ' + S.ringsDone + ' / 12  +' + gained.toLocaleString('en-US'),
            centre > 380 ? 'Dead centre!' : (S.combo > 1 ? 'Combo ×' + S.combo : ''), 1.9);
          S.objective = 'Thread ring ' + (S.ringsDone + 1) + ' of 12';
        }
        S.nearMissArmed = true;
        return;
      }
    }
    // near miss feedback
    if (dist < World.RING_RADIUS + 30 && dist > World.RING_RADIUS && S.nearMissArmed && sideNow > 0) {
      S.nearMissArmed = false;
      S.combo = 0;
      GameAudio.miss();
      HUD.showMessage('SO CLOSE!', 'Circle back through the golden ring', 1.8);
    }
    if (dist > World.RING_RADIUS + 160) S.nearMissArmed = true;
  }

  function checkStars() {
    if (S.onGround) return;
    starPickups.forEach(function (st) {
      if (st.taken) return;
      if (S.pos.distanceTo(st.pos) < 38) {
        st.taken = true;
        st.mesh.visible = false; st.halo.visible = false;
        S.stars++;
        var gained = Math.round(750 * FLIGHT_MODES[S.flightMode].scoreMultiplier);
        S.score += gained;
        burst(st.pos, 0xffd23e, 70, 22, 1.2, 4);
        burst(st.pos, 0xfff3c4, 40, 14, 1.0, 6);
        GameAudio.ring(3 + S.stars % 4);
        HUD.showMessage('★ STAR ' + S.stars + ' / ' + starPickups.length + '  +' + gained.toLocaleString('en-US'),
          'Golden detour bonus!', 1.6);
      }
    });
  }

  function checkFinish(dt) {
    if (S.mode !== 'fly') return;
    if (S.ringsDone >= rings.length && S.onGround && onRunway(S.pos.x, S.pos.z) && S.speed < 7) {
      S.mode = 'finish'; S.endTimer = 0;
      var timeBonus = Math.max(0, Math.round((300 - S.time) * 22));
      var landingBonus = Math.round(S.landingQuality * 2500);
      S.score += timeBonus + landingBonus;
      S.timeBonus = timeBonus; S.landingBonus = landingBonus;
      S.medal = awardMedal(S.score, S.landingQuality, S.time);
      if (S.score > bestScore) {
        bestScore = S.score;
        try { window.localStorage.setItem('skywardBest', String(bestScore)); } catch (e) { /* private mode */ }
      }
      GameAudio.fanfare();
      burst(S.pos.clone().add(new THREE.Vector3(0, 14, 0)), 0xffd23e, 120, 30, 1.8, 12);
      burst(S.pos.clone().add(new THREE.Vector3(0, 14, 0)), 0x2ee6a8, 90, 24, 1.6, 10);
    }
  }

  function awardMedal(score, landingQuality, time) {
    if (score >= 30000 && landingQuality > 0.85) return '🏆 GOLD — AURORA ACE';
    if (score >= 25000) return '🥈 SILVER — SKY CAPTAIN';
    if (score >= 19000) return '🥉 BRONZE — RING RUNNER';
    return '✈ FINISHER — THE ISLAND SALUTES YOU';
  }
  function showEnd() {
    var grade, title;
    if (S.crashed) {
      grade = '✕'; title = 'FLIGHT OVER';
    } else {
      grade = S.score >= 26000 ? 'S' : S.score >= 22000 ? 'A' : S.score >= 18000 ? 'B' : 'C';
      title = S.landingQuality > 0.85 ? 'PERFECT LANDING' : 'HOME SAFE';
    }
    document.getElementById('grade').textContent = grade;
    document.getElementById('endTitle').textContent = title;
    var lines = 'Score <b>' + S.score.toLocaleString('en-US') + '</b>' +
      ' · Rings <b>' + S.ringsDone + ' / 12</b>' +
      ' · Stars <b>★ ' + S.stars + ' / ' + starPickups.length + '</b>' +
      ' · Time <b>' + HUD.fmtTime(S.time) + '</b>';
    if (!S.crashed) {
      lines += '<br>Time bonus <b>+' + (S.timeBonus || 0).toLocaleString('en-US') + '</b>' +
        ' · Landing bonus <b>+' + (S.landingBonus || 0).toLocaleString('en-US') + '</b>';
      lines += '<br>' + S.medal + ' · ' + FLIGHT_MODES[S.flightMode].label +
        ' · Best <b>' + Math.max(bestScore, S.score).toLocaleString('en-US') + '</b>';
    } else {
      lines += '<br>' + (S.crashReason || '') + ' — the Kestrel will fly again.';
    }
    document.getElementById('endStats').innerHTML = lines;
    document.getElementById('endScreen').classList.remove('hidden');
  }

  // ---------------- camera ----------------
  var camPos = new THREE.Vector3(60, 40, 470);
  function updateCamera(dt, snap) {
    computeAxes();
    var targetPos, lookAt;
    if (S.mode === 'menu') {
      camera.up.set(0, 1, 0);
      var t = performance.now() / 1000;
      var a = shotMode ? 0.98 : t * 0.14;
      var menuDist = shotMode ? 44 : 58;
      targetPos = new THREE.Vector3(S.pos.x + Math.sin(a) * menuDist,
        S.pos.y + (shotMode ? 11 : 17 + Math.sin(t * 0.3) * 4),
        S.pos.z + Math.cos(a) * menuDist);
      lookAt = S.pos.clone().add(new THREE.Vector3(shotMode ? 13 : 0, 3, -6));
      camPos.lerp(targetPos, snap ? 1 : 1 - Math.exp(-dt * 2.2));
      camera.position.copy(camPos);
      camera.lookAt(lookAt);
      camera.fov = lerp(camera.fov, 58, Math.min(dt, 0.05) * 3);
      camera.updateProjectionMatrix();
      return;
    }
    if (S.camMode === 'cockpit') {
      targetPos = S.pos.clone().addScaledVector(_up, 2.9).addScaledVector(_fwd, 4.6);
      camPos.copy(targetPos);
      camera.position.copy(camPos);
      lookAt = S.pos.clone().addScaledVector(_fwd, 120).addScaledVector(_up, 4);
      camera.up.copy(_up);
      camera.lookAt(lookAt);
      camera.fov = lerp(camera.fov, 70, Math.min(dt, 0.05) * 4);
    } else {
      // chase: behind along heading, lifted; keeps horizon mostly level
      var back = new THREE.Vector3(-Math.sin(S.heading), 0, Math.cos(S.heading));
      var dist = shotMode ? 19.5 + S.speed * 0.030 : 27 + S.speed * 0.045;
      targetPos = S.pos.clone().addScaledVector(back, dist)
        .add(new THREE.Vector3(0, (shotMode ? 5.0 : 8.5) - Math.sin(S.pitch) * 9, 0));
      if (shotMode) {
        var sideVec = new THREE.Vector3(Math.cos(S.heading), 0, Math.sin(S.heading));
        targetPos.addScaledVector(sideVec, 3.4);
      }
      var minY = World.terrainHeight(targetPos.x, targetPos.z) + 3;
      if (targetPos.y < minY) targetPos.y = minY;
      camPos.lerp(targetPos, snap ? 1 : 1 - Math.exp(-dt * 4.2));
      camera.position.copy(camPos);
      if (S.shake > 0) {
        camera.position.x += (Math.random() - 0.5) * S.shake * 2.2;
        camera.position.y += (Math.random() - 0.5) * S.shake * 2.2;
      }
      camera.up.set(Math.sin(-S.roll * 0.35), 1, 0).normalize();
      lookAt = S.pos.clone().addScaledVector(_fwd, shotMode ? 34 : 42).add(new THREE.Vector3(0, 2.5, 0));
      camera.lookAt(lookAt);
      camera.fov = lerp(camera.fov, 62 + clamp(S.speed / 132, 0, 1) * 13, Math.min(dt, 0.05) * 3);
    }
    camera.updateProjectionMatrix();
  }

  // ---------------- HUD feed ----------------
  var _proj = new THREE.Vector3();
  function updateHUD() {
    var headingDeg = ((S.heading * 180 / Math.PI) % 360 + 360) % 360;
    var altFt = Math.max(S.pos.y - World.RUNWAY_Y, 0) * 3.281;
    var objectiveDist = '';
    if (S.ringsDone < rings.length) {
      var ring = rings[S.ringsDone];
      objectiveDist = Math.round(S.pos.distanceTo(ring.pos)) + ' m to ring ' + (S.ringsDone + 1);
      // edge arrow toward the next ring when it is off-centre
      _proj.copy(ring.pos).project(camera);
      var behind = _proj.z > 1;
      var sx = (_proj.x * 0.5 + 0.5) * window.innerWidth;
      var sy = (-_proj.y * 0.5 + 0.5) * window.innerHeight;
      var cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      var dx = sx - cx, dy = sy - cy;
      if (behind) { dx = -dx; dy = window.innerHeight * 0.3; }
      var d = Math.sqrt(dx * dx + dy * dy);
      var showArrow = d > 190 && S.mode === 'fly';
      if (showArrow) {
        var r = Math.min(window.innerWidth, window.innerHeight) * 0.36;
        HUD.setRingArrow(cx + dx / d * r, cy + dy / d * r,
          Math.atan2(dy, dx) * 180 / Math.PI + 90, true);
      } else HUD.setRingArrow(0, 0, 0, false);
    } else {
      objectiveDist = Math.round(Math.sqrt(S.pos.x * S.pos.x + S.pos.z * S.pos.z)) + ' m to the airfield';
      HUD.setRingArrow(0, 0, 0, false);
    }
    computeAxes();
    HUD.update({
      score: S.score, ringsDone: S.ringsDone, ringsTotal: rings.length,
      stars: S.stars, starsTotal: starPickups.length,
      time: S.time, combo: S.combo, objective: S.objective,
      objectiveDist: objectiveDist, throttle: S.throttle,
      headingDeg: headingDeg, knots: S.speed * 1.944, altFt: altFt,
      pitch: S.pitch, roll: S.roll,
      vsiFpm: _fwd.y * S.speed * 196.85,
      stall: S.stall || !!S.warning, warning: S.warning,
      gearDown: S.gearDown,
      windLabel: S.windKnots < 3 ? 'WIND CALM' : 'WIND ' + S.windKnots + ' KT GUSTING',
      planeMap: { x: S.pos.x, z: S.pos.z, heading: S.heading },
      ringsMap: rings.map(function (r, i) {
        return { x: r.pos.x, z: r.pos.z,
          state: r.passed ? 'done' : (i === S.ringsDone ? 'next' : 'todo') };
      })
    });
  }

  // ---------------- main loop ----------------
  var last = performance.now();
  var elapsed = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    elapsed += dt;

    if (!shotMode) {
      if (S.mode === 'fly') { stepFlight(dt); checkFinish(dt); }
      else if (S.mode === 'crash' || S.mode === 'finish') {
        S.endTimer += dt;
        S.speed = Math.max(0, S.speed - dt * 30);
        if (S.endTimer > 1.7 && document.getElementById('endScreen').classList.contains('hidden')) showEnd();
      }
      if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 1.6);
    }

    syncPlaneMesh(shotMode ? dt * 0.6 : dt);
    if (!shotMode && S.mode === 'fly') emitWingtipContrails(dt);
    updateParticles(dt);
    World.animateAmbientLife(ambientLife, elapsed, dt);
    sky.material.uniforms.uTime.value = elapsed;
    water.material.uniforms.uTime.value = elapsed;
    HUD.tickMessage(dt);

    // ring states + gentle rotation of the next ring's chevrons
    rings.forEach(function (r, i) {
      World.setRingState(r, r.passed ? 'done' : (i === S.ringsDone ? 'next' : 'todo'), elapsed);
    });
    // lighthouse lamp pulse, drifting clouds, water shimmer
    var lamp = buildings.userData.lighthouseLamp;
    if (lamp) lamp.material.color.setScalar(0.75 + 0.45 * Math.sin(elapsed * 2.2));
    if (buildings.userData.beamPivot) {
      buildings.userData.beamPivot.rotation.y = elapsed * 0.45;
    }
    starPickups.forEach(function (st) {
      if (st.taken) return;
      st.mesh.rotation.y = elapsed * 2.4 + st.phase;
      st.mesh.position.y = st.baseY + Math.sin(elapsed * 1.8 + st.phase) * 5;
      st.halo.position.y = st.mesh.position.y;
      var hp = 0.45 + 0.18 * Math.sin(elapsed * 3.2 + st.phase);
      st.halo.material.opacity = hp;
    });
    clouds.children.forEach(function (c, i) {
      c.position.x += dt * (2.2 + (i % 5) * 0.5);
      if (c.position.x > 8200) c.position.x = -8200;
    });
    sky.position.copy(camera.position);

    // sun + shadow frustum follow the plane
    sun.position.copy(S.pos).addScaledVector(World.SUN_DIR, 2600);
    sun.target.position.copy(S.pos);

    updateCamera(dt, !!shotMode);
    if (S.mode !== 'menu') updateHUD();
    renderer.render(scene, camera);
  }

  window.__skyward = { camera: camera, state: function () { return S; } };
  if (shotMode) applyShot(shotMode);
  syncPlaneMesh(0);
  updateCamera(10, true);
  if (S.mode !== 'menu') updateHUD();
  requestAnimationFrame(frame);
})();
