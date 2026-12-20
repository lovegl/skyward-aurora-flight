// Skyward — the player's aircraft: "Kestrel", a low-wing sport plane built
// from primitives. Local axes: nose = -Z, up = +Y, right wing = +X.
'use strict';
var Plane = (function () {

  function build() {
    var group = new THREE.Group();
    var paint = new THREE.MeshPhongMaterial({ color: 0xe6ebf2, shininess: 55, specular: 0x445566 });
    var accent = new THREE.MeshPhongMaterial({ color: 0xc91f0e, shininess: 70, specular: 0x774433 });
    var teal = new THREE.MeshPhongMaterial({ color: 0x0d9488, shininess: 70, specular: 0x33665e });
    var dark = new THREE.MeshPhongMaterial({ color: 0x23272e, shininess: 40 });
    var glass = new THREE.MeshPhongMaterial({ color: 0x1d6fb8, shininess: 220, specular: 0xffffff,
      transparent: true, opacity: 0.88 });
    var metal = new THREE.MeshPhongMaterial({ color: 0xb9c2cc, shininess: 140, specular: 0xffffff });

    function add(mesh, x, y, z) {
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    }

    // fuselage: lathe profile, nose at -Z
    var pts = [];
    var profile = [
      [0.02, -7.6], [0.85, -7.3], [1.45, -6.4], [1.72, -5.0], [1.78, -3.2],
      [1.70, -1.2], [1.55, 1.2], [1.28, 3.4], [0.95, 5.6], [0.58, 7.6], [0.30, 9.0], [0.05, 9.6]
    ];
    profile.forEach(function (p) { pts.push(new THREE.Vector2(p[0], p[1])); });
    var fus = new THREE.Mesh(new THREE.LatheGeometry(pts, 22), paint);
    fus.rotation.x = Math.PI / 2; // lathe axis Y -> Z (profile y becomes -z after flip below)
    fus.scale.z = -1;
    add(fus, 0, 0, 0);

    // red cheatline stripe along the fuselage
    var stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.81, 1.63, 7.6, 22, 1, true, -0.62, 1.24), accent);
    stripe.rotation.x = Math.PI / 2; stripe.rotation.y = Math.PI;
    add(stripe, 0, -0.15, -0.6);
    var stripe2 = stripe.clone(); stripe2.rotation.y = 0;
    add(stripe2, 0, -0.15, -0.6);
    [-1, 1].forEach(function (sd) {
      var pin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 8.6), teal);
      pin.position.set(sd * 1.62, -0.78, -0.4);
      group.add(pin);
    });

    // engine cowling + spinner + propeller
    var cowl = add(new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.72, 2.2, 22), accent), 0, 0, -6.6);
    cowl.rotation.x = Math.PI / 2;
    var intake = add(new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.34, 10, 22), dark), 0, 0, -7.65);
    var spinner = add(new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.7, 16), accent), 0, 0, -8.35);
    spinner.rotation.x = -Math.PI / 2;
    var prop = new THREE.Group();
    prop.position.set(0, 0, -7.95);
    for (var i = 0; i < 3; i++) {
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 0.09), dark);
      blade.position.y = 2.45;
      var tip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.7, 0.1),
        new THREE.MeshBasicMaterial({ color: 0xffd23e }));
      tip.position.y = 4.55;
      var holder = new THREE.Group();
      holder.add(blade); holder.add(tip);
      holder.rotation.z = i * Math.PI * 2 / 3;
      blade.castShadow = true;
      prop.add(holder);
    }
    group.add(prop);
    // translucent prop blur disc, fades in with rpm
    var blur = new THREE.Mesh(new THREE.CircleGeometry(4.85, 36),
      new THREE.MeshBasicMaterial({ color: 0x2a2e35, transparent: true, opacity: 0,
        side: THREE.DoubleSide, depthWrite: false }));
    blur.position.set(0, 0, -7.98);
    group.add(blur);

    // canopy + frame + pilot
    var canopy = add(new THREE.Mesh(new THREE.SphereGeometry(1.55, 20, 14), glass), 0, 1.05, -1.7);
    canopy.scale.set(0.92, 0.78, 2.05);
    var frame = add(new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.09, 8, 20, Math.PI), accent), 0, 1.0, -3.1);
    frame.rotation.y = 0; frame.scale.set(0.95, 1, 1);
    var head = add(new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 12),
      new THREE.MeshLambertMaterial({ color: 0xf2c49b })), 0, 1.35, -1.5);
    var helmet = add(new THREE.Mesh(new THREE.SphereGeometry(0.57, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      accent), 0, 1.42, -1.5);
    var torso = add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.1, 12),
      new THREE.MeshLambertMaterial({ color: 0x2f4a6b })), 0, 0.55, -1.45);

    // main wing (low wing) with tapered tips and red tips
    function wing(sign) {
      var shape = new THREE.Shape();
      shape.moveTo(0, 1.55); shape.lineTo(10.6 * sign, 0.85);
      shape.lineTo(10.6 * sign, -0.75); shape.lineTo(0, -1.75); shape.closePath();
      var geo = new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: true,
        bevelThickness: 0.1, bevelSize: 0.12, bevelSegments: 1 });
      var w = new THREE.Mesh(geo, paint);
      w.rotation.x = Math.PI / 2;
      w.position.set(0.9 * sign, -0.72, -1.5);
      w.castShadow = true;
      group.add(w);
      var tipCap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.4, 1.7), accent);
      tipCap.position.set(10.6 * sign + 0.9 * sign, -0.62, -1.55);
      tipCap.rotation.y = -0.06 * sign;
      tipCap.castShadow = true;
      group.add(tipCap);
      // aileron hint
      var ail = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.85), accent);
      ail.position.set(8.2 * sign, -0.58, 0.28);
      group.add(ail);
      // bold racing stripes across the top of each wing, readable from the chase cam
      [2.9, 5.1, 7.3].forEach(function (off, k) {
        var stripeTop = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 2.6 - k * 0.3),
          k === 1 ? teal : k === 2
            ? new THREE.MeshPhongMaterial({ color: 0xf5a623, shininess: 80 }) : accent);
        stripeTop.position.set(off * sign + 0.9 * sign, -0.46, -1.45);
        stripeTop.rotation.y = -0.05 * sign;
        group.add(stripeTop);
      });
      return w;
    }
    wing(1); wing(-1);
    [-1, 1].forEach(function (sd) {
      var fairing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 3.1),
        new THREE.MeshPhongMaterial({ color: 0x39424e, shininess: 40 }));
      fairing.position.set(sd * 1.9, -0.85, -1.4);
      group.add(fairing);
    });

    // tail: horizontal stabiliser + fin + rudder stripe
    var stabShape = new THREE.Shape();
    stabShape.moveTo(-4.4, 0.75); stabShape.lineTo(4.4, 0.75);
    stabShape.lineTo(3.9, -0.85); stabShape.lineTo(-3.9, -0.85); stabShape.closePath();
    var stab = new THREE.Mesh(new THREE.ExtrudeGeometry(stabShape,
      { depth: 0.24, bevelEnabled: false }), paint);
    stab.rotation.x = Math.PI / 2;
    stab.position.set(0, 0.42, 8.1);
    stab.castShadow = true;
    group.add(stab);
    [-1, 1].forEach(function (sd) {
      var stabTip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 1.6), accent);
      stabTip.position.set(sd * 3.9, 0.45, 8.1);
      group.add(stabTip);
    });
    var finShape = new THREE.Shape();
    finShape.moveTo(0, 0); finShape.lineTo(2.9, 0.25); finShape.lineTo(2.2, 3.4);
    finShape.lineTo(0.5, 3.55); finShape.lineTo(-0.7, 1.1); finShape.closePath();
    var fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape,
      { depth: 0.26, bevelEnabled: false }), accent);
    fin.rotation.y = Math.PI / 2;
    fin.position.set(0.13, 0.55, 9.35);
    fin.castShadow = true;
    group.add(fin);
    var finFlash = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.1, 1.9),
      new THREE.MeshBasicMaterial({ color: 0xffd23e }));
    finFlash.position.set(0, 3.15, 8.15);
    finFlash.rotation.x = 0.18;
    group.add(finFlash);

    // retractable landing gear: nose wheel + mains with spats (G toggles it)
    var gearGroup = new THREE.Group();
    group.add(gearGroup);
    function wheel(x, y, z, r) {
      var g = new THREE.Group();
      var tyre = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.42, 10, 18), dark);
      tyre.rotation.y = Math.PI / 2; tyre.castShadow = true; g.add(tyre);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, r * 0.5, 12), metal);
      hub.rotation.z = Math.PI / 2; g.add(hub);
      var spat = new THREE.Mesh(new THREE.SphereGeometry(r * 1.45, 12, 10), accent);
      spat.scale.set(0.55, 0.85, 1.7); spat.position.y = r * 0.55; spat.castShadow = true; g.add(spat);
      g.position.set(x, y, z);
      gearGroup.add(g);
      return g;
    }
    wheel(0, -2.85, -5.4, 0.78);
    wheel(3.1, -2.95, -0.7, 0.95);
    wheel(-3.1, -2.95, -0.7, 0.95);
    [[0, -5.4], [3.1, -0.7], [-3.1, -0.7]].forEach(function (p) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.9, 8), metal);
      leg.position.set(p[0], -1.9, p[1]);
      gearGroup.add(leg);
    });

    // exhaust stubs + pitot
    [-1, 1].forEach(function (s) {
      var ex = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 1.3, 8), dark);
      ex.position.set(1.25 * s, -1.05, -5.6);
      ex.rotation.x = Math.PI / 2.4;
      group.add(ex);
    });

    // navigation lights: red left, green right, white tail (blink in main loop)
    var navL = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
    navL.position.set(-11.55, -0.55, -1.55); group.add(navL);
    var navR = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x2aff66 }));
    navR.position.set(11.55, -0.55, -1.55); group.add(navR);
    var strobe = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }));
    strobe.position.set(0, 4.15, 8.3); group.add(strobe);

    var glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 64;
    var gctx = glowCanvas.getContext('2d');
    var ggrad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    ggrad.addColorStop(0, 'rgba(255,255,255,1)');
    ggrad.addColorStop(0.4, 'rgba(255,255,255,.4)');
    ggrad.addColorStop(1, 'rgba(255,255,255,0)');
    gctx.fillStyle = ggrad; gctx.fillRect(0, 0, 64, 64);
    var glowTex = new THREE.CanvasTexture(glowCanvas);
    [[-11.55, 0xff2a2a], [11.55, 0x2aff66]].forEach(function (cfg) {
      var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: cfg[1],
        transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending }));
      spr.scale.set(2.4, 2.4, 1);
      spr.position.set(cfg[0], -0.55, -1.55);
      group.add(spr);
    });

    group.userData = { prop: prop, blur: blur, navL: navL, navR: navR, strobe: strobe, gear: gearGroup };
    return group;
  }

  return { build: build };
})();
