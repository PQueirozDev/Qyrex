import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AlertCircle, Check, RotateCcw } from "lucide-react";
import type { ProjectWithGit } from "@shared/types";
import { Button } from "@/components/ui/Button";
import { EmptyState, LoadingRows, Spinner } from "@/components/ui/primitives";
import { unwrap } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { createNotesSessions, MAX_NOTE_CHARS } from "@/lib/projectNotes";

const Markdown = lazy(() => import("react-markdown"));

function draftStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const notesSession = createNotesSessions({
  get: (projectId) => unwrap(window.workspace.notes.get(projectId)),
  save: (projectId, content) => unwrap(window.workspace.notes.save(projectId, content)),
}, draftStorage());

/** A fila e o rascunho pertencem ao projeto, não ao tempo de vida do painel. */
export function NotesEditor({ project }: { project: ProjectWithGit }) {
  const session = useMemo(() => notesSession(project.id), [project.id]);
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    void session.load();
    return () => { void session.flush(); };
  }, [session]);

  if (state.text === null) {
    return state.status === "error" ? (
      <EmptyState icon={AlertCircle} title={tr("Não foi possível carregar a nota.")} description={state.error ?? undefined} action={<Button size="sm" variant="secondary" onClick={() => void session.load()}>{tr("Tentar novamente")}</Button>} />
    ) : <LoadingRows rows={3} />;
  }

  const status = state.status === "error" ? state.ready ? tr("Falha ao salvar") : tr("Não foi possível carregar a nota.")
    : state.status === "saving" ? tr("Salvando...")
      : state.status === "pending" || state.status === "loading" ? tr("Alterações pendentes...")
        : state.savedAt ? tr("Salvo {time}", { time: timeAgo(state.savedAt) }) : tr("Markdown, salvo sozinho");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-w-0 items-center justify-between gap-2 border-b border-border-subtle px-2 py-1 text-[11px] text-text-faint">
        <span role="status" className="flex min-w-0 items-center gap-1.5" title={state.error ?? undefined}>
          {state.status === "error" ? <AlertCircle size={12} className="shrink-0 text-danger" /> : state.status === "saving" ? <Spinner className="h-3 w-3" /> : state.status === "saved" ? <Check size={12} className="shrink-0" /> : null}
          <span className="truncate">{status}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {state.status === "error" && <Button size="xs" variant="ghost" onClick={() => void session.flush()} title={state.error ?? undefined}><RotateCcw size={11} />{tr("Tentar novamente")}</Button>}
          <Button size="xs" variant="ghost" onClick={() => setPreview(!preview)}>{preview ? tr("Editar") : tr("Visualizar")}</Button>
        </div>
      </div>
      {(state.recovered || state.status === "error") && (
        <p className="border-b border-border-subtle px-3 py-1.5 text-[11px] text-text-muted">
          {state.recovered ? tr("Rascunho recuperado.") : null}{state.recovered ? " " : null}
          {state.draftStored ? tr("Rascunho salvo neste dispositivo.") : tr("Rascunho mantido nesta sessão.")}
        </p>
      )}
      {preview ? (
        <div className="prose prose-sm min-h-0 max-w-none flex-1 overflow-auto p-3 text-text dark:prose-invert"><Suspense fallback={<Spinner />}><Markdown>{state.text || tr("_Nota vazia._")}</Markdown></Suspense></div>
      ) : (
        <textarea value={state.text} onChange={(event) => session.edit(event.target.value)} maxLength={MAX_NOTE_CHARS} placeholder={tr("Decisões, comandos úteis, links, o que falta fazer...")} spellCheck={false} className="min-h-0 flex-1 resize-none bg-transparent p-3 font-mono text-[12.5px] leading-relaxed text-text placeholder:text-text-faint focus:outline-none" />
      )}
    </div>
  );
}
