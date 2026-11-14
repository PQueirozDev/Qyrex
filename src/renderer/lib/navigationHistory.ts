export interface NavigationEntry<P extends string> { page: P; param: string | null }
export interface NavigationHistory<P extends string> { entries: NavigationEntry<P>[]; index: number }

/** Limpar um parâmetro consumido não cria uma visita; uma nova rota descarta o futuro. */
export function pushNavigation<P extends string>(history: NavigationHistory<P>, route: NavigationEntry<P>): NavigationHistory<P> {
  const current = history.entries[history.index];
  if (current?.page === route.page) {
    if (route.param === current.param) return history;
    // Parâmetros também disparam ações (ex.: criar terminal). Não repetir ao voltar.
    if (route.param === null) return { ...history, entries: history.entries.map((entry, index) => index === history.index ? route : entry) };
  }
  const entries = [...history.entries.slice(0, history.index + 1), route].slice(-60);
  return { entries, index: entries.length - 1 };
}

export function moveNavigation<P extends string>(history: NavigationHistory<P>, delta: -1 | 1): NavigationHistory<P> {
  const index = Math.max(0, Math.min(history.entries.length - 1, history.index + delta));
  return index === history.index ? history : { ...history, index };
}
