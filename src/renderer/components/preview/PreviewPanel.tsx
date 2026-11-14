import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bug,
  Copy,
  ExternalLink,
  Globe,
  Monitor,
  Play,
  RefreshCw,
  RotateCw,
  Smartphone,
  Tablet,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from "lucide-react";
import type { PreviewConsoleEntry, PreviewState, RunnerProcess } from "@shared/types";
import { Button } from "@/components/ui/Button";
import { Badge, EmptyState, ProjectIcon } from "@/components/ui/primitives";
import { attempt } from "@/lib/api";
import { cn } from "@/lib/cn";
import { tr, trn } from "@/lib/i18n";
import { createPreviewPreferencesStore, createPreviewStageOwnership, localPreviewUrl, PREVIEW_ZOOMS, previewPreferencesKey, type PreviewDevice, type PreviewPreferences, type PreviewZoom } from "@/lib/previewPreferences";
import { useProjectsStore } from "@/stores/useProjectsStore";
import { useRunnerStore } from "@/stores/useRunnerStore";
import { toast, useUIStore } from "@/stores/useUIStore";

const DEVICE_SIZE: Record<Exclude<PreviewDevice, "auto" | "custom">, [number, number]> = {
  desktop: [1440, 900],
  tablet: [820, 1180],
  phone: [390, 844],
};
const stageOwnership = createPreviewStageOwnership();
const preferencesStore = createPreviewPreferencesStore();
let sessionScope: string | null = null;
let openSequence = 0;
let pendingOpen: number | null = null;
const scopeListeners = new Set<() => void>();
const subscribeScope = (listener: () => void) => { scopeListeners.add(listener); return () => { scopeListeners.delete(listener); }; };
const getSessionScope = () => sessionScope;
function claimSessionScope(scope: string | null) {
  if (sessionScope === scope) return;
  sessionScope = scope;
  scopeListeners.forEach((listener) => listener());
}

/** Algum diálogo, menu, drawer ou a paleta está aberto: a view nativa ficaria por cima dele. */
const overlayOpen = () => Boolean(document.querySelector('[role="dialog"], [data-overlay]'));

/**
 * Área nativa do preview: mede onde o "palco" está na janela e manda o main
 * desenhar a página ali. Some (null) quando a área some, a aba esconde ou um overlay abre.
 */
function PreviewStage({ visible, size, zoom }: { visible: boolean; size: [number, number] | null; zoom: PreviewZoom }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const refreshRef = useRef<(() => void) | null>(null);
  const draggingRef = useRef(false);
  const [stage, setStage] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("qyrex:workspace-layout", measure);
    measure();
    return () => { ro.disconnect(); window.removeEventListener("qyrex:workspace-layout", measure); };
  }, []);

  // Escala do aparelho para caber no palco; o zoom da página compensa para manter a largura lógica.
  const { frameW, frameH, factor } = useMemo(() => {
    const userZoom = zoom === "fit" ? null : Number(zoom);
    if (!size) return { frameW: stage.w, frameH: stage.h, factor: userZoom ?? 1 };
    const fit = Math.min(1, (stage.w - 24) / size[0], (stage.h - 24) / size[1]);
    const scale = Math.max(0.1, userZoom === null ? fit : Math.min(userZoom, fit));
    return { frameW: Math.round(size[0] * scale), frameH: Math.round(size[1] * scale), factor: scale };
  }, [size, stage, zoom]);
  const factorRef = useRef(factor);
  factorRef.current = factor;

  // Apenas o palco visível posiciona a view compartilhada; um cleanup antigo não pode esconder o novo.
  useEffect(() => {
    if (!visible) return;
    const token = Symbol("preview-stage");
    stageOwnership.claim(token);
    let last = "";
    let lastZoom: number | null = null;
    let timer = 0;
    let frameRequest = 0;
    const tick = () => {
      window.clearTimeout(timer);
      if (!stageOwnership.owns(token)) return;
      const frame = frameRef.current;
      let bounds: { x: number; y: number; width: number; height: number } | null = null;
      if (frame && !draggingRef.current && document.visibilityState === "visible" && !overlayOpen()) {
        const r = frame.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) bounds = { x: r.left, y: r.top, width: r.width, height: r.height };
      }
      const key = JSON.stringify(bounds);
      if (key !== last) {
        last = key;
        void window.workspace.preview.setBounds(bounds);
      }
      if (bounds && lastZoom !== factorRef.current) {
        lastZoom = factorRef.current;
        void window.workspace.preview.setZoom(lastZoom);
      }
      timer = window.setTimeout(tick, 120);
    };
    const relocated = () => {
      // Workspace oculta a view antes de mover o host, mesmo quando o slot novo
      // termina nas mesmas coordenadas. Reenvie os bounds para torná-la visível.
      last = "";
      tick();
      window.cancelAnimationFrame(frameRequest);
      frameRequest = window.requestAnimationFrame(tick);
    };
    const onDrag = (event: Event) => { draggingRef.current = Boolean((event as CustomEvent<boolean>).detail); tick(); };
    refreshRef.current = tick;
    window.addEventListener("qyrex:workspace-layout", relocated);
    window.addEventListener("qyrex:workspace-drag", onDrag);
    document.addEventListener("visibilitychange", tick);
    tick();
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frameRequest);
      window.removeEventListener("qyrex:workspace-layout", relocated);
      window.removeEventListener("qyrex:workspace-drag", onDrag);
      document.removeEventListener("visibilitychange", tick);
      refreshRef.current = null;
      draggingRef.current = false;
      if (stageOwnership.release(token)) void window.workspace.preview.setBounds(null);
    };
  }, [visible]);

  useEffect(() => { refreshRef.current?.(); }, [factor, frameW, frameH]);

  return (
    <div ref={stageRef} className={cn("relative flex min-h-0 flex-1 items-center justify-center overflow-hidden", size && "bg-[repeating-conic-gradient(rgb(var(--bg-hover))_0_25%,transparent_0_50%)] bg-[length:16px_16px]")}>
      <div
        ref={frameRef}
        style={{ width: frameW, height: frameH }}
        className={cn("bg-white", size && "rounded-md shadow-pop ring-1 ring-border")}
        data-preview-frame
      />
    </div>
  );
}

