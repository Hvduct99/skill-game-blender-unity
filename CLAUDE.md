# CLAUDE.md

"Read the project" = read this file only. Open other files when a task needs them. Update this file when architecture or status changes.

## 1. Overview
- Local 3D isometric "farm" dashboard for an AI agent system. A prompt plus reference images goes through two AI stages (script, then exact parameters), then Blender on this PC renders it with Cycles and the web scene shows the result.
- Next.js `14.2.35` (App Router), React `18.3.1`, TypeScript `5.7.2`, Tailwind CSS `3.4.10`, three `0.169.0`, `@react-three/fiber` `8.18.0`, `@react-three/drei` `9.122.0`, `lucide-react` `0.469.0`, `@anthropic-ai/sdk` `1.25.0`, `zod` `4.6.7`. All versions pinned exactly in `package.json`.
- Blender 4.2+ via `bpy` (tested on 4.5.18 and 5.2.6). UI text and code comments are Vietnamese.

## 2. Commands (Windows, from project root)
- `npm.cmd install` | `npm.cmd run dev` (http://localhost:3000) | `npm.cmd run typecheck` | `npm.cmd run build` then `npm.cmd run start`. Plain `npm` fails in PowerShell here: the execution policy blocks `npm.ps1`.
- Never build while the dev server is running: both write `.next` and the dev server breaks.
- Script directly (PowerShell): `& "<blender.exe>" --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/blender_optimize_render.py -- --prompt "cốc gốm đỏ" --output public/renders/render-1.png`
- Script flags: `--script-json --refs-json --output-dir --input --preset fast|balanced|photoreal --res 1080p|2k|4k --samples --[no-]denoise --[no-]draco --device auto|optix|cuda|hip|cpu --hdri --max-texture`
- Env: `BLENDER_PATH` overrides `blender.path`; `KEY_STORE_PATH` moves the key store; `GEMINI_BASE_URL`, `OPENAI_BASE_URL`, `DEEPSEEK_BASE_URL`, `GROK_BASE_URL`, `CLAUDE_BASE_URL` point a provider at a proxy or mock. No test suite or ESLint config exists. Git remote: `origin` = https://github.com/Hvduct99/skill-game-blender-unity (public), branch `main`.

## 3. Architecture map
**App**
- `app/page.tsx` — reads `GIAO_VIEC.md` on every request, renders `Dashboard`
- `app/layout.tsx`, `app/globals.css` — font, metadata; shared classes `.glass .btn-primary .btn-soft .icon-btn .field .label`
- `app/api/pipeline/run/route.ts` — `POST` the 2-stage AI pipeline, streams NDJSON
- `app/api/orchestrate/route.ts` — `GET` tool status + latest render; `POST` runs one tool (keyword mode), streams NDJSON
- `app/api/keys/route.ts` — list (masked), add, test, edit, delete keys. `app/api/upload-ref/route.ts` — add, delete reference images
- `app/renders/[file]/route.ts`, `app/uploads/refs/[file]/route.ts` — serve files created after build (`next start` does not serve new `public/` files)

**State and logic**
- `components/Dashboard.tsx` — owns all client state (farms, links, orders, panel, dry run); `addFarm`, `render`, `launchTool`, `farmOfStage`
- `lib/useOrchestrator.ts` — client hook for both routes: `run`, `stop`, `job`, `latest`, `status`. `lib/useKeys.ts`, `lib/useReferences.ts` (shrinks images to 2048 px)
- `lib/providers.ts` — `PROVIDERS` (models, key links), `ROLES`, `chainFor` (fallback order). `lib/pipelineSchemas.ts` — `renderScriptSchema`, `executionPlanSchema`
- `lib/server/llm.ts` — `askWithFallback`, `testKey`. `lib/server/prompts.ts` — `PLANNER_SYSTEM`, `EXECUTOR_SYSTEM`
- `lib/server/keyStore.ts` — encrypted key store. `lib/server/uploads.ts` — image checks. `lib/server/guard.ts` — `isLocal`, `SetupError`
- `lib/server/runner.ts` — job lock, `parseOptions`, `eventStream`, `runCommand` (spawn, stop, progress), shared by both routes
- `lib/server/commands.ts` — `buildCommand`, `scriptFilesFor`, `toolStatuses`, `formatCommand`
- `lib/server/renders.ts` — `RENDER_DIR`, `latestResult`, `readResult`
- `lib/layout.ts` — grid: `CELL`, `padRadius`, `slotToWorld`, `findFreeSlot`, `getBounds`
- `lib/curves.ts` — `pipeCurve`, `pathCurve` (CatmullRom). `lib/scatter.ts` — `buildScenery` (trees, rocks, fences...)
- `lib/labels.ts` — `labelLayout.place`, keeps floating labels from overlapping
- `lib/workOrder.ts` — `parseWorkOrders`, `serializeOrder`, `serializeAll` (parse then serialize must be identical)
- `config/localTools.ts` — machine paths for every tool; `findBlender`
- `data/farms.ts` — `INITIAL_FARMS`, `INITIAL_LINKS`, `ACCENTS`, `BUILDINGS`, `STATUSES`, `BLENDER_HUB_ID`
- `types/farm.ts`, `types/orchestrate.ts` — shared types; `OrchestrateEvent` is the stream contract

**3D scene (`components/scene/`)**
- `FarmScene.tsx` — Canvas, lights, composition. `CameraRig.tsx` — orbit limits, focus/reset moves, panel-aware view offset
- `FarmNode.tsx` — one farm: building, pad, label, tooltip, click. `Pipe.tsx` — animated data pipe
- `Studio.tsx` — Blender Photoreal Hub with the live render screen. `ToolBuildings.tsx` — `Assembly` (Unity), `Cottage` (Claude), `Terminal` (CMD)
- `Buildings.tsx` — `Building` switch, `LABEL_HEIGHT`, generic Silo/Barn/Factory/Greenhouse/Hub. `parts.tsx` — shared primitives
- `Environment.tsx` — island, instanced scenery, clouds

**UI (`components/ui/`)**
- `PromptBar.tsx` — mode (AI / keyword), prompt, images, presets, options, dry-run toggle, Run/Stop. `ReferenceTray.tsx` — image role and note
- `LogDrawer.tsx` — stages, command, progress, latest image. `ScriptView.tsx` — script and final parameters. `CompareViewer.tsx` — reference vs render
- `../keys/ApiKeyFactory.tsx` — key dialog
- `ModelViewer.tsx` — `.glb` dialog (decoder in `public/draco/`). `ControlPanel.tsx` — left panel. `Inspector.tsx` — selected farm
- `AddFarmForm.tsx`, `TaskBoard.tsx`, `WorkOrderEditor.tsx`, `Dock.tsx` (right panel shell), `StatusBadge.tsx`, `CopyButton.tsx`

**Other**
- `scripts/blender_optimize_render.py` — full Blender pipeline; entry `run`; AI plans go through `build_from_plan`, `plan_shape`, `plan_material`, `light_from_plan`; keywords `SUBJECTS COLORS FINISHES MOODS`; builders `build_*`
- `GIAO_VIEC.md` — work orders, one `##` section per farm; heading must equal the farm `name`

## 4. Core flows and contracts
**Scene**
- Nodes: `Script Farm` → `Claude Workshop` → `Blender Photoreal Hub` (slot `[0,0]`, center) → `CMD / Optimizer` → `Unity Factory`. Each `Farm` has `input`, `output`, `status` (idle/running/completed), optional `tool`.
- Theme: red `#DC2626`/`#EF4444`, orange `#F97316`/`#EA580C` (`ACCENTS`) on a warm light background with a sage island.

**AI pipeline (default when a key exists)**
- `POST /api/pipeline/run` `{prompt, references, options, provider, downstream, dryRun}` → stage `script` (`RenderScript`) → stage `detail` (`ExecutionPlan`, Claude first) → writes `render-<ts>-script.json` and `-refs.json` → Blender → optional tools. `Dashboard.tsx` maps each stage to a farm status.
- Key order: matching role → `fallback` → any other key. Any failure or bad JSON moves to the next key. Claude uses the official SDK with `fallbacks: "default"`; the others use Chat Completions.
- The AI never sends Python: Blender runs only the shapes and materials the script knows, and the script clamps every number.
- Keys: encrypted with Windows DPAPI in `%LOCALAPPDATA%\nong-trai-agent\keys.dpapi`. Images: `public/uploads/refs/`, max 6, 5 MB each, sent to both AI stages.

**Keyword mode**
- `PromptBar` → `useOrchestrator.run` → `POST /api/orchestrate` `{tool, prompt, dryRun, options}` → `buildCommand` (reads `config/localTools.ts`) → `spawn` with `shell: false` → script.
- Script prints JSON lines `{stage, percent, status, message, renderPath, glbPath}`; the server maps them to events `command | stage | script | plan | progress | log | done | error`.
- Tools: `blender` (waits, streams); `unity`, `claudeDesktop` (detached launch); `cmd` (fixed args, ignores the prompt); `mcpCli` (API only, off until `mcpCli.path` is set).
- One non-detached job at a time across both routes (`globalThis.jobRunning`), otherwise 409. Stop or page close kills Blender, except in window mode.
- Unknown subject → sample ball with `understood.recognized = false`.
- Presets: fast 1080p/128, balanced 2K/256, photoreal 4K/512 samples. Defined in both `PromptBar.tsx` and the script: change both.

**Dry run** (there is no `DRY_RUN` constant)
- API: dry unless the body has `dryRun: false`. UI: `dryRun` in `Dashboard.tsx` always starts ON. A dry run calls no AI and opens nothing.

**Output**
- `public/renders/render-<timestamp>` + `.png` (16-bit RGBA), `-preview.jpg`, `.glb`, `.blend`, `.json` (written last = set is complete). Git-ignored.

## 5. Hard constraints
- Keep `tailwindcss` at `3.4.10` and all other versions pinned.
- Keep `dryRun = true` as the default in the API and the UI. Do not launch real programs unless the user asks.
- Never return, log or commit a raw API key: only `toProfile` output leaves the server. Keep the schemas free of optional and nullable fields (strict modes reject them).
- Never pass prompt text through a shell or into `cmd` args; keep `shell: false` and the `isLocal` Host/Origin check.
- `<Html>` labels must not overlap: keep `calculatePosition={placeLabel}` in `FarmNode.tsx`.
- Keep the Run and Stop buttons' distinct `key`s in `PromptBar.tsx`, or Stop resubmits the form.
- Do not import `three` (or `lib/curves.ts`) from `Dashboard.tsx` or `components/ui/`, except the lazy `ModelViewer.tsx`: it bloats first load.
- The script must run on Blender 4.2 to 5.x: feature-detect API differences (sky type, `render_stats`), do not hard-code.
- Farm names must be unique (the `.md` is matched by name). Keep the red/orange theme and Vietnamese UI.

## 6. Status and next steps
**[DONE]**
- 3D scene, add-farm form, inspector, work orders with copy/download, mobile layout.
- Blender pipeline: GPU Cycles, OIDN, AgX, lighting, texture fixes, Draco `.glb`; 7 subjects (cup, bottle, house, tree, robot, crystal, ball); file input.
- Key store with fallback, reference images, 2-stage pipeline, live reference vs render comparison.
- Orchestrator with streaming, stop, dry run and window mode, verified end to end with a temporary portable Blender (RTX 3060, 4K/512 = 159 s).

**[TODO]**, in order
1. Blender is not installed on this PC (as of 2026-12-25). Install 5.2 LTS or set `blender.path` → `config/localTools.ts`.
2. AI stages were tested only against a mock server. Try real keys, check that each provider accepts the schemas, then tune the prompts → `lib/server/llm.ts`, `lib/server/prompts.ts`.
3. Set `unity.projectPath` → `config/localTools.ts`. Real launches of Unity and Claude Desktop are untested.
4. Added farms and work-order edits are lost on reload; no persistence yet → `components/Dashboard.tsx`, `lib/workOrder.ts`.
5. More subjects → `SUBJECTS`, `BUILDERS` and a new `build_*` in the script, plus the names in `LogDrawer.tsx` and the hint in `PromptBar.tsx`.
