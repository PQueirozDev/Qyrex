import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  CalendarPlus,
  CheckSquare,
  Code2,
  File,
  FileCode2,
  Folder,
  FolderSearch,
  Moon,
  Music2,
  Plus,
  Search,
  SquareTerminal,
  Timer,
  Gauge,
  LayoutDashboard,
  LayoutTemplate,
  Link2,
  MonitorPlay,
  Play,
  type LucideIcon,
} from "lucide-react";
import type { QuickLink } from "@shared/types";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { PresetId } from "@/lib/workspaceLayout";
import type { SearchResults } from "@shared/types";
import { tm } from "@shared/i18n";
import { cn } from "@/lib/cn";
import { fuzzyScore } from "@/lib/fuzzy";
import { attempt, errorMessage } from "@/lib/api";
import { LatestRequest } from "@/lib/latestRequest";
import { toast, useUIStore } from "@/stores/useUIStore";
import { useProjectsStore } from "@/stores/useProjectsStore";
import { useFocusStore } from "@/stores/useFocusStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { NAV_ITEMS } from "@/components/Sidebar";
import { Kbd } from "@/components/ui/primitives";
import { tr } from "@/lib/i18n";
import { motion } from "motion/react";

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string;
  icon: LucideIcon;
  run: () => void;
}

// Nomes dos grupos (traduzidos na hora de exibir; tm() só marca para o extrator de chaves).
const GROUP_ORDER = [tm("Ações"), tm("Projetos"), tm("Links"), tm("Tarefas"), tm("Arquivos"), tm("Navegação")];

/**
 * Command Palette global (Ctrl+K), inspirada no Raycast: fuzzy search sobre
 * ações, navegação e projetos, mais busca global (tarefas e arquivos
 * permitidos) a partir de 2 caracteres.
 */
