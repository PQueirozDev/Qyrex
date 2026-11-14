import { describe, expect, it } from "vitest";
import { createPreviewPreferencesStore, createPreviewStageOwnership, localPreviewUrl, normalizePreviewPreferences, previewPreferencesKey, readPreviewPreferences, writePreviewPreferences } from "../../src/renderer/lib/previewPreferences";

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

describe("preferências do Preview por projeto", () => {
  it("restaura URL, aparelho, rotação e zoom sem compartilhar preferências entre projetos", () => {
    const storage = memoryStorage();
    const api = normalizePreviewPreferences({ device: "phone", custom: [800, 600], rotated: true, zoom: "0.75", lastUrl: "http://localhost:3000/app" });
    const site = normalizePreviewPreferences({ device: "desktop", zoom: "1.25", lastUrl: "http://site.localhost:5173" });
    writePreviewPreferences("api", api, storage);
    writePreviewPreferences("site", site, storage);
    expect(readPreviewPreferences("api", storage)).toEqual(api);
    expect(readPreviewPreferences("site", storage)).toEqual(site);
    expect(readPreviewPreferences("novo", storage)).toEqual(normalizePreviewPreferences(null));
  });

  it("preserva o formato anterior no Preview geral sem atribuí-lo ao primeiro projeto", () => {
    const storage = memoryStorage();
    storage.setItem("qrz.preview", JSON.stringify({ device: "tablet", lastUrl: "http://localhost:8080" }));
    expect(readPreviewPreferences(null, storage)).toMatchObject({ device: "tablet", lastUrl: "http://localhost:8080/" });
    expect(readPreviewPreferences("api", storage)).toMatchObject({ device: "auto", lastUrl: null });
    expect(previewPreferencesKey("api/dev")).not.toBe(previewPreferencesKey("api%2Fdev"));
  });

  it("descarta URLs externas, protocolos impróprios e credenciais salvas", () => {
    for (const url of ["https://example.com", "http://localhost.evil.com", "http://localhost@evil.com", "http://usuario:senha@localhost:3000", "file:///C:/projeto/index.html", "javascript:alert(1)", "http://192.168.0.2:3000"]) {
      expect(localPreviewUrl(url), url).toBeNull();
      expect(normalizePreviewPreferences({ lastUrl: url }).lastUrl, url).toBeNull();
    }
    for (const url of ["http://localhost:5173/", "https://app.localhost:3000/rota?q=1#fim", "http://127.0.0.1:8080/", "http://[::1]:4321/"]) {
      expect(localPreviewUrl(url), url).toBe(url);
    }
  });

  it("valida dados antigos ou corrompidos antes de renderizar aparelhos e calcular zoom", () => {
    const base = normalizePreviewPreferences(null);
    expect(normalizePreviewPreferences({ device: "tv", custom: ["800", 600], rotated: "sim", zoom: "Infinity" })).toEqual(base);
    for (const custom of [[0, 600], [800, 4000], [Number.NaN, 600], [800], null]) {
      expect(normalizePreviewPreferences({ custom }).custom).toEqual([1024, 768]);
    }
    expect(normalizePreviewPreferences({ custom: [390.4, 844.4] }).custom).toEqual([390, 844]);
    const storage = memoryStorage();
    storage.setItem(previewPreferencesKey("api"), "{json quebrado");
    expect(readPreviewPreferences("api", storage)).toEqual(base);
  });

  it("continua utilizável quando o armazenamento local está indisponível", () => {
    const unavailable = { getItem: () => { throw new Error("indisponível"); }, setItem: () => { throw new Error("sem espaço"); } };
    expect(readPreviewPreferences("api", unavailable)).toEqual(normalizePreviewPreferences(null));
    expect(() => writePreviewPreferences("api", normalizePreviewPreferences({ device: "phone" }), unavailable)).not.toThrow();
  });

  it("sincroniza preferências entre o painel e a página do mesmo projeto, mesmo sem gravação disponível", () => {
    const store = createPreviewPreferencesStore({ getItem: () => null, setItem: () => { throw new Error("sem espaço"); } });
    const before = store.get("api");
    const other = store.get("site");
    let announced = 0;
    const unsubscribe = store.subscribe(() => { announced++; });
    store.update("api", { device: "tablet", zoom: "1.25" });
    expect(store.get("api")).toMatchObject({ device: "tablet", zoom: "1.25" });
    expect(store.get("api")).not.toBe(before);
    expect(store.get("site")).toBe(other);
    expect(announced).toBe(1);
    unsubscribe();
    store.update("api", { rotated: true });
    expect(announced).toBe(1);
  });
});

describe("posse da view nativa compartilhada", () => {
  it("impede que o palco anterior esconda ou altere a view depois da troca de projeto", () => {
    const ownership = createPreviewStageOwnership();
    const first = Symbol("projeto A"), next = Symbol("projeto B");
    ownership.claim(first);
    expect(ownership.owns(first)).toBe(true);
    ownership.claim(next);
    expect(ownership.owns(first)).toBe(false);
    expect(ownership.release(first)).toBe(false);
    expect(ownership.owns(next)).toBe(true);
    expect(ownership.release(next)).toBe(true);
    expect(ownership.owns(next)).toBe(false);
  });
});
