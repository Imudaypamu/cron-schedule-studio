# ⏱ Cron Schedule Studio

© 2026 Imudaypamu · Source: [github.com/Imudaypamu/cron-schedule-studio](https://github.com/Imudaypamu/cron-schedule-studio)

![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.85-007ACC?logo=visualstudiocode) ![License](https://img.shields.io/badge/license-MIT-green) ![Dependencies](https://img.shields.io/badge/runtime%20deps-0-brightgreen)

**Know exactly when your jobs run.** Cron Schedule Studio explains any schedule expression in plain English, previews the next runs in any time zone, converts between dialects, and finds every schedule in your workspace: Airflow DAGs, EventBridge rules, Terraform, CloudFormation/SAM, GitHub Actions, Kubernetes CronJobs, Spring `@Scheduled` and crontab files. A weekly load heatmap shows them all together.

---

## Features

### 🧠 One engine, four dialects
| Dialect | Example | Notes |
|---|---|---|
| Unix / Vixie cron | `30 2 * * 1-5`, `@daily` | 5 fields; day-of-month **OR** day-of-week semantics |
| Quartz / Spring | `0 0/30 9-17 ? * MON-FRI` | seconds, `?`, `L`, `W`, `LW`, `#`, optional year |
| AWS EventBridge | `cron(0 9 L * ? *)` | 6 fields, mandatory `?`, always UTC |
| AWS rate | `rate(15 minutes)` | singular/plural unit validation |

Month and day names, ranges, lists, steps and wrap-around ranges (`FRI-MON`) are supported. Next-run calculation honours **IANA time zones and DST**.

### 💬 In the editor
- **Hover** any detected schedule for its description, the next 6 runs, conversions to the other dialects and warnings.
- **CodeLens** above every schedule: `⏱ At 02:30 · next Tue 17 Dec 02:30`.
- **Problems panel**: invalid expressions (wrong field count, out-of-range values, missing `?` in EventBridge) and risky ones (every minute, day 29–31 skipping short months, DOM+DOW OR trap).
- `Cron Studio: Insert Cron Expression…` inserts from presets; `Explain Cron Expression` explains the current selection.

### 📊 Expression lab dashboard
- Live description, next 25 runs with gaps and UTC equivalents, and runs per day/month.
- **14-day × 24-hour heatmap** of upcoming runs.
- One-click **Unix ⇄ Quartz ⇄ EventBridge** conversions with copy and insert.
- Presets for common data-pipeline schedules.

### 🗺 Workspace schedules
- Scans Python, YAML, Terraform, JSON, Java/Kotlin, JS/TS, shell and crontab files.
- Detects job names (`dag_id`, Terraform resource names, YAML keys).
- KPIs, a **weekday × hour load heatmap** for the next 7 days, a 24-hour run timeline, a breakdown by source, and **collision detection** (3+ jobs in the same minute).
- Click any row to jump to the source line.

## Commands
| Command | Description |
|---|---|
| `Cron Studio: Open Cron Studio` | Expression lab (uses the selection if there is one) |
| `Cron Studio: Show Workspace Schedules` | Scan the workspace and show the load heatmap |
| `Cron Studio: Explain Cron Expression` | Quick notification with the description and next runs |
| `Cron Studio: Insert Cron Expression…` | Pick a preset and insert it |

## Settings
| Setting | Default | Description |
|---|---|---|
| `cronStudio.timeZone` | `UTC` | `UTC`, `local` or an IANA zone for Unix/Quartz previews |
| `cronStudio.codeLens` | `true` | CodeLens above schedules |
| `cronStudio.diagnostics` | `true` | Problems panel entries |
| `cronStudio.maxFiles` | `3000` | Workspace scan limit |

## Samples
[`samples/`](samples/) has an Airflow DAG file, Terraform EventBridge rules, a GitHub Actions workflow and a Kubernetes CronJob for trying the hover, CodeLens and workspace views.

## Privacy
Everything runs locally. Nothing is uploaded.

<!-- common:start -->
## Installation

**From a release (recommended)**

1. Download `cron-schedule-studio-x.y.z.vsix` from the [Releases](https://github.com/Imudaypamu/cron-schedule-studio/releases) page.
2. In VS Code, open the Extensions view → `⋯` menu → **Install from VSIX…** and pick the file.
   Or from a terminal: `code --install-extension cron-schedule-studio-1.0.0.vsix`

**From source**

```bash
git clone https://github.com/Imudaypamu/cron-schedule-studio.git
cd cron-schedule-studio
code .        # then press F5 to launch an Extension Development Host
```

The extension is written in plain JavaScript with **zero runtime dependencies**. There's no `npm install` and no build step.

## Development

| Task | Command |
|---|---|
| Run unit tests | `node test/run.js` (or `npm test`) |
| Debug the extension | Open the folder in VS Code and press **F5** |
| Build a `.vsix` | `npx @vscode/vsce package` |
| Publish to the Marketplace | `npx @vscode/vsce publish` (requires a publisher + PAT) |

Project layout:

```
extension.js      # activation, commands, providers
lib/              # analysis engine (unit-tested, no VS Code dependency) + webview helper
media/            # dashboard UI: app.js, ui.css and charts.js (self-contained SVG charts, no CDN)
samples/          # example inputs to try the extension instantly
test/             # zero-dependency unit tests
```

## Branching model

| Branch | Purpose |
|---|---|
| `main` | Stable, released code. Every commit is tagged and shippable. |
| `develop` | Integration branch. Feature branches merge here first. |
| `release` | Release staging: version bumps, changelog and final QA before merging into `main`. |

Workflow: `feature/*` → `develop` → `release` → `main` (tagged `vX.Y.Z`).

## License

[MIT](LICENSE) · © 2026 Imudaypamu · Source: [github.com/Imudaypamu/cron-schedule-studio](https://github.com/Imudaypamu/cron-schedule-studio)
<!-- common:end -->