function ConsoleView({ entries, onClear }: { entries: PreviewConsoleEntry[]; onClear: () => void }) {
  const tone = { error: "text-danger", warning: "text-warning", info: "text-text-muted", debug: "text-text-faint" } as const;
  return (
    <div className="flex h-44 shrink-0 flex-col border-t border-border-subtle bg-bg-elevated">
      <div className="flex items-center justify-between px-3 py-1 text-[11px] text-text-faint">
        <span>{tr("Console da página")}</span>
        <Button size="icon-sm" variant="ghost" onClick={onClear} title={tr("Limpar")} aria-label={tr("Limpar")}>
          <Trash2 size={11} />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 font-mono text-[11.5px]">
        {entries.length === 0 ? (
          <p className="text-text-faint">{tr("Nada no console ainda.")}</p>
        ) : (
          entries.map((e, i) => (
            <div key={i} className={cn("flex gap-2 border-b border-border-subtle/50 py-0.5", tone[e.level])}>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-all">{e.message}</span>
              {e.source && <span className="max-w-[40%] shrink-0 truncate text-text-faint">{e.source.split("/").pop()}</span>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Escolhe um servidor do runner (ou um script para subir) quando nada está aberto. */
function StartPicker({ servers, onOpen, projectId, lastUrl }: { servers: RunnerProcess[]; onOpen: (url: string) => void; projectId?: string | null; lastUrl: string | null }) {
  const projects = useProjectsStore((s) => s.projects);
  const { runScript } = useRunnerStore();
  const [scripts, setScripts] = useState<{ pm: string; list: { name: string; command: string }[] } | null>(null);
  const active = projects.filter((p) => !p.archivedAt);
  const [pid, setPid] = useState(projectId ?? active[0]?.id ?? "");

  useEffect(() => {
    if (!pid) return;
    void attempt(window.workspace.runner.scripts(pid)).then((s) =>
      setScripts(s ? { pm: s.packageManager, list: s.scripts.filter((x) => /^(dev|start|serve|preview|watch)(:|$)/.test(x.name)) } : null)
    );
  }, [pid]);

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4">
        <EmptyState mascot title={tr("Nenhuma página aberta")} description={tr("Abra um servidor que já está rodando ou suba o servidor de dev de um projeto.")} className="py-2" />
        {lastUrl && (
          <div className="flex items-center gap-3 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-text">{projectId ? tr("Última página deste projeto") : tr("Última página")}</p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-text-muted" title={lastUrl}>{lastUrl}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => onOpen(lastUrl)}><RotateCw size={12} />{tr("Reabrir")}</Button>
          </div>
        )}
        {servers.length > 0 && (
          <div>
            <p className="section-title mb-1.5">{tr("Servidores rodando")}</p>
            {servers.flatMap((s) =>
              s.urls.map((u) => (
                <button key={s.id + u} onClick={() => onOpen(u)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-bg-hover">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" />
                  <span className="text-sm text-text">{s.projectName}</span>
                  <span className="font-mono text-xs text-text-faint">{s.script ?? s.command}</span>
                  <span className="ml-auto font-mono text-xs text-accent">{u.replace(/^https?:\/\//, "")}</span>
                </button>
              ))
            )}
          </div>
        )}
        {active.length > 0 && (
          <div>
            <p className="section-title mb-1.5">{tr("Subir o servidor de dev")}</p>
            <select className="input mb-1.5" value={pid} onChange={(e) => setPid(e.target.value)} aria-label={tr("Projeto")}>
              {active.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {scripts?.list.length === 0 && <p className="text-xs text-text-faint">{tr("Este projeto não tem script dev, start, serve ou preview.")}</p>}
            {scripts?.list.map((s) => (
              <button
                key={s.name}
                onClick={() => void runScript(pid, s.name, s.command, scripts.pm)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-bg-hover"
              >
                <Play size={12} className="text-accent" />
                <span className="font-mono text-xs text-text">{s.name}</span>
                <span className="truncate font-mono text-[11px] text-text-faint">{s.command}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Preview web completo: barra de navegação, aparelhos (desktop/tablet/celular/personalizado),
 * zoom, console da página e atalho para a saída do servidor no runner.
 * `visible`: o painel está na tela (páginas escondidas não desenham a view nativa).
 */
export function PreviewPanel({ visible, projectId, compact = false }: { visible: boolean; projectId?: string | null; compact?: boolean }) {
  const [state, setState] = useState<PreviewState | null>(null);
  const [consoleEntries, setConsoleEntries] = useState<PreviewConsoleEntry[]>([]);
  const [showConsole, setShowConsole] = useState(false);
  const scope = previewPreferencesKey(projectId);
  const activeScope = useSyncExternalStore(subscribeScope, getSessionScope);
  const getPreferences = useCallback(() => preferencesStore.get(projectId), [projectId]);
  const prefs = useSyncExternalStore(preferencesStore.subscribe, getPreferences);
  // A view nativa é única: outro projeto oferece Reabrir, sem navegar ao trocar de aba.
  const displayState = !projectId || activeScope === scope ? state : null;
  const [address, setAddress] = useState("");
  const { processes, init, select } = useRunnerStore();
  const navigate = useUIStore((s) => s.navigate);
  const { loaded, load } = useProjectsStore();

  const setPrefs = useCallback((patch: Partial<PreviewPreferences>) => {
    preferencesStore.update(projectId, patch);
  }, [projectId]);

  useEffect(() => {
    init();
    if (!loaded) void load();
    let alive = true;
    let receivedState = false;
    void attempt(window.workspace.preview.state()).then((s) => { if (alive && !receivedState && s) setState(s); });
    void attempt(window.workspace.preview.console()).then((c) => c && setConsoleEntries(c));
    const offState = window.workspace.preview.onState((next) => {
      receivedState = true;
      if (!next.open) claimSessionScope(null);
      setState(next);
    });
    const offConsole = window.workspace.preview.onConsole((e) => setConsoleEntries((list) => [...list.slice(-299), e]));
    return () => {
      alive = false;
      offState();
      offConsole();
    };
  }, [init, load, loaded]);

  useEffect(() => {
    setAddress(displayState?.url ?? prefs.lastUrl ?? "");
  }, [displayState?.url, prefs.lastUrl, scope]);

  // Inclui navegação interna/redirect local somente no contexto que abriu a sessão.
  useEffect(() => {
    if (!visible || activeScope !== scope || pendingOpen !== null) return;
    const url = localPreviewUrl(displayState?.url);
    if (url && url !== prefs.lastUrl) setPrefs({ lastUrl: url });
  }, [visible, activeScope, scope, displayState?.url, prefs.lastUrl, setPrefs]);

  const servers = processes.filter((p) => p.status === "running" && p.urls.length > 0 && (!projectId || p.projectId === projectId));
  // O servidor do runner que serve a página aberta (para logs e status).
  const server = displayState?.url ? processes.find((p) => p.urls.some((u) => displayState.url!.startsWith(u.replace(/\/$/, "")))) : undefined;
  const entries = displayState?.open ? consoleEntries : [];
  const errors = entries.filter((e) => e.level === "error").length;

  const open = async (url: string) => {
    const target = localPreviewUrl(/^https?:\/\//i.test(url) ? url : `http://${url}`);
    if (!target) {
      toast.error(tr("O preview só abre endereços locais (localhost)."));
      return;
    }
    const previousScope = getSessionScope();
    const request = ++openSequence;
    pendingOpen = request;
    claimSessionScope(scope);
    setConsoleEntries([]);
    const s = await attempt(window.workspace.preview.open(target));
    if (request !== openSequence) return;
    pendingOpen = null;
    if (s) {
      setState(s);
      setPrefs({ lastUrl: localPreviewUrl(s.url) ?? target });
    } else claimSessionScope(previousScope);
  };

  const size: [number, number] | null =
    prefs.device === "auto" ? null : prefs.device === "custom" ? prefs.custom : DEVICE_SIZE[prefs.device];
  const finalSize = size && prefs.rotated ? ([size[1], size[0]] as [number, number]) : size;

  const copy = async () => {
    if (!displayState?.url) return;
    try {
      await navigator.clipboard.writeText(displayState.url);
      toast.success(tr("Endereço copiado"));
    } catch {
      toast.error(tr("Não foi possível copiar."));
    }
  };

  const deviceBtn = (d: PreviewDevice, Icon: typeof Monitor, label: string) => (
    <Button size="icon-sm" variant="ghost" className={cn(prefs.device === d && "bg-bg-hover text-accent")} onClick={() => setPrefs({ device: d })} title={label} aria-label={label} aria-pressed={prefs.device === d}>
      <Icon size={13} />
    </Button>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-border-subtle px-2 py-1.5">
        <Button size="icon-sm" variant="ghost" disabled={!displayState?.canGoBack} onClick={() => void attempt(window.workspace.preview.back())} aria-label={tr("Voltar")} title={tr("Voltar")}>
          <ArrowLeft size={13} />
        </Button>
        <Button size="icon-sm" variant="ghost" disabled={!displayState?.canGoForward} onClick={() => void attempt(window.workspace.preview.forward())} aria-label={tr("Avançar")} title={tr("Avançar")}>
          <ArrowRight size={13} />
        </Button>
        <Button size="icon-sm" variant="ghost" disabled={!displayState?.open} onClick={() => void attempt(window.workspace.preview.reload())} aria-label={tr("Recarregar")} title={tr("Recarregar")}>
          <RefreshCw size={13} className={cn(displayState?.loading && "animate-spin")} />
        </Button>
        <form
          className="flex min-w-[160px] flex-1 items-center gap-1.5 rounded-md border border-border-subtle bg-bg px-2 py-0.5"
          onSubmit={(e) => {
            e.preventDefault();
            void open(address.trim());
          }}
        >
          <Globe size={12} className="shrink-0 text-text-faint" />
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="localhost:5173"
            spellCheck={false}
            className="w-full bg-transparent font-mono text-xs text-text placeholder:text-text-faint focus:outline-none"
            aria-label={tr("Endereço")}
          />
        </form>
        <Button size="icon-sm" variant="ghost" disabled={!displayState?.url} onClick={() => void copy()} aria-label={tr("Copiar endereço")} title={tr("Copiar endereço")}>
          <Copy size={12} />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!displayState?.url}
          onClick={() => displayState?.url && void attempt(window.workspace.system.openExternalUrl(displayState.url))}
          aria-label={tr("Abrir no navegador")}
          title={tr("Abrir no navegador")}
        >
          <ExternalLink size={12} />
        </Button>
        {!compact && <span className="mx-1 h-4 w-px bg-border-subtle" />}
        {deviceBtn("auto", Globe, tr("Livre (ocupa a área toda)"))}
        {deviceBtn("desktop", Monitor, tr("Desktop (1440×900)"))}
        {deviceBtn("tablet", Tablet, tr("Tablet (820×1180)"))}
        {deviceBtn("phone", Smartphone, tr("Celular (390×844)"))}
        {deviceBtn("custom", Monitor, tr("Tamanho personalizado"))}
        {prefs.device === "custom" && (
          <span className="flex items-center gap-0.5 font-mono text-[11px]">
            {[0, 1].map((i) => (
              <input
                key={i}
                type="number"
                min={200}
                max={3840}
                value={prefs.custom[i]}
                onChange={(e) => {
                  const next = [...prefs.custom] as [number, number];
                  next[i] = Math.max(200, Math.min(3840, Number(e.target.value) || 200));
                  setPrefs({ custom: next });
                }}
                className="input w-16 px-1 py-0.5 text-[11px]"
                aria-label={i === 0 ? tr("Largura") : tr("Altura")}
              />
            ))}
          </span>
        )}
        {prefs.device !== "auto" && (
          <Button size="icon-sm" variant="ghost" onClick={() => setPrefs({ rotated: !prefs.rotated })} aria-label={tr("Girar")} title={tr("Girar")}>
            <RotateCw size={12} />
          </Button>
        )}
        <select className="input w-auto py-0.5 pr-6 text-[11px]" value={prefs.zoom} onChange={(e) => setPrefs({ zoom: e.target.value as PreviewZoom })} aria-label={tr("Zoom")}>
          {PREVIEW_ZOOMS.map((z) => (
            <option key={z} value={z}>
              {z === "fit" ? tr("Ajustar") : `${Math.round(Number(z) * 100)}%`}
            </option>
          ))}
        </select>
        <Button
          size="xs"
          variant="ghost"
          className={cn(showConsole && "bg-bg-hover")}
          onClick={() => setShowConsole(!showConsole)}
          title={tr("Console da página")}
        >
          <Bug size={12} />
          {errors > 0 && <Badge tone="danger">{errors}</Badge>}
        </Button>
        <Button size="icon-sm" variant="ghost" disabled={!displayState?.open} onClick={() => void attempt(window.workspace.preview.devtools())} aria-label={tr("DevTools da página")} title={tr("DevTools da página")}>
          <TerminalIcon size={12} />
        </Button>
        {displayState?.open && (
          <Button size="icon-sm" variant="ghost" onClick={() => void attempt(window.workspace.preview.close())} aria-label={tr("Fechar preview")} title={tr("Fechar preview")}>
            <X size={13} />
          </Button>
        )}
      </div>

      {(server || displayState?.error) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle px-3 py-1 text-[11px]">
          {server && (
            <button
              className="flex items-center gap-1.5 text-text-muted hover:text-text"
              onClick={() => {
                select(server.id);
                navigate("processos");
              }}
              title={tr("Ver a saída")}
            >
              <ProjectIcon name={server.projectName} icon={undefined} size={14} className="rounded-[4px] text-[7px]" />
              {server.projectName} · <span className="font-mono">{server.script ?? server.command}</span>
              <span className={cn("h-1.5 w-1.5 rounded-full", server.status === "running" ? "bg-success" : "bg-danger")} />
            </button>
          )}
          {displayState?.error && <span className="truncate text-danger">{displayState.error}</span>}
          {servers.length > 1 && (
            <span className="ml-auto flex items-center gap-1 text-text-faint">
              {trn(servers.length, "{n} servidor", "{n} servidores")}:
              {servers.map((s) => (
                <button key={s.id} onClick={() => void open(s.urls[0])} className="rounded px-1 font-mono hover:bg-bg-hover hover:text-text">
                  {s.urls[0].replace(/^https?:\/\//, "").replace(/\/$/, "")}
                </button>
              ))}
            </span>
          )}
        </div>
      )}

      {displayState?.open ? (
        <PreviewStage visible={visible} size={finalSize} zoom={prefs.zoom} />
      ) : (
        <StartPicker key={scope} servers={servers} onOpen={(u) => void open(u)} projectId={projectId} lastUrl={prefs.lastUrl} />
      )}
      {showConsole && (
        <ConsoleView
          entries={entries}
          onClear={() => {
            setConsoleEntries([]);
            void window.workspace.preview.clearConsole();
          }}
        />
      )}
    </div>
  );
}
