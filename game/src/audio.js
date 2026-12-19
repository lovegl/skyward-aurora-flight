// Skyward — all sound is synthesised with WebAudio: engine, wind, chimes.
'use strict';
var GameAudio = (function () {
  var ctx = null, master = null, muted = false;
  var engineOsc = null, engineOsc2 = null, engineGain = null, engineFilter = null;
  var windSrc = null, windGain = null, windFilter = null;

  function noiseBuffer() {
    var len = ctx.sampleRate * 2;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;      // pinkish
      d[i] = last * 3.2;
    }
    return buf;
  }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);

    // engine: two detuned saws + sub sine through a lowpass, rpm-driven
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420; engineFilter.Q.value = 2.5;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator(); engineOsc2.type = 'square'; engineOsc2.frequency.value = 27.5;
    var g2 = ctx.createGain(); g2.gain.value = 0.6;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(g2); g2.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); engineOsc2.start();

    // wind: looped noise, gain follows airspeed
    windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer(); windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    windSrc.start();
  }

  // throttle 0..1, speed m/s, running = engine on
  function update(throttle, speed, running) {
    if (!ctx) return;
    var t = ctx.currentTime;
    var rpm = running ? 0.22 + throttle * 0.78 : 0;
    var f = 48 + rpm * 118;
    engineOsc.frequency.setTargetAtTime(f, t, 0.08);
    engineOsc2.frequency.setTargetAtTime(f / 2, t, 0.08);
    engineFilter.frequency.setTargetAtTime(320 + rpm * 1500, t, 0.1);
    engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.13 : 0, t, 0.12);
    var w = Math.min(speed / 95, 1);
    windGain.gain.setTargetAtTime(w * w * 0.16, t, 0.15);
    windFilter.frequency.setTargetAtTime(450 + w * 1100, t, 0.15);
  }

  function tone(freq, start, dur, type, vol, slideTo) {
    if (!ctx) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(vol, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(master);
    o.start(start); o.stop(start + dur + 0.05);
  }

  function ring(combo) {
    if (!ctx) return;
    var t = ctx.currentTime;
    var base = 660 * Math.pow(1.0595, Math.min(combo, 8)); // rises with combo
    tone(base, t, 0.5, 'sine', 0.22);
    tone(base * 1.5, t + 0.07, 0.55, 'sine', 0.2);
    tone(base * 2, t + 0.14, 0.7, 'triangle', 0.16);
  }
  function miss() {
    if (!ctx) return;
    tone(220, ctx.currentTime, 0.35, 'triangle', 0.12, 165);
  }
  function click() {
    if (!ctx) return;
    tone(880, ctx.currentTime, 0.08, 'triangle', 0.1);
  }
  function stallWarn() {
    if (!ctx) return;
    tone(1180, ctx.currentTime, 0.14, 'square', 0.045);
  }
  function touchdown(quality) {
    if (!ctx) return;
    var t = ctx.currentTime;
    tone(90, t, 0.3, 'sine', 0.3, 45);
    if (quality > 0.6) { tone(784, t + 0.12, 0.5, 'sine', 0.16); tone(1047, t + 0.24, 0.7, 'sine', 0.16); }
  }
  function crash() {
    if (!ctx) return;
    var t = ctx.currentTime;
    var src = ctx.createBufferSource(); src.buffer = noiseBuffer();
    var f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(90, t + 0.9);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + 1.2);
    tone(64, t, 0.9, 'sine', 0.4, 30);
  }
  function fanfare() {
    if (!ctx) return;
    var t = ctx.currentTime;
    [523, 659, 784, 1047, 784, 1047].forEach(function (f, i) {
      tone(f, t + i * 0.16, 0.65, 'triangle', 0.18);
      tone(f / 2, t + i * 0.16, 0.65, 'sine', 0.1);
    });
  }
  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.85;
    return muted;
  }

  return { init: init, update: update, ring: ring, miss: miss, click: click,
           stallWarn: stallWarn, touchdown: touchdown, crash: crash,
           fanfare: fanfare, toggleMute: toggleMute };
})();