/** Destaca em negrito o trecho que o usuário digitou. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim().toLowerCase();
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <strong className="font-semibold text-text">{text.slice(i, i + q.length)}</strong>
      {text.slice(i + q.length)}
    </>
  );
}

export function CommandPalette() {
  const open = useUIStore((s) => s.paletteOpen);
  const setOpen = useUIStore((s) => s.setPaletteOpen);
  const navigate = useUIStore((s) => s.navigate);
  const setQuickTaskOpen = useUIStore((s) => s.setQuickTaskOpen);
  const { projects: allProjects, loaded: projectsLoaded, load: loadProjects, open: openProject } = useProjectsStore();
  const projects = useMemo(() => allProjects.filter((p) => !p.archivedAt), [allProjects]);
  const terminalOnly = useUIStore((s) => s.terminalOnly);
  const { settings, update: updateSettings } = useSettingsStore();

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [links, setLinks] = useState<QuickLink[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const latestSearch = useRef(new LatestRequest()).current;
  const closePalette = useCallback(() => {
    latestSearch.invalidate();
    setResults(null);
    setOpen(false);
  }, [latestSearch, setOpen]);

  useEffect(() => {
    latestSearch.invalidate();
    setResults(null);
    if (!open) return;
    let active = true;
    setQuery("");
    setSelected(0);
    setLinks([]);
    // Links rápidos (plugin): lista vazia se o plugin estiver desligado.
    void window.workspace.quickLinks.list(null).then((r) => { if (active) setLinks(r.ok ? r.data : []); }).catch(() => { if (active) setLinks([]); });
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => { active = false; clearTimeout(focusTimer); latestSearch.invalidate(); };
  }, [open, latestSearch]);

  useEffect(() => {
    if (open && !projectsLoaded) void loadProjects();
  }, [open, projectsLoaded, loadProjects]);

  // Busca global com debounce (só dispara com 2+ caracteres).
  useEffect(() => {
    setResults(null);
    if (!open || query.trim().length < 2) {
      latestSearch.invalidate();
      return;
    }
    const t = setTimeout(() => {
      void latestSearch.run(() => window.workspace.search.global(query.trim()), (response) => {
        if (response.ok) setResults(response.data);
        else toast.error(response.error);
      }, (error) => toast.error(errorMessage(error)));
    }, 180);
    return () => { clearTimeout(t); latestSearch.invalidate(); };
  }, [query, open, latestSearch]);

  const lastProject = useMemo(
    () => [...projects].filter((p) => p.lastOpenedAt).sort((a, b) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? ""))[0] ?? projects[0],
    [projects]
  );

  const commands: Command[] = useMemo(() => {
    const close = closePalette;
    const act = (fn: () => void) => () => {
      close();
      fn();
    };

    const actions: Command[] = [
      { id: "new-task", group: "Ações", label: tr("Nova tarefa"), hint: tr("Ctrl Shift T"), icon: Plus, run: act(() => setQuickTaskOpen(true)) },
      { id: "new-project", group: "Ações", label: tr("Novo projeto"), icon: Code2, run: act(() => navigate("projetos", "new")) },
      {
        id: "terminal-only",
        group: "Ações",
        label: terminalOnly ? tr("Mostrar barra lateral") : tr("Só terminais (esconde a barra lateral)"),
        keywords: "tela cheia foco terminal sidebar",
        icon: SquareTerminal,
        run: act(() => {
          const ui = useUIStore.getState();
          ui.setTerminalOnly(!ui.terminalOnly);
          if (!ui.terminalOnly) navigate("terminal");
        }),
      },
      { id: "focus", group: "Ações", label: tr("Iniciar sessão de foco"), keywords: "pomodoro timer temporizador foco", icon: Timer, run: act(() => useFocusStore.getState().setDialog("start")) },
      { id: "focus-history", group: "Ações", label: tr("Histórico de foco"), keywords: "pomodoro tempo produtividade", icon: Timer, run: act(() => useFocusStore.getState().setDialog("history")) },

      { id: "new-event", group: "Ações", label: tr("Novo evento na agenda"), icon: CalendarPlus, run: act(() => navigate("agenda", "new")) },

      { id: "ask-claude", group: "Ações", label: tr("Perguntar ao Claude"), keywords: "ia chat anthropic", icon: Bot, run: act(() => navigate("ia", "anthropic")) },
      { id: "ask-openai", group: "Ações", label: tr("Perguntar ao ChatGPT / OpenAI"), keywords: "ia chat gpt codex", icon: Bot, run: act(() => navigate("ia", "openai")) },
      { id: "ask-gemini", group: "Ações", label: tr("Perguntar ao Gemini"), keywords: "ia chat google", icon: Bot, run: act(() => navigate("ia", "google")) },
      { id: "ai-usage", group: "Ações", label: tr("Ver uso da IA"), keywords: "tokens custo gasto consumo usage", icon: Bot, run: act(() => navigate("ia", "usage")) },
      { id: "ai-council", group: "Ações", label: tr("AI Council (vários modelos)"), keywords: "ia comparar", icon: Bot, run: act(() => navigate("ia", "council")) },
      { id: "search-file", group: "Ações", label: tr("Pesquisar arquivo"), icon: FolderSearch, run: act(() => navigate("arquivos", "search")) },


      { id: "open-spotify", group: "Ações", label: tr("Abrir Spotify"), icon: Music2, run: act(() => void window.workspace.system.openSpotifyApp()) },
      {
        id: "toggle-theme",
        group: "Ações",
        label: tr("Alternar tema claro/escuro"),
        icon: Moon,
        run: act(() => void updateSettings({ theme: settings?.theme === "dark" ? "light" : "dark" })),
      },
    ];

    if (lastProject) {
      actions.push(
        { id: "open-vscode", group: "Ações", label: tr("Abrir VS Code"), hint: lastProject.name, icon: Code2, run: act(() => void openProject(lastProject, "vscode")) },
        { id: "open-terminal", group: "Ações", label: tr("Abrir terminal"), hint: lastProject.name, icon: SquareTerminal, run: act(() => navigate("terminal", lastProject.id)) }
      );
    }

    const wsActive = useWorkspaceStore.getState().active;
    const layoutCommands: Command[] = wsActive
      ? (
          [
            ["dev", tr("Layout: Desenvolvimento")],
            ["debug", tr("Layout: Debug")],
            ["git", tr("Layout: Git")],
            ["focus", tr("Layout: Foco")],
          ] as [PresetId, string][]
        ).map(([id, label]) => ({
          id: `layout-${id}`,
          group: "Ações",
          label,
          keywords: "workspace painéis layout",
          icon: LayoutTemplate,
          run: act(() => {
            useWorkspaceStore.getState().applyPreset(wsActive, id);
            navigate("workspace");
          }),
        }))
      : [];
    actions.push(
      {
        id: "toggle-compact",
        group: "Ações",
        label: useUIStore.getState().compact ? tr("Sair do modo compacto") : tr("Ativar modo compacto"),
        keywords: "densidade espaço compacto",
        icon: LayoutDashboard,
        run: act(() => useUIStore.getState().setCompact(!useUIStore.getState().compact)),
      },
      { id: "open-preview", group: "Ações", label: tr("Abrir o Preview"), keywords: "localhost navegador servidor dev", icon: MonitorPlay, run: act(() => navigate("preview")) },
      { id: "open-monitor", group: "Ações", label: tr("Abrir o Monitor de recursos"), keywords: "cpu memória ram processos", icon: Gauge, run: act(() => navigate("processos", "monitor")) },
      { id: "run-script", group: "Ações", label: tr("Rodar um script do projeto"), keywords: "npm dev build test runner", icon: Play, run: act(() => navigate("processos")) },
      ...layoutCommands
    );
    const linkCommands: Command[] = links.map((l) => ({
      id: `link-${l.id}`,
      group: "Links",
      label: l.title,
      hint: l.url.replace(/^https?:\/\//, ""),
      keywords: l.url,
      icon: Link2,
      run: act(() => void attempt(window.workspace.system.openExternalUrl(l.url))),
    }));

    const projectCommands: Command[] = projects.flatMap((p) => [
      { id: `p-${p.id}`, group: "Projetos", label: tr("Abrir projeto {name}", { name: p.name }), hint: tr("VS Code"), keywords: p.technologies.join(" "), icon: Code2, run: act(() => void openProject(p, "vscode")) },
      { id: `pt-${p.id}`, group: "Projetos", label: tr("Terminal em {name}", { name: p.name }), icon: SquareTerminal, run: act(() => navigate("terminal", p.id)) },
      { id: `pe-${p.id}`, group: "Projetos", label: tr("Editar {name} no Qyrex", { name: p.name }), hint: tr("Editor"), icon: FileCode2, run: act(() => navigate("editor", p.localPath)) },
      { id: `pd-${p.id}`, group: "Projetos", label: tr("Detalhes de {name}", { name: p.name }), hint: tr("Git, GitHub, tarefas"), icon: Folder, run: act(() => navigate("projetos", p.id)) },
      { id: `pw-${p.id}`, group: "Projetos", label: tr("Workspace de {name}", { name: p.name }), hint: tr("Painéis"), icon: LayoutDashboard, run: act(() => navigate("workspace", p.id)) },
      { id: `pp-${p.id}`, group: "Projetos", label: tr("Preview de {name}", { name: p.name }), hint: "localhost", icon: MonitorPlay, run: act(() => navigate("preview", p.id)) },
    ]);

    const navCommands: Command[] = NAV_ITEMS.map((n) => ({
      id: `nav-${n.id}`,
      group: "Navegação",
      label: tr("Ir para {page}", { page: n.label }),
      hint: "shortcut" in n ? n.shortcut : undefined,
      icon: n.icon,
      run: act(() => navigate(n.id)),
    }));

    return [...actions, ...linkCommands, ...projectCommands, ...navCommands];
  }, [projects, lastProject, settings?.theme, navigate, openProject, closePalette, setQuickTaskOpen, updateSettings, terminalOnly, links]);

  const visible = useMemo(() => {
    const q = query.trim();
    let list: Command[];
    if (!q) {
      list = commands.filter((c) => c.group === "Ações" || c.group === "Navegação");
    } else {
      list = commands
        .map((c) => ({ c, score: fuzzyScore(q, `${c.label} ${c.keywords ?? ""}`) }))
        .filter((r): r is { c: Command; score: number } => r.score !== null)
        .sort((a, b) => b.score - a.score)
        .slice(0, 30)
        .map((r) => r.c);
    }

    // Resultados da busca global que não estão cobertos pelos comandos.
    if (results) {
      const close = closePalette;
      list = list.concat(
        results.tasks.map((t) => ({
          id: `t-${t.id}`,
          group: "Tarefas",
          label: t.title,
          hint: t.status === "concluido" ? tr("Concluída") : t.dueDate ?? undefined,
          icon: CheckSquare,
          run: () => {
            close();
            navigate("tarefas", t.id);
          },
        })),
        results.files.map((f) => ({
          id: `f-${f.path}`,
          group: "Arquivos",
          label: f.name,
          hint: f.path,
          icon: f.isDirectory ? Folder : File,
          run: () => {
            close();
            navigate("arquivos", f.path);
          },
        }))
      );
    }

    // Agrupa mantendo a ordem de relevância dentro de cada grupo.
    return list.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  }, [commands, query, results, navigate, closePalette]);

  useEffect(() => setSelected(0), [query, results]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${selected}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  if (!open) return null;

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") closePalette();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, visible.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      visible[selected]?.run();
    }
  }

  let lastGroup = "";

  return createPortal(
    <div data-overlay className="fixed inset-0 z-50 flex animate-fade-in items-start justify-center bg-black/40 pt-[14vh] backdrop-blur-[2px]" onMouseDown={closePalette}>
      <div
        className="w-full max-w-xl animate-pop-in overflow-hidden rounded-2xl border border-border bg-bg-elevated/95 shadow-pop backdrop-blur-xl"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-border-subtle px-4 py-3">
          <Search size={16} className="text-text-faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { latestSearch.invalidate(); setResults(null); setQuery(e.target.value); }}
            placeholder={tr("Buscar projetos, tarefas, arquivos ou executar um comando...")}
            className="w-full bg-transparent text-[14px] text-text placeholder:text-text-faint focus:outline-none"
          />
          <Kbd>{tr("ESC")}</Kbd>
        </div>

        <div ref={listRef} className="max-h-[420px] overflow-y-auto p-1.5">
          {visible.length === 0 && <div className="px-3 py-8 text-center text-sm text-text-faint">{tr("Nenhum resultado para “{query}”.", { query })}</div>}
          {visible.map((cmd, index) => {
            const header = cmd.group !== lastGroup ? cmd.group : null;
            lastGroup = cmd.group;
            const Icon = cmd.icon;
            return (
              <div key={cmd.id} className="animate-blur-in" style={{ animationDelay: `${Math.min(index, 12) * 22}ms` }}>
                {header && <div className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-text-faint">{tr(header)}</div>}
                <button
                  data-index={index}
                  onClick={cmd.run}
                  onMouseMove={() => setSelected(index)}
                  className={cn(
                    "relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                    index === selected ? "text-text" : "text-text-muted"
                  )}
                >
                  {index === selected && (
                    <motion.span
                      layoutId="palette-selection"
                      className="absolute inset-0 rounded-lg bg-accent/10 ring-1 ring-accent/20"
                      transition={{ type: "spring", stiffness: 700, damping: 45 }}
                    />
                  )}
                  <Icon size={15} className={cn("relative", index === selected ? "text-accent" : "text-text-faint")} />
                  <span className="relative min-w-0 flex-1 truncate">
                    <Highlight text={cmd.label} query={query} />
                  </span>
                  {cmd.hint && <span className="relative max-w-[45%] truncate text-[11px] text-text-faint">{cmd.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-3 border-t border-border-subtle px-4 py-2 text-[11px] text-text-faint">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>{" "}{tr("navegar")}</span>
          <span className="flex items-center gap-1">
            <Kbd>{tr("Enter")}</Kbd>{" "}{tr("executar")}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
