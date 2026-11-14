import { describe, expect, it, vi } from "vitest";
import { LatestRequest } from "../../src/renderer/lib/latestRequest";

function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe("respostas de busca", () => {
  it("uma consulta lenta não substitui a resposta mais recente", async () => {
    const guard = new LatestRequest();
    const old = pending<string>();
    const receive = vi.fn();
    const fail = vi.fn();
    const first = guard.run(() => old.promise, receive, fail);
    await guard.run(async () => "recente", receive, fail);
    old.resolve("antiga");
    await first;
    expect(receive.mock.calls).toEqual([["recente"]]);
    expect(fail).not.toHaveBeenCalled();
  });

  it("limpar ou fechar descarta resultados e erros em trânsito", async () => {
    const guard = new LatestRequest();
    const old = pending<string>();
    const receive = vi.fn();
    const fail = vi.fn();
    const loading = guard.run(() => old.promise, receive, fail);
    guard.invalidate();
    old.resolve("não mostrar");
    await loading;
    const error = pending<string>();
    const failing = guard.run(() => error.promise, receive, fail);
    guard.invalidate();
    error.reject(new Error("resposta de uma busca fechada"));
    await failing;
    expect(receive).not.toHaveBeenCalled();
    expect(fail).not.toHaveBeenCalled();
  });
});
