import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckSquare, Code2, Command, File, Folder, Plus, Search, WifiOff, X } from "lucide-react";
import type { SearchResults } from "@shared/types";
import { errorMessage } from "@/lib/api";
import { LatestRequest } from "@/lib/latestRequest";
import { toast, useUIStore, type Page } from "@/stores/useUIStore";
import { Button } from "@/components/ui/Button";
import { FocusHeaderButton } from "@/components/Focus";
import { NotificationCenter } from "@/components/NotificationCenter";
import { Kbd, Spinner } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { tr } from "@/lib/i18n";

function ResultGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-1">
      <div className="px-3 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-faint">{title}</div>
      {children}
    </div>
  );
}

function ResultRow({ icon: Icon, label, hint, onClick }: { icon: typeof File; label: string; hint?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] text-text hover:bg-bg-hover">
      <Icon size={14} className="shrink-0 text-text-faint" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="max-w-[40%] truncate text-[11px] text-text-faint">{hint}</span>}
    </button>
  );
}

/** Barra superior: busca global com resultados por categoria, status offline e atalhos. */
export function Header() {
  const navigation = useUIStore((state) => state.navigation);
  const online = useUIStore((s) => s.online);
  const navigate = useUIStore((s) => s.navigate);
  const setPaletteOpen = useUIStore((s) => s.setPaletteOpen);
  const setQuickTaskOpen = useUIStore((s) => s.setQuickTaskOpen);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const latestSearch = useRef(new LatestRequest()).current;

  const closeSearch = useCallback(() => {
    latestSearch.invalidate();
    setFocused(false);
    setResults(null);
    setLoading(false);
  }, [latestSearch]);

  const changeQuery = (value: string) => {
    latestSearch.invalidate();
    setResults(null);
    setQuery(value);
    if (value.trim().length < 2) setLoading(false);
  };

  useEffect(() => {
    setResults(null);
    if (!focused || query.trim().length < 2) {
      latestSearch.invalidate();
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      void latestSearch.run(() => window.workspace.search.global(query.trim()), (response) => {
        setResults(response.ok ? response.data : null);
        if (!response.ok) toast.error(response.error);
        setLoading(false);
      }, (error) => {
        toast.error(errorMessage(error));
        setLoading(false);
      });
    }, 200);
    return () => { clearTimeout(t); latestSearch.invalidate(); };
  }, [query, focused, latestSearch]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) closeSearch();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [closeSearch]);

  const go = (page: Page, param?: string) => {
    closeSearch();
    setQuery("");
    navigate(page, param);
  };

  const total = results
    ? results.projects.length + results.tasks.length + results.files.length
    : 0;
  const showPanel = focused && query.trim().length >= 2;

  return (
    <header className="drag-region titlebar-safe flex h-12 shrink-0 items-center gap-3 border-b border-border-subtle pl-5">
      <div className="no-drag flex shrink-0 gap-0.5" aria-label={tr("Histórico de navegação")}>
        <Button size="icon-sm" variant="ghost" disabled={navigation.index === 0} onClick={() => useUIStore.getState().goBack()} title={tr("Voltar (Alt+←)")} aria-label={tr("Voltar")}><ArrowLeft size={15} /></Button>
        <Button size="icon-sm" variant="ghost" disabled={navigation.index >= navigation.entries.length - 1} onClick={() => useUIStore.getState().goForward()} title={tr("Avançar (Alt+→)")} aria-label={tr("Avançar")}><ArrowRight size={15} /></Button>
      </div>
      <div ref={boxRef} className="no-drag relative w-full min-w-0 max-w-md" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closeSearch(); }}>
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border bg-bg-elevated px-2.5 py-1.5 transition-colors",
            focused ? "border-accent/50 ring-2 ring-accent/15" : "border-border-subtle"
          )}
        >
          <Search size={14} className="text-text-faint" />
          <input
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onKeyDown={(e) => { if (e.key === "Escape") { closeSearch(); setQuery(""); (e.target as HTMLInputElement).blur(); } }}
            placeholder={tr("Buscar projetos, tarefas, arquivos...")}
            className="w-full bg-transparent text-[13px] text-text placeholder:text-text-faint focus:outline-none"
          />
          {loading ? <Spinner className="h-3.5 w-3.5" /> : query && (
            <button onClick={() => changeQuery("")} className="text-text-faint hover:text-text" aria-label={tr("Limpar")}>
              <X size={13} />
            </button>
          )}
        </div>

        {showPanel && (
          <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-[60vh] animate-pop-in overflow-y-auto rounded-lg border border-border bg-bg-elevated py-1 shadow-pop">
            {results && total === 0 && !loading && <p className="px-3 py-4 text-center text-xs text-text-faint">{tr("Nada encontrado.")}</p>}
            {results && results.projects.length > 0 && (
              <ResultGroup title={tr("Projetos")}>
                {results.projects.map((p) => (
                  <ResultRow key={p.id} icon={Code2} label={p.name} hint={p.technologies.join(" · ")} onClick={() => go("projetos", p.id)} />
                ))}
              </ResultGroup>
            )}
            {results && results.tasks.length > 0 && (
              <ResultGroup title={tr("Tarefas")}>
                {results.tasks.map((t) => (
                  <ResultRow key={t.id} icon={CheckSquare} label={t.title} hint={t.status === "concluido" ? tr("Concluída") : t.dueDate ?? ""} onClick={() => go("tarefas", t.id)} />
                ))}
              </ResultGroup>
            )}
            {results && results.files.length > 0 && (
              <ResultGroup title={tr("Arquivos")}>
                {results.files.map((f) => (
                  <ResultRow key={f.path} icon={f.isDirectory ? Folder : File} label={f.name} hint={f.path} onClick={() => go("arquivos", f.path)} />
                ))}
              </ResultGroup>
            )}
          </div>
        )}
      </div>

      <div className="no-drag ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
        {!online && (
          <span className="flex items-center gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-2 py-1 text-[11px] font-medium text-warning">
            <WifiOff size={12} />{" "}{tr("Offline")}</span>
        )}
        <NotificationCenter />
        <FocusHeaderButton />
        <Button variant="ghost" size="sm" onClick={() => setQuickTaskOpen(true)} title={tr("Nova tarefa (Ctrl+Shift+T)")}>
          <Plus size={14} />{" "}{tr("Tarefa")}</Button>
        <button
          onClick={() => setPaletteOpen(true)}
          className="flex items-center gap-1.5 rounded-lg border border-border-subtle px-2 py-1 text-[11px] text-text-faint hover:bg-bg-hover hover:text-text-muted"
        >
          <Command size={12} />{" "}{tr("Comandos")}{" "}<Kbd>{tr("Ctrl K")}</Kbd>
        </button>
      </div>
    </header>
  );
}
