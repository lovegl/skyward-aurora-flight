# skyward-aurora-flight

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/lovegl/skyward-aurora-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/lovegl/skyward-aurora-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Skyward — Aurora Ring Run.** A complete 3D arcade flight game in the browser.
Sunset and aurora over Aurelia Island: take off from runway 09 in the Kestrel, a
low-wing sport plane, thread all 12 glowing sky-rings in order — past the
lighthouse, over the ridge and its wind turbines, above the village, church and
harbour — then bring her home and land on the runway. Hot-air balloons drift
overhead, sailboats cross the sun-glitter sea, and bird flocks wheel through
the aurora curtains. Centre hits and fast combos build the score; time and
landing quality finish it, with medals and a saved best score.

Three flight modes: **Dawn Patrol** (calm golden light), **Aurora Night**
(true night — aurora curtains and moon overhead, lit village windows,
harbour lamps, a rotating lighthouse beam and aurora shimmer on the sea,
score x1.25) and **Storm Run** (gusting crosswinds and turbulence, score
x1.6). Golden star pickups strung between the rings reward detours off the
racing line. Gusting wind, retractable landing gear (gear up is
faster; landing gear-up ends badly), wingtip contrails, chase and cockpit
cameras, and a full glass-cockpit HUD (compass tape, speed/altitude tapes,
attitude indicator, altimeter, wind and gear readouts, minimap). Procedural
island terrain with patchwork fields, forest, village and lighthouse, shader
sky and sea, and a fully synthesised WebAudio soundscape (engine, wind, ring
chimes). Static files only, no network requests, keyboard + mouse.

Controls: **W/S** throttle · **mouse** or **arrow keys** steer · **A/D**
rudder · **Shift/Ctrl** boost/air-brake · **B** wheel brakes · **G** landing
gear · **1/2/3** flight mode · **C** camera · **P** pause · **R** restart ·
**M** mute.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` through any static file server. To reproduce the
entry dossier: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=jszv4xs4&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
