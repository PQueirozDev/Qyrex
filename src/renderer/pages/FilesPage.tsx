import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import {
  ChevronRight,
  ArrowUp,
  ClipboardPaste,
  Code2,
  Copy,
  ExternalLink,
  File,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Link2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Scissors,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { DirEntry, FilePreview } from "@shared/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingRows, Menu, PageHeader, Spinner, type MenuItem } from "@/components/ui/primitives";
import { attempt, errorMessage, unwrap } from "@/lib/api";
import { cn } from "@/lib/cn";
import { basename, dirname, formatBytes, timeAgo } from "@/lib/format";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useProjectsStore } from "@/stores/useProjectsStore";
import { confirmAction, promptText, toast, useUIStore } from "@/stores/useUIStore";

import { getLocale, tr } from "@/lib/i18n";
import { PAGE_ICONS } from "@/lib/pageIcons";
import { FilesTree } from "@/components/FilesTree";
const sep = (p: string) => (p.includes("\\") ? "\\" : "/");
const norm = (p: string) => p.replace(/[\\/]+$/, "").toLowerCase().replace(/\//g, "\\");

/** Diretório autorizado que contém `p` (o mais específico). */
function rootOf(p: string, roots: string[]): string | null {
  const target = norm(p);
  return (
    roots
      .filter((r) => target === norm(r) || target.startsWith(`${norm(r)}\\`))
      .sort((a, b) => b.length - a.length)[0] ?? null
  );
}

function Breadcrumb({ root, path, onNavigate }: { root: string; path: string; onNavigate: (p: string) => void }) {
  const rest = path.slice(root.length).split(/[\\/]/).filter(Boolean);
  const s = sep(root);
  const crumbs = [{ label: basename(root) || root, path: root }];
  rest.forEach((part, i) => crumbs.push({ label: part, path: [root.replace(/[\\/]+$/, ""), ...rest.slice(0, i + 1)].join(s) }));

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-0.5 text-xs">
      {crumbs.map((c, i) => (
        <span key={c.path} className="flex items-center gap-0.5">
          {i > 0 && <ChevronRight size={12} className="text-text-faint" />}
          <button
            onClick={() => onNavigate(c.path)}
            className={cn("rounded px-1.5 py-0.5 hover:bg-bg-hover", i === crumbs.length - 1 ? "font-medium text-text" : "text-text-muted")}
          >
            {c.label}
          </button>
        </span>
      ))}
    </div>
  );
}

const TEXT_HIGHLIGHT_LIMIT = 120_000;

