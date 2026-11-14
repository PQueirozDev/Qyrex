import { describe, expect, it } from "vitest";
import { nextEditorPath } from "../../src/renderer/lib/editorTabs";
const tabs = [{ path: "C:/A/one.ts" }, { path: "C:/B/other.ts" }, { path: "C:/A/two.ts" }];
describe("próxima aba do editor compartilhado", () => {
  it("mantém a seleção dentro do projeto ao fechar uma aba intercalada", () => {
    expect(nextEditorPath(tabs, "c:/a/one.ts", "C:/A")).toBe("C:/A/two.ts");
    expect(nextEditorPath(tabs, "C:/B/other.ts", "C:/B")).toBeNull();
  });
  it("na página Editor considera todas as abas e trata o último arquivo", () => {
    expect(nextEditorPath(tabs, "C:/A/one.ts")).toBe("C:/B/other.ts");
    expect(nextEditorPath([tabs[0]], tabs[0].path)).toBeNull();
  });
});
