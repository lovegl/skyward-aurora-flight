// Skyward — HUD instruments drawn on 2D canvases: compass tape, speed and
// altitude tapes, attitude indicator, altimeter, RPM and VSI gauges, minimap.
'use strict';
var HUD = (function () {
  var el = {};
  ['compass', 'speedCanvas', 'altCanvas', 'gauges', 'minimap', 'score', 'ringsLine',
   'timeLine', 'combo', 'windLine', 'objective', 'objDist', 'throttleFill', 'msg', 'msgMain',
   'msgSub', 'warn', 'ringArrow', 'hud', 'status'].forEach(function (id) {
    el[id] = document.getElementById(id);
  });
  var msgTimer = 0;

  function showMessage(main, sub, seconds) {
    el.msgMain.textContent = main;
    el.msgSub.textContent = sub || '';
    el.msg.style.opacity = '1';
    msgTimer = seconds || 2.2;
    el.status.textContent = main + (sub ? ' — ' + sub : '');
  }
  function tickMessage(dt) {
    if (msgTimer > 0) {
      msgTimer -= dt;
      if (msgTimer <= 0) el.msg.style.opacity = '0';
    }
  }
  function fmtTime(s) {
    var m = Math.floor(s / 60), sec = s - m * 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
  }

  function drawCompass(headingDeg) {
    var c = el.compass, g = c.getContext('2d');
    var W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    var pxPerDeg = W / 110;
    g.font = '700 15px Arial'; g.textAlign = 'center';
    var names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (var d = -60; d <= 60; d += 5) {
      var hd = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
      var x = W / 2 + (d - (headingDeg - Math.round(headingDeg / 5) * 5)) * pxPerDeg;
      if (x < 4 || x > W - 4) continue;
      if (hd % 45 === 0) {
        g.fillStyle = hd === 0 ? '#ff8a6b' : '#ffe3a3';
        g.fillText(names[hd], x, 16);
        g.fillRect(x - 1, 20, 2, 9);
      } else if (hd % 15 === 0) {
        g.fillStyle = '#bfe2ff';
        g.font = '700 11px Arial';
        g.fillText(String(Math.round(hd / 10)), x, 15);
        g.font = '700 15px Arial';
        g.fillRect(x - 0.5, 20, 1, 7);
      } else {
        g.fillStyle = 'rgba(180,220,255,.55)';
        g.fillRect(x - 0.5, 23, 1, 5);
      }
    }
    // centre marker + digital heading
    g.fillStyle = '#ffd23e';
    g.beginPath(); g.moveTo(W / 2 - 7, 0); g.lineTo(W / 2 + 7, 0); g.lineTo(W / 2, 9); g.closePath(); g.fill();
    g.font = '900 15px Arial';
    var label = ('00' + Math.round(headingDeg)).slice(-3) + '°';
    g.fillStyle = 'rgba(6,14,32,.85)';
    g.fillRect(W / 2 - 26, H - 15, 52, 15);
    g.fillStyle = '#fff';
    g.fillText(label, W / 2, H - 3);
  }

  function drawTape(canvas, value, step, fmt, color) {
    var g = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    var pxPerUnit = H / (step * 7);
    g.font = '700 12px Arial'; g.textAlign = 'left';
    var base = Math.round(value / step) * step;
    for (var i = -5; i <= 5; i++) {
      var v = base + i * step;
      if (v < 0) continue;
      var y = H / 2 - (v - value) * pxPerUnit;
      if (y < 8 || y > H - 4) continue;
      g.fillStyle = 'rgba(190,226,255,.8)';
      g.fillRect(6, y - 0.5, 12, 1.6);
      g.fillStyle = '#dceeff';
      g.fillText(fmt(v), 22, y + 4);
    }
    // current value box
    g.fillStyle = 'rgba(6,14,32,.92)';
    g.strokeStyle = color; g.lineWidth = 1.6;
    var bw = 62, bh = 26, bx = (W - bw) / 2, by = H / 2 - bh / 2;
    g.beginPath(); g.rect(bx, by, bw, bh); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '900 17px Arial'; g.textAlign = 'center';
    g.fillText(fmt(Math.round(value)), W / 2, H / 2 + 6);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(bx - 2, H / 2 - 6); g.lineTo(bx + 6, H / 2); g.lineTo(bx - 2, H / 2 + 6);
    g.closePath(); g.fill();
  }

  function gaugeFace(g, cx, cy, r, label) {
    var grad = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.2, cx, cy, r);
    grad.addColorStop(0, '#2b3a52'); grad.addColorStop(1, '#0a1220');
    g.fillStyle = grad;
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(150,215,255,.75)'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, r - 1, 0, 7); g.stroke();
    g.fillStyle = '#9fd0ff'; g.font = '700 8.5px Arial'; g.textAlign = 'center';
    g.fillText(label, cx, cy + r * 0.62);
  }
  function needle(g, cx, cy, r, ang, color) {
    g.strokeStyle = color; g.lineWidth = 3; g.lineCap = 'round';
    g.shadowColor = color; g.shadowBlur = 7;
    g.beginPath();
    g.moveTo(cx - Math.cos(ang) * r * 0.18, cy - Math.sin(ang) * r * 0.18);
    g.lineTo(cx + Math.cos(ang) * r * 0.8, cy + Math.sin(ang) * r * 0.8);
    g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = '#eaf4ff';
    g.beginPath(); g.arc(cx, cy, 3.4, 0, 7); g.fill();
  }

  // state: {pitch, roll, altFt, rpm01, vsiFpm}
  function drawGauges(s) {
    var c = el.gauges, g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    var cy = 63, r = 58;
    // --- attitude indicator ---
    var ax = 63;
    g.save();
    g.beginPath(); g.arc(ax, cy, r - 2, 0, 7); g.clip();
    g.translate(ax, cy);
    g.rotate(-s.roll);
    var pitchPx = s.pitch * 90;
    var skyGrad = g.createLinearGradient(0, -r, 0, r);
    skyGrad.addColorStop(0, '#3d8fd1'); skyGrad.addColorStop(0.5, '#7cc0ea');
    skyGrad.addColorStop(0.501, '#8a6b42'); skyGrad.addColorStop(1, '#5d4526');
    g.fillStyle = skyGrad;
    g.fillRect(-r - 20, -r - 60 + pitchPx, (r + 20) * 2, (r + 60) * 2);
    g.fillStyle = '#fff';
    g.fillRect(-r - 20, -1 + pitchPx, (r + 20) * 2, 2);
    g.fillStyle = 'rgba(255,255,255,.85)';
    [-30, -20, -10, 10, 20, 30].forEach(function (deg) {
      var w = deg % 20 === 0 ? 26 : 15;
      g.fillRect(-w / 2, pitchPx - deg * 1.55 - 0.75, w, 1.5);
    });
    g.restore();
    g.strokeStyle = 'rgba(150,215,255,.75)'; g.lineWidth = 2;
    g.beginPath(); g.arc(ax, cy, r - 1, 0, 7); g.stroke();
    // fixed aircraft symbol
    g.strokeStyle = '#ffd23e'; g.lineWidth = 3.4; g.lineCap = 'round';
    g.shadowColor = '#ffb63e'; g.shadowBlur = 6;
    g.beginPath();
    g.moveTo(ax - 30, cy); g.lineTo(ax - 9, cy); g.lineTo(ax - 9, cy + 6);
    g.moveTo(ax + 30, cy); g.lineTo(ax + 9, cy); g.lineTo(ax + 9, cy + 6);
    g.stroke(); g.shadowBlur = 0;
    g.fillStyle = '#ffd23e';
    g.beginPath(); g.arc(ax, cy, 3, 0, 7); g.fill();
    g.fillStyle = '#9fd0ff'; g.font = '700 8.5px Arial'; g.textAlign = 'center';
    g.fillText('ATTITUDE', ax, cy + r * 0.82);

    // --- altimeter ---
    var bx = 189;
    gaugeFace(g, bx, cy, r, 'ALTIMETER · FT');
    g.font = '700 11px Arial';
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI * 2 / 10;
      g.fillStyle = '#dceeff';
      g.fillText(String(i), bx + Math.cos(ang) * (r - 13), cy + Math.sin(ang) * (r - 13) + 4);
      g.fillRect(bx + Math.cos(ang) * (r - 5) - 0.8, cy + Math.sin(ang) * (r - 5) - 0.8, 1.6, 1.6);
    }
    var alt = Math.max(s.altFt, 0);
    needle(g, bx, cy, r * 0.62, -Math.PI / 2 + (alt % 10000) / 10000 * Math.PI * 2, '#7dffc4');
    needle(g, bx, cy, r, -Math.PI / 2 + (alt % 1000) / 1000 * Math.PI * 2, '#ffffff');
    g.fillStyle = 'rgba(6,14,32,.9)';
    g.fillRect(bx - 24, cy + 20, 48, 15);
    g.fillStyle = '#fff'; g.font = '900 12px Arial';
    g.fillText(String(Math.round(alt)), bx, cy + 32);
  }

  // rings: [{x,z,state}], plane {x,z,heading}
  function drawMinimap(plane, rings) {
    var c = el.minimap, g = c.getContext('2d');
    var W = c.width, H = c.height, cx = W / 2, cy = H / 2;
    var scale = (W / 2 - 6) / 3400;
    g.clearRect(0, 0, W, H);
    // sea + island layer, sampled once from the real heightfield and cached
    if (!drawMinimap.base) {
      var base = document.createElement('canvas'); base.width = W; base.height = H;
      var bg = base.getContext('2d');
      bg.fillStyle = '#123c5e';
      bg.beginPath(); bg.arc(cx, cy, W / 2 - 2, 0, 7); bg.fill();
      bg.save();
      bg.beginPath(); bg.arc(cx, cy, W / 2 - 2, 0, 7); bg.clip();
      for (var py = 0; py < H; py += 5) {
        for (var px = 0; px < W; px += 5) {
          var wx = (px - cx) / scale, wz = (py - cy) / scale;
          var hh = World.terrainHeight(wx, wz);
          if (hh > 2) {
            bg.fillStyle = hh > 260 ? '#a89a86' : (hh > 60 ? '#3f7d43' : '#69a857');
            bg.fillRect(px, py, 5, 5);
          } else if (hh > -6) {
            bg.fillStyle = '#cbb37e'; bg.fillRect(px, py, 5, 5);
          }
        }
      }
      bg.fillStyle = '#e8eef4';
      bg.fillRect(cx - 2, cy - World.RUNWAY_HALF_LEN * scale, 4, World.RUNWAY_HALF_LEN * 2 * scale);
      bg.restore();
      drawMinimap.base = base;
    }
    g.drawImage(drawMinimap.base, 0, 0);
    g.save();
    g.beginPath(); g.arc(cx, cy, W / 2 - 2, 0, 7); g.clip();
    // rings
    rings.forEach(function (r) {
      var x = cx + r.x * scale, y = cy + r.z * scale;
      g.beginPath(); g.arc(x, y, r.state === 'next' ? 6 : 4, 0, 7);
      if (r.state === 'next') { g.fillStyle = '#ffd23e'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.stroke(); }
      else if (r.state === 'done') { g.fillStyle = '#2ee6a8'; g.fill(); }
      else { g.strokeStyle = 'rgba(160,220,255,.9)'; g.lineWidth = 1.6; g.stroke(); }
    });
    // plane arrow
    var px2 = cx + plane.x * scale, py2 = cy + plane.z * scale;
    g.save(); g.translate(px2, py2); g.rotate(plane.heading);
    g.fillStyle = '#fff'; g.strokeStyle = '#e8432f'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(0, 3); g.lineTo(-5.5, 6); g.closePath();
    g.fill(); g.stroke();
    g.restore();
    g.restore();
    g.strokeStyle = 'rgba(150,215,255,.6)'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, cy, W / 2 - 2, 0, 7); g.stroke();
    g.fillStyle = '#ffe3a3'; g.font = '900 12px Arial'; g.textAlign = 'center';
    g.fillText('N', cx, 14);
  }

  function update(s) {
    el.score.textContent = s.score.toLocaleString('en-US');
    el.ringsLine.textContent = 'RINGS ' + s.ringsDone + ' / ' + s.ringsTotal +
      (s.starsTotal ? '  ·  ★ ' + (s.stars || 0) + ' / ' + s.starsTotal : '');
    el.timeLine.textContent = 'TIME ' + fmtTime(s.time);
    el.combo.textContent = s.combo > 1 ? 'COMBO ×' + s.combo : '';
    el.windLine.textContent = (s.windLabel || 'WIND CALM') + ' · GEAR ' + (s.gearDown ? 'DOWN' : 'UP');
    el.objective.textContent = s.objective;
    el.objDist.textContent = s.objectiveDist;
    el.throttleFill.style.height = Math.round(s.throttle * 100) + '%';
    drawCompass(s.headingDeg);
    drawTape(el.speedCanvas, s.knots, 20, function (v) { return String(v); }, '#ffd23e');
    drawTape(el.altCanvas, s.altFt, 200, function (v) { return String(v); }, '#7dffc4');
    drawGauges(s);
    drawMinimap(s.planeMap, s.ringsMap);
    el.warn.style.opacity = s.stall ? (0.55 + 0.45 * Math.sin(Date.now() / 90)) : '0';
    el.warn.textContent = s.warning || 'STALL';
  }

  function setRingArrow(x, y, angleDeg, visible) {
    if (!visible) { el.ringArrow.style.opacity = '0'; return; }
    el.ringArrow.style.opacity = '1';
    el.ringArrow.style.left = (x - 13) + 'px';
    el.ringArrow.style.top = (y - 11) + 'px';
    el.ringArrow.style.transform = 'rotate(' + angleDeg + 'deg)';
  }

  return { update: update, showMessage: showMessage, tickMessage: tickMessage,
           setRingArrow: setRingArrow, fmtTime: fmtTime,
           show: function () { el.hud.classList.remove('hidden'); },
           hide: function () { el.hud.classList.add('hidden'); } };
})();
