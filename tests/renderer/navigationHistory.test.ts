import { describe, expect, it } from "vitest";
import { moveNavigation, pushNavigation, type NavigationHistory } from "../../src/renderer/lib/navigationHistory";
const initial = (): NavigationHistory<string> => ({ entries: [{ page: "inicio", param: null }], index: 0 });
describe("histórico de navegação", () => {
  it("não repete a ação do parâmetro consumido ao voltar", () => {
    const history = pushNavigation(initial(), { page: "terminal", param: "p1" });
    const consumed = pushNavigation(history, { page: "terminal", param: null });
    expect(consumed.entries).toHaveLength(2);
    expect(moveNavigation(moveNavigation(consumed, -1), 1).entries[1].param).toBeNull();
  });
  it("descarta o futuro ao abrir um novo destino e respeita os limites", () => {
    const history = pushNavigation(pushNavigation(initial(), { page: "arquivos", param: null }), { page: "editor", param: "a.ts" });
    const next = pushNavigation(moveNavigation(history, -1), { page: "workspace", param: "p1" });
    expect(next.entries.map((entry) => entry.page)).toEqual(["inicio", "arquivos", "workspace"]);
    expect(moveNavigation(next, 1)).toBe(next);
    expect(moveNavigation(initial(), -1).index).toBe(0);
  });
});
