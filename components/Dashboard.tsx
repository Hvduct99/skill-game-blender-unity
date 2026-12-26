"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { BLENDER_HUB_ID, INITIAL_FARMS, INITIAL_LINKS, SCRIPT_FARM_ID, WORKSHOP_ID } from "@/data/farms";
import { findFreeSlot, padRadius, slotToWorld } from "@/lib/layout";
import { useKeys } from "@/lib/useKeys";
import { useOrchestrator } from "@/lib/useOrchestrator";
import { useReferences } from "@/lib/useReferences";
import { EMPTY_ORDER, serializeOrder, type ParsedOrders } from "@/lib/workOrder";
import type { Farm, FarmLink, FarmStatus, NewFarmInput, WorkOrder } from "@/types/farm";
import type { RenderResult, StageId, ToolId } from "@/types/orchestrate";
import type { FocusRequest } from "./scene/CameraRig";
import { ApiKeyFactory } from "./keys/ApiKeyFactory";
import { AddFarmForm } from "./ui/AddFarmForm";
import { CompareViewer } from "./ui/CompareViewer";
import { ControlPanel } from "./ui/ControlPanel";
import { Inspector } from "./ui/Inspector";
import { LogDrawer } from "./ui/LogDrawer";
import { PromptBar, type RunInput } from "./ui/PromptBar";
import { TaskBoard } from "./ui/TaskBoard";

const FarmScene = dynamic(() => import("./scene/FarmScene"), {
  ssr: false,
  loading: () => (
    <p className="grid h-full place-items-center text-sm font-medium text-stone-600">
      Đang dựng nông trại…
    </p>
  ),
});

const ModelViewer = dynamic(() => import("./ui/ModelViewer"), { ssr: false });

type Panel =
  | { kind: "none" }
  | { kind: "farm"; id: string }
  | { kind: "add" }
  | { kind: "tasks" }
  | { kind: "log" };

const REM = 16;

