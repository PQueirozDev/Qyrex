import { describe, expect, it, vi } from "vitest";
import { TerminalEvents } from "../../src/renderer/lib/terminalEvents";

const handlers = () => ({ data: vi.fn(), exit: vi.fn() });

describe("ciclo de eventos do terminal", () => {
  it("entrega o prompt que chega antes de create responder e depois libera os handlers no exit", () => {
    const events = new TerminalEvents();
    const finish = events.beginOpen();
    events.data("shell", "PS> ");
    const received = handlers();
    const unregister = events.register("shell", received);
    finish();
    expect(received.data).toHaveBeenCalledWith("PS> ");
    events.exit("shell", 0);
    expect(received.exit).toHaveBeenCalledTimes(1);
    expect(received.exit).toHaveBeenCalledWith(0);
    expect(events.activeSessionCount).toBe(0);
    unregister();
    events.data("shell", "late");
    expect(received.data).toHaveBeenCalledTimes(1);
    expect(events.pendingSessionCount).toBe(0);
  });

  it("não perde um exit que chega antes da resposta de create", () => {
    const events = new TerminalEvents();
    const finish = events.beginOpen();
    events.data("short", "output");
    events.exit("short", 7);
    events.data("short", "late");
    const received = handlers();
    events.register("short", received);
    finish();
    expect(received.data).toHaveBeenCalledTimes(1);
    expect(received.data).toHaveBeenCalledWith("output");
    expect(received.exit).toHaveBeenCalledTimes(1);
    expect(received.exit).toHaveBeenCalledWith(7);
    expect(events.activeSessionCount).toBe(0);
  });

  it("limita a saída inicial e a quantidade de sessões pendentes", () => {
    const events = new TerminalEvents(8, 2);
    const finish = events.beginOpen();
    events.data("first", "discarded");
    events.data("second", "data");
    events.data("third", "0123456789");
    expect(events.pendingSessionCount).toBe(2);
    const received = handlers();
    events.register("third", received);
    expect(received.data).toHaveBeenCalledWith("23456789");
    finish();
    expect(events.pendingSessionCount).toBe(0);
  });

  it("descarta dados desconhecidos e sessões fechadas mesmo durante outra abertura", () => {
    const events = new TerminalEvents();
    events.data("unknown", "ignored");
    expect(events.pendingSessionCount).toBe(0);
    events.register("closed", handlers())();
    const finish = events.beginOpen();
    events.data("closed", "late output");
    events.exit("closed", 0);
    expect(events.pendingSessionCount).toBe(0);
    finish();
    finish();
    const finishNext = events.beginOpen();
    events.data("next", "prompt");
    expect(events.pendingSessionCount).toBe(1);
    finishNext();
    expect(events.pendingSessionCount).toBe(0);
  });
});
