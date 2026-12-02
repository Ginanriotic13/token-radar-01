# Token Radar

[![Make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/Ginanriotic13/token-radar-01/rank.svg)](https://make.fun/c/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/Ginanriotic13/token-radar-01/reward.svg)](https://make.fun/c/token-radar-01)

## Description

Token Radar is the competition entry program for token-radar-01 on make.fun. It is a Node 22 program using only the standard library: no build, no install, and no network at runtime.

The program reads the sealed snapshot from `/input/snapshot.json`, scores every pre-token protocol using the model in `lib/model.ts`, writes the ranked board to `/output/board.json`, writes dashboard data to `/output/data.js`, copies `dashboard/` and `screenshots/` to `/output`, and writes `/output/dossier.json` — the summary read by the judge — using the vendored make.fun library (`vendor/makefun-board.ts`).

The board ranks clean pre-token protocols; protocols whose token already trades are shown in their own table with market data from the snapshot. Every row carries a structured farm plan with cost and time for each step.

## Features

- Reads the sealed snapshot from `/input/snapshot.json` (or `--input <file|dir>`)
- Scores pre-token protocols using the model in `lib/model.ts`
- Writes the ranked board to `/output/board.json`
- Writes dashboard data to `/output/data.js` (served as `window.RADAR`)
- Copies `dashboard/` and `screenshots/` to `/output`
- Writes `/output/dossier.json` via `vendor/makefun-board.ts`
- Static dashboard with no framework and no network: `dashboard/index.html`, `dashboard/app.css`, `dashboard/app.js`
- Requires at least 3 screenshots: board, detail view, and filtered view

## Project Structure

```text
token-radar-01/
├── main.ts
├── LICENSE
├── README.md
├── lib/
│   └── model.ts
├── vendor/
│   └── makefun-board.ts
├── dashboard/
│   ├── index.html
│   ├── app.css
│   └── app.js
├── screenshots/
│   ├── 1-board.png
│   ├── 2-detail.png
│   └── 3-filtered.png
└── .makefun/
    └── freshness.json
```

## Requirements

- Node.js 22.18 or later (darwin, win32, or linux)
- A browser (Chrome, Chromium, Firefox, or Safari) for the three screenshots
- No build tooling, no installation, and no network at runtime

## Running

```powershell
$env:MAKEFUN_OUTPUT_DIR = "out"
node main.ts --input <snapshot-path> --output out
```

- `--input <snapshot.json|directory>`: path to the sealed snapshot (default: `/input`)
- `--output <directory>`: output directory (default: `/output`, or the `MAKEFUN_OUTPUT_DIR` environment variable)
- The program writes `board.json`, `data.js`, copies `dashboard/` and `screenshots/`, and writes `dossier.json` to the output directory.

## License

MIT License. See the `LICENSE` file for details.