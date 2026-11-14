import { useCallback, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Columns2, Maximize2, Minimize2, Plus, Rows2, X } from "lucide-react";
import type { ProjectWithGit } from "@shared/types";
import { Menu } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { tr } from "@/lib/i18n";
import { findGroup, findGroupWith, PANEL_IDS, panelsIn, type Edge, type GroupNode, type LayoutNode, type PanelId } from "@/lib/workspaceLayout";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import { usePluginsStore } from "@/stores/usePluginsStore";
import { PANEL_META, PanelContent } from "./panels";

/** Painel sendo arrastado (o dataTransfer não é legível no dragover). */
let dragging: PanelId | null = null;
const DRAG_TYPE = "application/x-qyrex-panel";

function dragState(panel: PanelId | null) {
  dragging = panel;
  window.dispatchEvent(new CustomEvent("qyrex:workspace-drag", { detail: panel !== null }));
}

function edgeAt(e: React.DragEvent, el: HTMLElement): Edge {
  const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  if (x < 0.22) return "left";
  if (x > 0.78) return "right";
  if (y < 0.22) return "top";
  if (y > 0.78) return "bottom";
  return "center";
}

const EDGE_STYLE: Record<Edge, string> = {
  center: "inset-1",
  left: "inset-y-1 left-1 w-1/2",
  right: "inset-y-1 right-1 w-1/2",
  top: "inset-x-1 top-1 h-1/2",
  bottom: "inset-x-1 bottom-1 h-1/2",
};

interface Ctx {
  project: ProjectWithGit;
  prefix: string;
  maximized: string | null;
  allPanels: PanelId[];
  slot: (panel: PanelId, element: HTMLDivElement | null) => void;
}