function PreviewPanel({ entry, onClose }: { entry: DirEntry; onClose: () => void }) {
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    setError(null);
    unwrap(window.workspace.files.preview(entry.path))
      .then((p) => !cancelled && setPreview(p))
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [entry.path]);

  let body: ReactNode = <Spinner />;
  if (error) body = <ErrorState message={error} />;
  else if (preview?.kind === "image") body = <img src={preview.dataUrl} alt={entry.name} className="mx-auto max-h-[60vh] rounded-lg border border-border-subtle" />;
  else if (preview?.kind === "binary") body = <p className="text-sm text-text-muted">{tr("Arquivo binário ({size}) — sem pré-visualização.", { size: formatBytes(preview.size) })}</p>;
  else if (preview?.kind === "too_large") body = <p className="text-sm text-text-muted">{tr("Arquivo grande demais para pré-visualizar ({size}).", { size: formatBytes(preview.size) })}</p>;
  else if (preview?.kind === "text") {
    if (preview.language === "markdown") {
      body = (
        <div className="prose prose-sm max-w-none dark:prose-invert prose-pre:bg-bg-hover prose-code:before:content-none prose-code:after:content-none">
          <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
            {preview.content}
          </ReactMarkdown>
        </div>
      );
    } else if (preview.content.length <= TEXT_HIGHLIGHT_LIMIT && preview.language !== "plaintext") {
      // O próprio pipeline de markdown faz o highlight do bloco de código.
      const fence = "`".repeat(Math.max(3, ...Array.from(preview.content.matchAll(/`{3,}/g), (m) => m[0].length + 1)));
      body = (
        <div className="text-[12px] [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border-subtle [&_pre]:p-3">
          <ReactMarkdown rehypePlugins={[rehypeHighlight]}>{`${fence}${preview.language}\n${preview.content}\n${fence}`}</ReactMarkdown>
        </div>
      );
    } else {
      body = <pre className="overflow-x-auto whitespace-pre rounded-lg border border-border-subtle bg-bg p-3 font-mono text-[12px] text-text">{preview.content}</pre>;
    }
  }

  return (
    <Card className="flex min-h-0 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border-subtle px-4 py-2.5">
        <FileText size={14} className="shrink-0 text-text-faint" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">{entry.name}</span>
        {preview?.kind === "text" && (
          <Button size="xs" onClick={() => useUIStore.getState().navigate("editor", entry.path)} title={tr("Editar no Qyrex")}>
            <FileCode2 size={12} />{" "}{tr("Editar")}</Button>
        )}
        <Button size="xs" variant="secondary" onClick={() => void attempt(window.workspace.system.openFile(entry.path))}>
          <ExternalLink size={12} />{" "}{tr("Abrir")}</Button>
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label={tr("Fechar pré-visualização")}>
          <X size={13} />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {body}
        {preview?.kind === "text" && preview.truncated && <p className="mt-2 text-[11px] text-text-faint">{tr("Arquivo truncado na pré-visualização.")}</p>}
      </div>
    </Card>
  );
}

interface Clipboard {
  path: string;
  mode: "copy" | "move";
}

export function FilesPage({ visible = true }: { visible?: boolean }) {
  const projects = useProjectsStore((s) => s.projects);
  useEffect(() => { void useProjectsStore.getState().load(); }, []);
  const settings = useSettingsStore((s) => s.settings);
  const pageParam = useUIStore((s) => s.pageParam);
  const navigate = useUIStore((s) => s.navigate);
  const system = useSettingsStore((s) => s.system);
  const allowAll = settings?.allowAllDirs ?? false;
  const roots = useMemo(
    () => (allowAll ? (system?.driveRoots ?? []) : (settings?.allowedProjectDirs ?? [])),
    [allowAll, system?.driveRoots, settings?.allowedProjectDirs]
  );

  // Com todas as pastas liberadas, as raízes são as unidades (vêm do system:info).
  useEffect(() => {
    if (allowAll && !system) void useSettingsStore.getState().loadSystem();
  }, [allowAll, system]);

  const [root, setRoot] = useState<string | null>(null);
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DirEntry | null>(null);
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DirEntry[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const directoryRequest = useRef(0);
  const [treeRevision, setTreeRevision] = useState(0);
  const [treeRefreshPaths, setTreeRefreshPaths] = useState<string[]>([]);

  useEffect(() => {
    if (!root || !roots.includes(root)) {
      setRoot(roots[0] ?? null);
      setCurrentPath(roots[0] ?? null);
      setSelected(null);
      setEntries([]);
    }
  }, [roots, root]);

  const refresh = useCallback(async (changedPaths: string[] = []) => {
    if (!currentPath) return;
    const request = ++directoryRequest.current;
    setLoading(true);
    try {
      const list = await unwrap(window.workspace.files.list(currentPath));
      if (request !== directoryRequest.current) return;
      setEntries([...list].sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name, getLocale())));
      setError(null);
      setTreeRefreshPaths([...new Set([currentPath, ...changedPaths])]);
      setTreeRevision((value) => value + 1);
    } catch (err) {
      if (request !== directoryRequest.current) return;
      setError(errorMessage(err));
      setEntries([]);
    } finally {
      if (request === directoryRequest.current) setLoading(false);
    }
  }, [currentPath]);

  const invalidateDirectoryRequest = useCallback(() => { directoryRequest.current++; }, []);
  useEffect(() => {
    void refresh();
    return invalidateDirectoryRequest;
  }, [refresh, invalidateDirectoryRequest]);

  const openDir = useCallback(
    (p: string) => {
      const r = rootOf(p, roots);
      if (!r) {
        toast.error(tr("Essa pasta não está dentro de um diretório autorizado."));
        return;
      }
      setRoot(r);
      setCurrentPath(p);
      setSelected(null);
      setQuery("");
      setResults(null);
    },
    [roots]
  );

  /** Mostra um arquivo: abre a pasta dele e seleciona para pré-visualização. */
  const revealFile = useCallback(
    (entry: DirEntry) => {
      openDir(dirname(entry.path));
      setSelected(entry);
    },
    [openDir]
  );

  // pageParam: "search" foca a busca; um caminho abre a pasta ou mostra o arquivo.
  useEffect(() => {
    if (!visible || !pageParam || roots.length === 0) return;
    if (pageParam === "search") {
      setTimeout(() => searchRef.current?.focus(), 30);
    } else {
      const target = pageParam;
      void window.workspace.files.list(target).then((res) => {
        if (res.ok) openDir(target);
        else revealFile({ name: basename(target), path: target, isDirectory: false, size: 0, modifiedAt: "" });
      });
    }
    navigate("arquivos");
  }, [pageParam, roots.length, openDir, revealFile, navigate, visible]);

  // Busca por nome (com debounce) no diretório autorizado atual.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const t = setTimeout(async () => {
      const data = await attempt(window.workspace.files.search(q, root ?? undefined));
      if (!active) return;
      setResults(data ?? []);
      setSearching(false);
    }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [query, root]);

  async function newFolder() {
    if (!currentPath) return;
    const name = await promptText({ title: tr("Nova pasta"), label: tr("Nome da pasta"), placeholder: "nova-pasta", confirmLabel: tr("Criar") });
    if (!name) return;
    if (await attempt(window.workspace.files.createFolder(currentPath, name), tr("Pasta criada"))) void refresh();
  }

  async function rename(entry: DirEntry) {
    const name = await promptText({ title: tr("Renomear"), label: tr("Novo nome"), initialValue: entry.name, confirmLabel: tr("Renomear") });
    if (!name || name === entry.name) return;
    const newPath = await attempt(window.workspace.files.rename(entry.path, name), tr("Renomeado"));
    if (newPath !== undefined) {
      if (selected?.path === entry.path) setSelected(null);
      void refresh();
    }
  }

  async function remove(entry: DirEntry) {
    const ok = await confirmAction({
      title: entry.isDirectory ? tr("Excluir a pasta \"{name}\"?", { name: entry.name }) : tr("Excluir o arquivo \"{name}\"?", { name: entry.name }),
      description: entry.isDirectory ? tr("A pasta e todo o conteúdo dela serão excluídos.") : tr("O arquivo será excluído."),
      detail: entry.path,
      danger: true,
      confirmLabel: tr("Excluir"),
    });
    if (!ok) return;
    const res = await attempt(window.workspace.files.delete(entry.path, true), tr("Excluído"));
    if (res !== undefined) {
      if (selected?.path === entry.path) setSelected(null);
      if (clipboard?.path === entry.path) setClipboard(null);
      void refresh();
    }
  }

  async function paste() {
    if (!clipboard || !currentPath) return;
    if (clipboard.mode === "copy") {
      if ((await attempt(window.workspace.files.copy(clipboard.path, currentPath), tr("Copiado"))) !== undefined) void refresh();
      return;
    }
    const ok = await confirmAction({
      title: tr("Mover \"{name}\"?", { name: basename(clipboard.path) }),
      description: tr("O item sai da pasta original e vai para {name}.", { name: basename(currentPath) }),
      detail: `${clipboard.path}\n→ ${currentPath}`,
      danger: true,
      confirmLabel: tr("Mover"),
    });
    if (!ok) return;
    if ((await attempt(window.workspace.files.move(clipboard.path, currentPath, true), tr("Movido"))) !== undefined) {
      setClipboard(null);
      void refresh([dirname(clipboard.path)]);
    }
  }

  function copyPath(p: string) {
    void navigator.clipboard.writeText(p).then(() => toast.success(tr("Caminho copiado")));
  }

  function menuFor(entry: DirEntry): (MenuItem | "separator")[] {
    return [
      entry.isDirectory
        ? { label: tr("Abrir pasta"), icon: FolderOpen, onSelect: () => openDir(entry.path) }
        : { label: tr("Abrir"), icon: ExternalLink, onSelect: () => void attempt(window.workspace.system.openFile(entry.path)) },
      { label: tr("Abrir no Explorer"), icon: Folder, onSelect: () => void attempt(window.workspace.system.openExplorer(entry.path)) },
      { label: entry.isDirectory ? tr("Abrir no editor do Qyrex") : tr("Editar no Qyrex"), icon: FileCode2, onSelect: () => navigate("editor", entry.path) },
      { label: tr("Abrir no VS Code"), icon: Code2, onSelect: () => void attempt(window.workspace.system.openVSCode(entry.path)) },
      { label: tr("Copiar caminho"), icon: Link2, onSelect: () => copyPath(entry.path) },
      "separator",
      { label: tr("Renomear"), icon: Pencil, onSelect: () => void rename(entry) },
      { label: tr("Copiar"), icon: Copy, onSelect: () => setClipboard({ path: entry.path, mode: "copy" }) },
      { label: tr("Recortar (mover)"), icon: Scissors, onSelect: () => setClipboard({ path: entry.path, mode: "move" }) },
      "separator",
      { label: tr("Excluir"), icon: Trash2, danger: true, onSelect: () => void remove(entry) },
    ];
  }

  function row(entry: DirEntry, showDir = false) {
    return (
      <div
        key={entry.path}
        className={cn(
          "group flex cursor-default items-center gap-2.5 px-4 py-1.5 transition-colors hover:bg-bg-hover/50",
          selected?.path === entry.path && "bg-accent/5"
        )}
        onClick={() => (entry.isDirectory ? openDir(entry.path) : showDir ? revealFile(entry) : setSelected(entry))}
        onDoubleClick={() => !entry.isDirectory && void attempt(window.workspace.system.openFile(entry.path))}
      >
        {entry.isDirectory ? <Folder size={15} className="shrink-0 text-accent" /> : <File size={15} className="shrink-0 text-text-faint" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-text">{entry.name}</p>
          {showDir && <p className="truncate text-[11px] text-text-faint">{dirname(entry.path)}</p>}
        </div>
        {!entry.isDirectory && <span className="w-16 text-right text-[11px] text-text-faint">{formatBytes(entry.size)}</span>}
        <span className="w-20 text-right text-[11px] text-text-faint">{entry.modifiedAt ? timeAgo(entry.modifiedAt) : ""}</span>
        <div className="opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
          <Menu trigger={<MoreHorizontal size={15} />} items={menuFor(entry)} />
        </div>
      </div>
    );
  }

  if (allowAll && !system) {
    return (
      <div>
        <PageHeader title={tr("Arquivos")} icon={PAGE_ICONS.arquivos} />
        <LoadingRows />
      </div>
    );
  }

  if (roots.length === 0) {
    return (
      <div>
        <PageHeader title={tr("Arquivos")} icon={PAGE_ICONS.arquivos} />
        <Card>
          <EmptyState
            icon={FolderOpen}
            title={tr("Nenhuma pasta autorizada")}
            description={tr("Libere o acesso a todas as pastas do PC ou autorize só uma pasta específica.")}
            action={
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void useSettingsStore.getState().setAllowAllDirs(true)}>
                  <HardDrive size={14} />{" "}{tr("Permitir todas as pastas do PC")}</Button>
                <Button size="sm" variant="secondary" onClick={() => void useSettingsStore.getState().addAllowedDir()}>
                  <FolderPlus size={14} />{" "}{tr("Autorizar pasta")}</Button>
              </div>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={tr("Arquivos")}
        icon={PAGE_ICONS.arquivos}
        description={tr("Somente dentro das pastas autorizadas em Configurações.")}
        actions={
          <>
            <select
              className="input w-52 py-1 text-xs"
              value={root ?? ""}
              onChange={(e) => {
                setRoot(e.target.value);
                setCurrentPath(e.target.value);
                setSelected(null);
              }}
            >
              {roots.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-faint" />
              <input
                ref={searchRef}
                className="input w-56 py-1 pl-7 text-xs"
                placeholder={tr("Buscar por nome...")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
              />
            </div>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={!currentPath || !root || norm(currentPath) === norm(root)} onClick={() => currentPath && openDir(dirname(currentPath))} title={tr("Pasta acima")}>
          <ArrowUp size={14} /> {tr("Pasta acima")}
        </Button>
        {root && currentPath && <Breadcrumb root={root} path={currentPath} onNavigate={openDir} />}
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => void newFolder()}>
            <FolderPlus size={13} />{" "}{tr("Nova pasta")}</Button>
          <Button size="sm" variant="ghost" onClick={() => currentPath && void attempt(window.workspace.system.openExplorer(currentPath))} title={tr("Abrir no Explorer")}>
            <Folder size={13} />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => currentPath && navigate("editor", currentPath)} title={tr("Abrir no editor do Qyrex")}>
            <FileCode2 size={13} />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => currentPath && void attempt(window.workspace.system.openVSCode(currentPath))} title={tr("Abrir no VS Code")}>
            <Code2 size={13} />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void refresh()} title={tr("Atualizar")}>
            <RefreshCw size={13} />
          </Button>
        </div>
      </div>

      {clipboard && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs">
          {clipboard.mode === "copy" ? <Copy size={13} className="text-accent" /> : <Scissors size={13} className="text-accent" />}
          <span className="min-w-0 flex-1 truncate text-text-muted">
            {clipboard.mode === "copy" ? tr("Copiar") : tr("Mover")} <span className="font-medium text-text">{basename(clipboard.path)}</span>{" "}{tr("— navegue até a pasta de destino e cole aqui.")}</span>
          <Button size="xs" onClick={() => void paste()}>
            <ClipboardPaste size={12} />{" "}{tr("Colar aqui")}</Button>
          <Button size="xs" variant="ghost" onClick={() => setClipboard(null)}>{tr("Cancelar")}</Button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={() => void refresh()} />}

      <nav aria-label={tr("Acesso rápido")} className="mb-4 rounded-lg border border-border-subtle bg-bg-card p-3">
        <p className="mb-2 text-xs font-medium text-text-muted">{tr("Acesso rápido")}</p>
        <div className="flex flex-wrap gap-2">
          {roots.map((p) => <Button key={p} size="sm" variant={currentPath === p ? "default" : "secondary"} title={p} onClick={() => openDir(p)}><HardDrive size={13} />{basename(p) || p}</Button>)}
          {projects.filter((p) => !p.archivedAt && rootOf(p.localPath, roots)).map((p) => <Button key={p.id} size="sm" variant="secondary" title={p.localPath} onClick={() => openDir(p.localPath)}><Folder size={13} />{p.name}</Button>)}
        </div>
        <p className="mt-2 break-all text-xs text-text-faint">{currentPath}</p>
      </nav>

      <div className="grid items-start gap-4 md:grid-cols-[190px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)]">
        <FilesTree roots={roots} currentPath={currentPath} selectedPath={selected?.path ?? null} refreshKey={treeRevision} refreshPaths={treeRefreshPaths} onOpenDirectory={openDir} onOpenFile={revealFile} />
        <div className={cn("grid min-w-0 gap-4", selected && "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
        <Card className="overflow-hidden">
          {results !== null || searching ? (
            <>
              <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2 text-xs text-text-muted">
                <span>{tr("Resultados para “{query}”", { query: query.trim() })} {results && `· ${results.length}`}
                </span>
                <Button size="xs" variant="ghost" onClick={() => setQuery("")}>{tr("Limpar busca")}</Button>
              </div>
              {searching && results === null ? (
                <div className="p-4">
                  <LoadingRows />
                </div>
              ) : results && results.length === 0 ? (
                <EmptyState icon={Search} title={tr("Nada encontrado")} description={tr("A busca procura pelo nome em até 6 níveis de pastas.")} />
              ) : (
                <div className="divide-y divide-border-subtle">{results?.map((e) => row(e, true))}</div>
              )}
            </>
          ) : loading && entries.length === 0 ? (
            <div className="p-4">
              <LoadingRows />
            </div>
          ) : entries.length === 0 ? (
            <EmptyState icon={FolderOpen} title={tr("Pasta vazia")} />
          ) : (
            <div className="divide-y divide-border-subtle">{entries.map((e) => row(e))}</div>
          )}
        </Card>

        {selected && !selected.isDirectory && (
          <div className="lg:sticky lg:top-0 lg:max-h-[calc(100vh-9rem)]">
            <PreviewPanel entry={selected} onClose={() => setSelected(null)} />
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
