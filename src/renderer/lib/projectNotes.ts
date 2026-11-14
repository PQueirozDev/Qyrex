import type { ProjectNote } from "@shared/types";

export const NOTE_DEBOUNCE_MS = 700;
export const MAX_NOTE_CHARS = 200_000;
const DRAFT_PREFIX = "qrz.notes.draft.";

interface NotesGateway {
  get(projectId: string): Promise<ProjectNote>;
  save(projectId: string, content: string): Promise<ProjectNote>;
}

export type NotesDraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export interface NotesSnapshot {
  text: string | null;
  ready: boolean;
  status: "loading" | "saved" | "pending" | "saving" | "error";
  savedAt: string | null;
  error: string | null;
  recovered: boolean;
  draftStored: boolean;
}

/** Uma sessão por projeto mantém a fila viva mesmo quando o painel é desmontado. */
export class ProjectNotesSession {
  private snapshot: NotesSnapshot;
  private listeners = new Set<() => void>();
  private revision = 0;
  private savedRevision = 0;
  private requestedRevision = 0;
  private loaded = false;
  private reading: Promise<boolean> | null = null;
  private writing: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly draftKey: string;

  constructor(private projectId: string, private gateway: NotesGateway, private storage: NotesDraftStorage | null) {
    this.draftKey = `${DRAFT_PREFIX}${projectId}`;
    let draft: string | null = null;
    try {
      const raw = storage?.getItem(this.draftKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && "version" in parsed && parsed.version === 1 && "content" in parsed && typeof parsed.content === "string" && parsed.content.length <= MAX_NOTE_CHARS) {
          draft = parsed.content;
        }
      }
    } catch {
      // Armazenamento indisponível ou rascunho inválido: a sessão ainda funciona em memória.
    }
    if (draft !== null) this.revision = 1;
    this.snapshot = { text: draft, ready: false, status: "loading", savedAt: null, error: null, recovered: draft !== null, draftStored: draft !== null };
  }

  getSnapshot = (): NotesSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private publish(update: Partial<NotesSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...update };
    this.listeners.forEach((listener) => listener());
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    this.clearTimer();
    this.timer = setTimeout(() => void this.flush(), NOTE_DEBOUNCE_MS);
  }

  private storeDraft(content: string): boolean {
    try {
      if (!this.storage) return false;
      this.storage.setItem(this.draftKey, JSON.stringify({ version: 1, content }));
      return true;
    } catch {
      return false;
    }
  }

  private clearDraft(): void {
    try {
      this.storage?.removeItem(this.draftKey);
    } catch {
      // Um rascunho idêntico ao banco será descartado ao carregar novamente.
    }
  }

  load = (): Promise<boolean> => {
    if (this.loaded) return Promise.resolve(true);
    if (this.reading) return this.reading;
    this.publish({ status: "loading", error: null });
    this.reading = this.gateway.get(this.projectId).then((note) => {
      this.loaded = true;
      if (this.revision === 0 || this.snapshot.text === note.content) {
        this.savedRevision = this.revision;
        this.clearDraft();
        this.publish({ text: note.content, ready: true, savedAt: note.updatedAt, status: "saved", recovered: false, draftStored: false });
      } else {
        // O rascunho (inclusive uma nota apagada) tem prioridade sobre a leitura antiga.
        this.publish({ ready: true, savedAt: note.updatedAt, status: "pending" });
        this.schedule();
      }
      return true;
    }).catch((error: unknown) => {
      this.publish({ status: "error", error: error instanceof Error ? error.message : String(error) });
      return false;
    }).finally(() => {
      this.reading = null;
    });
    return this.reading;
  };

  edit = (text: string): void => {
    if (text === this.snapshot.text || text.length > MAX_NOTE_CHARS) return;
    this.revision++;
    const draftStored = this.storeDraft(text);
    this.publish({ text, status: this.writing ? "saving" : "pending", error: null, draftStored });
    this.schedule();
  };

  /** Desmontar/repetir pede a revisão mais recente; nunca abre gravações concorrentes. */
  flush = async (): Promise<void> => {
    this.clearTimer();
    if (!this.loaded && !await this.load()) return;
    this.clearTimer();
    this.requestedRevision = this.revision;
    if (this.writing) return this.writing;
    if (this.savedRevision >= this.revision) return;

    this.writing = this.drain();
    try {
      await this.writing;
    } finally {
      this.writing = null;
    }
  };

  private async drain(): Promise<void> {
    while (this.savedRevision < this.requestedRevision) {
      const revision = this.revision;
      const content = this.snapshot.text;
      if (content === null) return;
      this.publish({ status: "saving", error: null });
      try {
        const saved = await this.gateway.save(this.projectId, content);
        this.savedRevision = revision;
        if (revision === this.revision) {
          this.clearDraft();
          this.publish({ status: "saved", savedAt: saved.updatedAt, error: null, recovered: false, draftStored: false });
        } else {
          // A confirmação só pertence à revisão enviada, não ao texto digitado depois.
          this.publish({ status: "pending", savedAt: saved.updatedAt });
        }
      } catch (error) {
        this.publish({ status: "error", error: error instanceof Error ? error.message : String(error) });
        return;
      }
    }
  }
}

export function createNotesSessions(gateway: NotesGateway, storage: NotesDraftStorage | null) {
  const sessions = new Map<string, ProjectNotesSession>();
  return (projectId: string): ProjectNotesSession => {
    let session = sessions.get(projectId);
    if (!session) {
      session = new ProjectNotesSession(projectId, gateway, storage);
      sessions.set(projectId, session);
    }
    return session;
  };
}
