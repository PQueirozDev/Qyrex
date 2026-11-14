type Handlers = { data: (data: string) => void; exit: (exitCode: number) => void };
type Buffered = { data: string; exitCode?: number };

/**
 * O prompt pode chegar antes da resposta de create(). Só guardamos esse intervalo
 * de abertura, com limites, nunca a saída de sessões encerradas ou desconhecidas.
 */
export class TerminalEvents {
  private handlers = new Map<string, Handlers>();
  private buffered = new Map<string, Buffered>();
  private retired = new Set<string>();
  private opening = 0;

  constructor(private readonly maxCharacters = 64 * 1024, private readonly maxPending = 8) {}

  get activeSessionCount(): number { return this.handlers.size; }
  get pendingSessionCount(): number { return this.buffered.size; }

  beginOpen(): () => void {
    this.opening++;
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      if (--this.opening === 0) this.buffered.clear();
    };
  }

  register(id: string, handlers: Handlers): () => void {
    this.retired.delete(id);
    this.handlers.set(id, handlers);
    const buffered = this.buffered.get(id);
    this.buffered.delete(id);
    if (buffered?.data) handlers.data(buffered.data);
    if (buffered?.exitCode !== undefined) this.exit(id, buffered.exitCode);
    return () => this.forget(id);
  }

  data(id: string, data: string): void {
    const handler = this.handlers.get(id);
    if (handler) { handler.data(data); return; }
    if (!this.opening || this.retired.has(id)) return;
    const buffered = this.buffer(id);
    // Saída posterior ao exit não pertence à sessão que será registrada.
    if (buffered.exitCode === undefined) buffered.data = (buffered.data + data).slice(-this.maxCharacters);
  }

  exit(id: string, exitCode: number): void {
    const handler = this.handlers.get(id);
    if (handler) {
      this.forget(id);
      handler.exit(exitCode);
    } else if (this.opening && !this.retired.has(id)) this.buffer(id).exitCode = exitCode;
    else this.forget(id);
  }

  forget(id: string): void {
    this.handlers.delete(id);
    this.buffered.delete(id);
    this.retired.add(id);
    if (this.retired.size > 128) this.retired.delete(this.retired.values().next().value!);
  }

  dispose(): void {
    this.handlers.clear();
    this.buffered.clear();
    this.retired.clear();
  }

  private buffer(id: string): Buffered {
    let entry = this.buffered.get(id);
    if (!entry) {
      if (this.buffered.size >= this.maxPending) this.buffered.delete(this.buffered.keys().next().value!);
      entry = { data: "" };
      this.buffered.set(id, entry);
    }
    return entry;
  }
}
