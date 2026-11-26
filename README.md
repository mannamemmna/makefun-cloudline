# Cloudline

[![best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=badge&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/mannamemmna/makefun-cloudline/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=badge&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/mannamemmna/makefun-cloudline/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=badge&utm_campaign=best-flight-game-20261126-0057)

Chase-view ring racer over a seeded Nusantara archipelago. Vanilla canvas 2D pseudo-3D — a
96×96 value-noise heightmap of volcanic cones and rice terraces painted as projected quads,
golden-hour sky with drifting cloud billboards, twelve glowing torus rings climbing off a lit
runway, an arcade jet with contrails and terrain shadow, and a full flight HUD (speed and
altitude tapes, heading compass, ring counter, throttle/boost bars). Fixed 60 Hz timestep,
keyboard flight, WebAudio engine hum and ring chimes. No libraries, no build step, no network.

## Run

```sh
node serve.ts            # Node 22+; serves game/ on http://localhost:8080
```

Controls: ↑/↓ pitch, ←/→ bank & turn, A/D rudder, W/S or +/- throttle, Shift boost,
Enter to launch, R to restart. Deterministic screenshot hooks:
`?shot=start|play|end&seed=1` freezes a mid-run frame for each state.