function Group({ node, ctx }: { node: GroupNode; ctx: Ctx }) {
  const { activate, close, move, split, toggleMaximize, openPanel } = useWorkspaceStore();
  const pid = ctx.project.id;
  const bodyRef = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<Edge | null>(null);
  const isMax = ctx.maximized === node.id;
  const hiddenByMax = ctx.maximized !== null && !isMax;
  const notesOn = usePluginsStore((s) => s.isActive("notes"));
  // Painel de notas só é oferecido com o plugin ligado.
  const missing = PANEL_IDS.filter((p) => !ctx.allPanels.includes(p) && (p !== "notes" || notesOn));

  const tabId = (panel: PanelId) => `${ctx.prefix}-tab-${panel}`;
  const focusTab = (panel: PanelId) => requestAnimationFrame(() => document.getElementById(tabId(panel))?.focus());
  const closeTab = (panel: PanelId) => {
    const index = node.tabs.indexOf(panel);
    const next = node.tabs[index + 1] ?? node.tabs[index - 1];
    close(pid, panel);
    if (next) focusTab(next);
  };
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, panel: PanelId) => {
    const index = node.tabs.indexOf(panel);
    const next = event.key === "ArrowRight" ? node.tabs[(index + 1) % node.tabs.length]
      : event.key === "ArrowLeft" ? node.tabs[(index + node.tabs.length - 1) % node.tabs.length]
      : event.key === "Home" ? node.tabs[0]
      : event.key === "End" ? node.tabs[node.tabs.length - 1] : null;
    if (next) { event.preventDefault(); activate(pid, node.id, next); focusTab(next); }
    else if (event.key === "Delete") { event.preventDefault(); closeTab(panel); }
  };

  const onDrop = (e: React.DragEvent, edge: Edge) => {
    e.preventDefault();
    e.stopPropagation();
    setDrop(null);
    const panel = (e.dataTransfer.getData(DRAG_TYPE) || dragging) as PanelId | null;
    dragState(null);
    if (panel && (PANEL_IDS as readonly string[]).includes(panel)) { move(pid, panel, node.id, edge); focusTab(panel); }
  };

  return (
    <section
      className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-subtle bg-bg-card/30 shadow-sm transition-[border-color,box-shadow] focus-within:border-accent/30 focus-within:shadow-[0_0_0_1px_rgb(var(--accent)/0.06)]", isMax && "absolute inset-2 z-10 bg-bg", hiddenByMax && "invisible pointer-events-none")}
      aria-label={PANEL_META[node.active].label}
      aria-hidden={hiddenByMax || undefined}
      data-workspace-group={node.id}
    >
      <div
        className="flex h-9 shrink-0 items-center gap-1 border-b border-border-subtle bg-bg-elevated/45 px-1.5"
        onDragOver={(e) => {
          if (!dragging) return;
          e.preventDefault();
          setDrop("center");
        }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}
        onDrop={(e) => onDrop(e, "center")}
      >
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto" role="tablist" aria-label={tr("Painéis do projeto")}>
          {node.tabs.map((t) => {
            const Icon = PANEL_META[t].icon;
            const active = t === node.active;
            return (
              <div key={t} role="presentation" className={cn("group/tab flex h-7 shrink-0 items-center rounded-lg border border-transparent transition-colors", active ? "border-border-subtle bg-bg-card text-text shadow-sm" : "text-text-faint hover:bg-bg-hover/40 hover:text-text")}>
              <button
                type="button"
                id={tabId(t)}
                role="tab"
                aria-selected={active}
                aria-controls={`${ctx.prefix}-panel-${t}`}
                tabIndex={active ? 0 : -1}
                draggable
                onDragStart={(e) => {
                  dragState(t);
                  e.dataTransfer.setData(DRAG_TYPE, t);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => {
                  dragState(null);
                  setDrop(null);
                }}
                onClick={() => activate(pid, node.id, t)}
                onKeyDown={(e) => onTabKey(e, t)}
                onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); closeTab(t); } }}
                className="flex h-full cursor-grab select-none items-center gap-1.5 rounded-lg px-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60 active:cursor-grabbing"
                title={tr("Arraste para mover ou dividir")}
              >
                <Icon size={12} className={active ? "text-accent" : ""} />
                {PANEL_META[t].label}
              </button>
                <button
                  type="button"
                  tabIndex={active ? 0 : -1}
                  onClick={() => closeTab(t)}
                  className="mr-1 rounded p-0.5 text-text-faint opacity-0 outline-none transition-opacity hover:bg-bg-hover hover:text-text focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent/60 group-hover/tab:opacity-100"
                  aria-label={tr("Fechar {name}", { name: PANEL_META[t].label })}
                >
                  <X size={10} />
                </button>
              </div>
            );
          })}
        </div>
        {missing.length > 0 && (
          <Menu
            label={tr("Adicionar painel")}
            trigger={<Plus size={13} />}
            items={missing.map((p) => ({ label: PANEL_META[p].label, icon: PANEL_META[p].icon, onSelect: () => openPanel(pid, p, node.id) }))}
          />
        )}
        {node.tabs.length > 1 && (
          <>
            <button onClick={() => split(pid, node.id, "row")} className="rounded-md p-1 text-text-faint hover:bg-bg-hover hover:text-text" aria-label={tr("Dividir para o lado")} title={tr("Dividir para o lado")}>
              <Columns2 size={13} />
            </button>
            <button onClick={() => split(pid, node.id, "col")} className="rounded-md p-1 text-text-faint hover:bg-bg-hover hover:text-text" aria-label={tr("Dividir para baixo")} title={tr("Dividir para baixo")}>
              <Rows2 size={13} />
            </button>
          </>
        )}
        <button
          onClick={() => toggleMaximize(pid, node.id)}
          className="rounded-md p-1 text-text-faint hover:bg-bg-hover hover:text-text"
          aria-label={isMax ? tr("Restaurar") : tr("Maximizar")}
          title={isMax ? tr("Restaurar") : tr("Maximizar")}
        >
          {isMax ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
      </div>
      <div
        ref={bodyRef}
        className="relative min-h-0 flex-1"
        onDragOver={(e) => {
          if (!dragging || !bodyRef.current) return;
          e.preventDefault();
          setDrop(edgeAt(e, bodyRef.current));
        }}
        onDragLeave={(e) => {
          if (!bodyRef.current?.contains(e.relatedTarget as Node)) setDrop(null);
        }}
        onDrop={(e) => bodyRef.current && onDrop(e, edgeAt(e, bodyRef.current))}
      >
        {/* Slots de apresentação; os portais ficam no hospedeiro estável do projeto. */}
        {node.tabs.map((t) => (
          <div key={t} ref={(element) => ctx.slot(t, element)} data-panel-slot={t} className={cn("absolute inset-0 min-h-0 min-w-0", t === node.active ? "block" : "hidden")} />
        ))}
        {drop && <div aria-hidden className={cn("pointer-events-none absolute z-20 rounded-lg border-2 border-accent/70 bg-accent/10 shadow-[inset_0_0_24px_rgb(var(--accent)/0.08)]", EDGE_STYLE[drop])} />}
      </div>
    </section>
  );
}