/** Farm sáng đèn khi một giai đoạn chạy. Các công cụ còn lại tìm theo `farm.tool`. */
const farmOfStage = (farm: Farm, stage: StageId) =>
  stage === "script" ? farm.id === SCRIPT_FARM_ID : stage === "detail" ? farm.id === WORKSHOP_ID : farm.tool === stage;

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export function Dashboard({ parsedOrders }: { parsedOrders: ParsedOrders }) {
  const [farms, setFarms] = useState<Farm[]>(INITIAL_FARMS);
  const [links, setLinks] = useState<FarmLink[]>(INITIAL_LINKS);
  const [orders, setOrders] = useState<Record<string, WorkOrder>>(() =>
    Object.fromEntries(
      INITIAL_FARMS.map((f) => [f.id, parsedOrders.byName[f.name] ?? EMPTY_ORDER]),
    ),
  );
  const [panel, setPanel] = useState<Panel>({ kind: "none" });
  const [menuOpen, setMenuOpen] = useState(true);
  const [focus, setFocus] = useState<FocusRequest | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [autoRotate, setAutoRotate] = useState(false);
  const [flowing, setFlowing] = useState(true);
  /** Luôn bắt đầu ở chế độ chạy thử: không gọi AI, không mở chương trình nào. */
  const [dryRun, setDryRun] = useState(true);
  const [promptHeight, setPromptHeight] = useState(7 * REM);
  const [keysOpen, setKeysOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [model, setModel] = useState<RenderResult | null>(null);
  const { status, latest, job, run, stop } = useOrchestrator();
  const keys = useKeys();
  const refs = useReferences();

  const isMobile = useMediaQuery("(max-width: 767px)");
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  useEffect(() => setMenuOpen(!isMobile), [isMobile]);
  useEffect(() => {
    if (reducedMotion) setFlowing(false);
  }, [reducedMotion]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Đang mở một khung nổi thì Esc chỉ đóng khung đó.
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) setPanel({ kind: "none" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unmatched = useMemo(
    () => Object.keys(parsedOrders.byName).filter((n) => !INITIAL_FARMS.some((f) => f.name === n)),
    [parsedOrders],
  );

  // Chừa chỗ cho thanh prompt, nhưng không để nó ép cảnh 3D còn quá nhỏ khi có nhiều ảnh.
  const promptSpace = Math.min(promptHeight, 16 * REM) + REM;
  const insets = useMemo(() => {
    const docked = panel.kind !== "none";
    if (isMobile) {
      return { left: 0, right: 0, bottom: docked ? window.innerHeight * 0.55 : promptSpace };
    }
    return {
      left: menuOpen ? 19 * REM : 0,
      right: docked ? (panel.kind === "tasks" || panel.kind === "log" ? 27 : 23) * REM : 0,
      bottom: promptSpace,
    };
  }, [isMobile, menuOpen, panel.kind, promptSpace]);

  const openFarm = (farm: Farm) => {
    setPanel({ kind: "farm", id: farm.id });
    setFocus((f) => ({
      at: slotToWorld(farm.slot),
      radius: padRadius(farm),
      key: (f?.key ?? 0) + 1,
    }));
    if (isMobile) setMenuOpen(false);
  };

  const selectFarm = (id: string) => {
    const farm = farms.find((f) => f.id === id);
    if (farm) openFarm(farm);
  };

  const addFarm = ({ inputFrom, outputTo, ...rest }: NewFarmInput) => {
    const id = `farm-${Date.now()}`;
    const neighbours = farms.filter((f) => f.id === inputFrom || f.id === outputTo);
    const farm: Farm = { ...rest, id, status: "idle", slot: findFreeSlot(farms, neighbours) };
    const added: FarmLink[] = [];
    if (inputFrom) added.push({ id: `${inputFrom}-${id}`, from: inputFrom, to: id });
    if (outputTo) added.push({ id: `${id}-${outputTo}`, from: id, to: outputTo });
    setFarms([...farms, farm]);
    setLinks([...links, ...added]);
    setOrders({ ...orders, [id]: EMPTY_ORDER });
    openFarm(farm);
  };

  const setFarmStatus = (id: string, next: FarmStatus) =>
    setFarms((all) => all.map((f) => (f.id === id ? { ...f, status: next } : f)));

  const render = ({ mode, prompt, options, provider, downstream }: RunInput) => {
    setPanel({ kind: "log" });
    if (isMobile) setMenuOpen(false);
    if (mode === "keyword") return void run({ tool: "blender", prompt, dryRun, options });
    if (!dryRun) refs.markUsed();
    void run({ prompt, references: refs.references, provider, dryRun, options, downstream });
  };

  // Farm sáng đèn theo giai đoạn đang chạy: Script Farm, Claude Workshop, Blender, rồi CMD hoặc Unity.
  const live = job && !job.dryRun ? job : null;
  const stagesNow = !live
    ? ""
    : live.stages.length
      ? live.stages.map((s) => `${s.id}:${s.status}`).join(" ")
      : live.tool === "blender"
        ? `blender:${live.phase === "done" ? "completed" : live.phase}`
        : "";
  const runKey = live?.startedAt;
  useEffect(() => {
    if (!runKey || !stagesNow) return;
    const stages = stagesNow.split(" ").map((s) => s.split(":") as [StageId, string]);
    setFarms((all) =>
      all.map((farm) => {
        const mine = stages.filter(([id]) => farmOfStage(farm, id)).at(-1);
        // Giai đoạn chưa tới lượt: xoá trạng thái còn lại từ lượt trước.
        const waiting = farm.id === WORKSHOP_ID || farm.id === BLENDER_HUB_ID;
        if (!mine) return waiting && stages[0][0] === "script" && farm.status !== "idle" ? { ...farm, status: "idle" } : farm;
        const next: FarmStatus = mine[1] === "running" ? "running" : mine[1] === "completed" ? "completed" : "idle";
        return farm.status === next ? farm : { ...farm, status: next };
      }),
    );
  }, [runKey, stagesNow]);

  const launchTool = (tool: ToolId) => {
    setPanel({ kind: "log" });
    void run({ tool, prompt: "", dryRun });
  };

  const setOrder = (id: string, order: WorkOrder) => setOrders((o) => ({ ...o, [id]: order }));

  const selected = panel.kind === "farm" ? farms.find((f) => f.id === panel.id) : undefined;
  const tasksLeft = Object.values(orders).reduce(
    (sum, o) => sum + o.tasks.filter((t) => !t.done).length,
    0,
  );
  const rendering =
    live?.phase === "running" &&
    (live.stages.length ? live.stages.at(-1)?.id === "blender" : live.tool === "blender");
  const previewUrl = latest ? `/renders/${latest.name}-preview.jpg` : null;
  const percent = rendering && live ? live.percent : null;
  // Lượt đang xem có ảnh mẫu thì so với ảnh của chính lượt đó, không thì so với ảnh mới nhất.
  const compared = live?.references.length
    ? { references: live.references, result: live.result ?? null }
    : latest?.references?.length
      ? { references: latest.references, result: latest }
      : null;
  const hubScreen = useMemo(() => ({ previewUrl, percent }), [previewUrl, percent]);
  const close = () => setPanel({ kind: "none" });
  const openPanel = (kind: "add" | "tasks" | "log") => {
    setPanel({ kind });
    if (isMobile) setMenuOpen(false);
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[radial-gradient(circle_at_50%_35%,#FFFBF5_0%,#FFF1E0_55%,#FBDDC0_100%)]">
      <div className="absolute inset-0">
        <FarmScene
          farms={farms}
          links={links}
          hubScreen={hubScreen}
          selectedId={selected?.id ?? null}
          focus={focus}
          resetKey={resetKey}
          insets={insets}
          autoRotate={autoRotate}
          flowing={flowing}
          reducedMotion={reducedMotion}
          onSelect={selectFarm}
          onClickEmpty={() => setPanel((p) => (p.kind === "farm" ? { kind: "none" } : p))}
        />
      </div>

      <ControlPanel
        open={menuOpen}
        farms={farms}
        selectedId={selected?.id ?? null}
        tasksLeft={tasksLeft}
        keyCount={keys.keys?.length ?? null}
        autoRotate={autoRotate}
        flowing={flowing}
        onToggleOpen={() => setMenuOpen((o) => !o)}
        onSelect={selectFarm}
        onAdd={() => openPanel("add")}
        onTasks={() => openPanel("tasks")}
        onKeys={() => setKeysOpen(true)}
        onReset={() => {
          if (panel.kind === "farm") close();
          setResetKey((k) => k + 1);
        }}
        onAutoRotate={() => setAutoRotate((v) => !v)}
        onFlow={() => setFlowing((v) => !v)}
      />

      {selected && (
        <Inspector
          farm={selected}
          farms={farms}
          links={links}
          order={orders[selected.id]}
          markdown={serializeOrder(selected, orders[selected.id], farms, links)}
          onClose={close}
          onSelect={selectFarm}
          tool={selected.tool && status ? { id: selected.tool, ...status.tools[selected.tool] } : null}
          dryRun={dryRun}
          busy={job?.phase === "running"}
          onLaunch={launchTool}
          onOpenLog={() => openPanel("log")}
          onStatus={(next) => setFarmStatus(selected.id, next)}
          onOrder={(order) => setOrder(selected.id, order)}
        />
      )}
      <PromptBar
        style={isMobile ? { left: 8, right: 8 } : { left: insets.left + 16, right: insets.right + 16 }}
        job={job}
        status={status}
        keys={keys.keys}
        refs={refs}
        dryRun={dryRun}
        onDryRun={setDryRun}
        onRun={render}
        onStop={stop}
        onOpenLog={() => openPanel("log")}
        onOpenKeys={() => setKeysOpen(true)}
        onHeight={setPromptHeight}
      />

      {panel.kind === "log" && (
        <LogDrawer
          job={job}
          latest={latest}
          onOpenModel={setModel}
          onCompare={compared ? () => setCompareOpen(true) : undefined}
          onClose={close}
        />
      )}
      {keysOpen && <ApiKeyFactory api={keys} onClose={() => setKeysOpen(false)} />}
      {compareOpen && compared && (
        <CompareViewer
          {...compared}
          progress={live?.phase === "running" ? { percent: live.percent, message: live.message } : null}
          onClose={() => setCompareOpen(false)}
        />
      )}
      {model && (
        <ModelViewer name={model.name} title={model.prompt || "Mô hình"} onClose={() => setModel(null)} />
      )}
      {panel.kind === "add" && <AddFarmForm farms={farms} onSubmit={addFarm} onClose={close} />}
      {panel.kind === "tasks" && (
        <TaskBoard
          farms={farms}
          links={links}
          orders={orders}
          preamble={parsedOrders.preamble}
          unmatched={unmatched}
          onOrder={setOrder}
          onClose={close}
        />
      )}
    </main>
  );
}
