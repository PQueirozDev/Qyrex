import { filePathKey, isWithinFileRoot } from "./filesTree";

/** A próxima aba de um painel pertence ao mesmo projeto; as demais continuam abertas. */
export function nextEditorPath(tabs: readonly { path: string }[], closing: string, projectRoot?: string): string | null {
  const visible = projectRoot ? tabs.filter((tab) => isWithinFileRoot(tab.path, projectRoot)) : tabs;
  const index = visible.findIndex((tab) => filePathKey(tab.path) === filePathKey(closing));
  const rest = visible.filter((tab) => filePathKey(tab.path) !== filePathKey(closing));
  return rest[Math.min(Math.max(index, 0), rest.length - 1)]?.path ?? null;
}