function Split({ node, ctx }: { node: Extract<LayoutNode, { kind: "split" }>; ctx: Ctx }) {
  const resize = useWorkspaceStore((s) => s.resize);
  const boxRef = useRef<HTMLDivElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const [live, setLive] = useState<number[] | null>(null);
  const sizes = live ?? node.sizes;
  const row = node.dir === "row";

  useLayoutEffect(() => () => stopDrag.current?.(), []);

  const startDrag = (index: number, e: React.PointerEvent) => {
    const box = boxRef.current;
    if (!box) return;
    e.preventDefault();
    stopDrag.current?.();
    const total = row ? box.clientWidth : box.clientHeight;
    if (!total) return;
    const start = row ? e.clientX : e.clientY;
    const initial = [...node.sizes];
    const pair = initial[index] + initial[index + 1];
    const minimum = Math.min(0.08, pair / 2);
    let current = initial;
    let stopped = false;
    const onMove = (ev: PointerEvent) => {
      const delta = ((row ? ev.clientX : ev.clientY) - start) / total;
      const a = Math.max(minimum, Math.min(pair - minimum, initial[index] + delta));
      current = initial.map((s, i) => i === index ? a : i === index + 1 ? pair - a : s);
      setLive(current);
    };
    const finish = (commit: boolean, render = true) => {
      if (stopped) return;
      stopped = true;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("blur", onCancel);
      document.body.style.cursor = "";
      stopDrag.current = null;
      if (render) setLive(null);
      if (commit) resize(ctx.project.id, node.id, current);
      window.dispatchEvent(new CustomEvent("qyrex:workspace-drag", { detail: false }));
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    stopDrag.current = () => finish(false, false);
    document.body.style.cursor = row ? "col-resize" : "row-resize";
    window.dispatchEvent(new CustomEvent("qyrex:workspace-drag", { detail: true }));
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("blur", onCancel);
  };

  return (
    <div ref={boxRef} className={cn("flex min-h-0 min-w-0 flex-1", row ? "flex-row" : "flex-col")}>
      {node.children.map((child, i) => (
        <div key={child.id} className="contents">
          <div className="flex min-h-0 min-w-0" style={{ flex: `${sizes[i]} 1 0px` } as CSSProperties}>
            <Node node={child} ctx={ctx} />
          </div>
          {i < node.children.length - 1 && (
            <div
              role="separator"
              aria-orientation={row ? "vertical" : "horizontal"}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(sizes[i] / (sizes[i] + sizes[i + 1]) * 100)}
              tabIndex={0}
              onPointerDown={(e) => startDrag(i, e)}
              onKeyDown={(e) => {
                const step = e.key === (row ? "ArrowRight" : "ArrowDown") ? 0.03 : e.key === (row ? "ArrowLeft" : "ArrowUp") ? -0.03 : 0;
                if (!step) return;
                e.preventDefault();
                const next = [...node.sizes];
                next[i] += step;
                next[i + 1] -= step;
                if (next[i] > 0.08 && next[i + 1] > 0.08) resize(ctx.project.id, node.id, next);
              }}
              className={cn("group/sep relative shrink-0 rounded-full outline-none focus-visible:bg-accent/10", row ? "w-2 cursor-col-resize" : "h-2 cursor-row-resize")}
              aria-label={tr("Redimensionar")}
            >
              <span className={cn("absolute rounded-full bg-transparent transition-colors group-hover/sep:bg-accent/60 group-focus-visible/sep:bg-accent", row ? "inset-y-2 left-1/2 w-0.5 -translate-x-1/2" : "inset-x-2 top-1/2 h-0.5 -translate-y-1/2")} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Node({ node, ctx }: { node: LayoutNode; ctx: Ctx }) {
  return node.kind === "group" ? <Group node={node} ctx={ctx} /> : <Split node={node} ctx={ctx} />;
}

export function WorkspaceLayout({ layout, project, visible }: { layout: LayoutNode; project: ProjectWithGit; visible: boolean }) {
  const prefix = useId();
  const maximized = useWorkspaceStore((s) => s.maximized[project.id] ?? null);
  const validMaximized = maximized && findGroup(layout, maximized) ? maximized : null;
  const hosts = useRef(new Map<PanelId, HTMLDivElement>());
  const slots = useRef(new Map<PanelId, HTMLDivElement>());
  const slot = useCallback((panel: PanelId, element: HTMLDivElement | null) => {
    if (element) slots.current.set(panel, element);
    else slots.current.delete(panel);
  }, []);
  const allPanels = panelsIn(layout);
  const ctx: Ctx = { project, prefix, maximized: validMaximized, allPanels, slot };

  // O destino de cada portal é estável. Só o hospedeiro DOM muda de slot:
  // reorganizar o layout não desmonta painéis que continuam abertos.
  const portals = allPanels.map((panel) => {
    let host = hosts.current.get(panel);
    if (!host) {
      host = document.createElement("div");
      host.className = "relative h-full w-full min-h-0 min-w-0 overflow-hidden outline-none";
      host.dataset.workspacePanel = panel;
      host.setAttribute("role", "tabpanel");
      hosts.current.set(panel, host);
    }
    host.id = `${prefix}-panel-${panel}`;
    host.setAttribute("aria-labelledby", `${prefix}-tab-${panel}`);
    const group = findGroupWith(layout, panel);
    const shown = visible && group?.active === panel && (!validMaximized || validMaximized === group.id);
    host.inert = !shown;
    return createPortal(<PanelContent panel={panel} project={project} visible={shown} />, host, panel);
  });

  useLayoutEffect(() => {
    let relocated = false;
    for (const [panel, host] of hosts.current) {
      if (!allPanels.includes(panel)) { host.remove(); hosts.current.delete(panel); continue; }
      const target = slots.current.get(panel);
      if (target && host.parentElement !== target) {
        if (panel === "preview" && visible) void window.workspace.preview.setBounds(null);
        target.appendChild(host);
        relocated = true;
      }
    }
    if (relocated) window.dispatchEvent(new CustomEvent("qyrex:workspace-layout"));
  });
  useLayoutEffect(() => () => {
    for (const host of hosts.current.values()) host.remove();
    // Não limpar o mapa: o remount de efeitos do StrictMode reutiliza os hosts.
  }, []);
  return (
    <div className="relative flex min-h-0 flex-1 p-2" data-workspace-project={project.id}>
      <Node node={layout} ctx={ctx} />
      {portals}
    </div>
  );
}
