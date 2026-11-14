import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectNote } from "../../src/shared/types";
import { createNotesSessions, NOTE_DEBOUNCE_MS, type NotesDraftStorage } from "../../src/renderer/lib/projectNotes";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function memoryStorage(): NotesDraftStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return { values, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: (key) => { values.delete(key); } };
}

const note = (content: string, projectId = "a"): ProjectNote => ({ projectId, content, updatedAt: "2026-11-14T12:00:00.000Z" });

function setup(storage = memoryStorage()) {
  const gateway = { get: vi.fn(async (id: string) => note("original", id)), save: vi.fn(async (id: string, content: string) => note(content, id)) };
  const sessionFor = createNotesSessions(gateway, storage);
  return { gateway, sessionFor, session: sessionFor("a"), storage };
}

afterEach(() => vi.useRealTimers());

describe("notas por projeto", () => {
  it("faz flush ao fechar antes dos 700 ms e conserva o rascunho até a confirmação", async () => {
    vi.useFakeTimers();
    const { session, gateway, storage } = setup();
    await session.load();
    const saved = deferred<ProjectNote>();
    gateway.save.mockImplementationOnce(() => saved.promise);
    session.edit("feito antes de fechar");
    await vi.advanceTimersByTimeAsync(100);
    expect(gateway.save).not.toHaveBeenCalled();
    expect(storage.values.size).toBe(1);
    const closing = session.flush();
    expect(gateway.save).toHaveBeenCalledWith("a", "feito antes de fechar");
    expect(session.getSnapshot().status).toBe("saving");
    saved.resolve(note("feito antes de fechar"));
    await closing;
    expect(session.getSnapshot().status).toBe("saved");
    expect(storage.values.size).toBe(0);
    await vi.advanceTimersByTimeAsync(NOTE_DEBOUNCE_MS);
    expect(gateway.save).toHaveBeenCalledTimes(1);
  });

  it("uma resposta antiga não limpa o rascunho nem marca uma edição nova como salva", async () => {
    vi.useFakeTimers();
    const { session, gateway, storage } = setup();
    await session.load();
    const first = deferred<ProjectNote>();
    gateway.save.mockImplementationOnce(() => first.promise);
    session.edit("primeira");
    const writing = session.flush();
    session.edit("segunda");
    first.resolve(note("primeira"));
    await writing;
    expect(session.getSnapshot()).toMatchObject({ text: "segunda", status: "pending", draftStored: true });
    expect([...storage.values.values()][0]).toContain("segunda");
    await vi.advanceTimersByTimeAsync(NOTE_DEBOUNCE_MS);
    expect(gateway.save.mock.calls.map((call) => call[1])).toEqual(["primeira", "segunda"]);
    expect(session.getSnapshot().status).toBe("saved");
  });

  it("fechar durante uma gravação drena a versão mais recente em série, inclusive ao reabrir", async () => {
    const { session, sessionFor, gateway } = setup();
    await session.load();
    const first = deferred<ProjectNote>();
    const second = deferred<ProjectNote>();
    gateway.save.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    session.edit("um");
    const initialSave = session.flush();
    session.edit("dois");
    const closing = session.flush();
    expect(sessionFor("a")).toBe(session);
    expect(gateway.save).toHaveBeenCalledTimes(1);
    first.resolve(note("um"));
    await Promise.resolve();
    expect(gateway.save).toHaveBeenCalledTimes(2);
    expect(session.getSnapshot()).toMatchObject({ text: "dois", status: "saving" });
    second.resolve(note("dois"));
    await Promise.all([initialSave, closing]);
    expect(sessionFor("a").getSnapshot()).toMatchObject({ text: "dois", status: "saved" });
  });

  it("falha preserva o rascunho e repetir grava a versão atual", async () => {
    const { session, gateway, storage } = setup();
    await session.load();
    gateway.save.mockRejectedValueOnce(new Error("disco cheio"));
    session.edit("não perder");
    await session.flush();
    expect(session.getSnapshot()).toMatchObject({ text: "não perder", status: "error", error: "disco cheio", draftStored: true });
    expect(storage.values.size).toBe(1);
    await session.flush();
    expect(session.getSnapshot()).toMatchObject({ text: "não perder", status: "saved", error: null });
    expect(storage.values.size).toBe(0);
  });

  it("recupera o rascunho em uma sessão nova e salva inclusive uma nota apagada", async () => {
    const storage = memoryStorage();
    const original = setup(storage);
    await original.session.load();
    original.gateway.save.mockRejectedValue(new Error("offline"));
    original.session.edit("");
    await original.session.flush();
    const recovered = setup(storage);
    expect(recovered.session.getSnapshot()).toMatchObject({ text: "", recovered: true, draftStored: true });
    await recovered.session.load();
    expect(recovered.session.getSnapshot()).toMatchObject({ text: "", status: "pending" });
    await recovered.session.flush();
    expect(recovered.gateway.save).toHaveBeenCalledWith("a", "");
    expect(storage.values.size).toBe(0);
  });

  it("falha na leitura não inventa nota vazia nem sobrescreve o banco", async () => {
    const { session, gateway } = setup();
    gateway.get.mockRejectedValueOnce(new Error("indisponível"));
    await session.load();
    expect(session.getSnapshot()).toMatchObject({ text: null, status: "error" });
    expect(gateway.save).not.toHaveBeenCalled();
    await session.flush();
    expect(session.getSnapshot()).toMatchObject({ text: "original", status: "saved" });
    expect(gateway.save).not.toHaveBeenCalled();
  });

  it("separa notas e confirmações entre projetos", async () => {
    const { session, sessionFor, gateway } = setup();
    const other = sessionFor("b");
    await Promise.all([session.load(), other.load()]);
    session.edit("nota A");
    other.edit("nota B");
    await Promise.all([session.flush(), other.flush()]);
    expect(gateway.save.mock.calls).toEqual(expect.arrayContaining([["a", "nota A"], ["b", "nota B"]]));
    expect(session.getSnapshot().text).toBe("nota A");
    expect(other.getSnapshot().text).toBe("nota B");
  });

  it("uma leitura em trânsito não substitui o texto recuperado e editado", async () => {
    const storage = memoryStorage();
    storage.setItem("qrz.notes.draft.a", JSON.stringify({ version: 1, content: "rascunho" }));
    const { session, gateway } = setup(storage);
    const reading = deferred<ProjectNote>();
    gateway.get.mockImplementationOnce(() => reading.promise);
    const opening = session.load();
    session.edit("rascunho atualizado");
    reading.resolve(note("banco antigo"));
    await opening;
    expect(session.getSnapshot()).toMatchObject({ text: "rascunho atualizado", status: "pending", ready: true });
    await session.flush();
    expect(gateway.save).toHaveBeenCalledWith("a", "rascunho atualizado");
  });

  it("mantém o texto em memória se o armazenamento local estiver indisponível", async () => {
    const gateway = { get: async () => note("original"), save: vi.fn(async () => { throw new Error("offline"); }) };
    const session = createNotesSessions(gateway, { getItem: () => null, setItem: () => { throw new Error("sem espaço"); }, removeItem: () => undefined })("a");
    await session.load();
    session.edit("continua na sessão");
    await session.flush();
    expect(session.getSnapshot()).toMatchObject({ text: "continua na sessão", status: "error", draftStored: false });
  });
});
