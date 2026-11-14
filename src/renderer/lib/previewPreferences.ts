export type PreviewDevice = "auto" | "desktop" | "tablet" | "phone" | "custom";
export const PREVIEW_ZOOMS = ["fit", "0.5", "0.75", "1", "1.25", "1.5"] as const;
export type PreviewZoom = (typeof PREVIEW_ZOOMS)[number];

export interface PreviewPreferences {
  device: PreviewDevice;
  custom: [number, number];
  rotated: boolean;
  zoom: PreviewZoom;
  lastUrl: string | null;
}

type PreferenceStorage = Pick<Storage, "getItem" | "setItem">;
const DEVICES: readonly PreviewDevice[] = ["auto", "desktop", "tablet", "phone", "custom"];

/** A preferência antiga continua pertencendo ao Preview geral, nunca a um projeto arbitrário. */
export function previewPreferencesKey(projectId?: string | null): string {
  return projectId ? `qrz.preview.project.${encodeURIComponent(projectId)}` : "qrz.preview";
}

/** Filtro do renderer; a autorização definitiva continua no previewService do main. */
export function localPreviewUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");
    return local && url.href.length <= 2000 ? url.href : null;
  } catch {
    return null;
  }
}

export function normalizePreviewPreferences(raw: unknown): PreviewPreferences {
  const value = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const custom = Array.isArray(value.custom) && value.custom.length === 2 && value.custom.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 200 && n <= 3840)
    ? value.custom.map(Math.round) as [number, number]
    : [1024, 768] as [number, number];
  return {
    device: DEVICES.includes(value.device as PreviewDevice) ? value.device as PreviewDevice : "auto",
    custom,
    rotated: typeof value.rotated === "boolean" ? value.rotated : false,
    zoom: PREVIEW_ZOOMS.includes(value.zoom as PreviewZoom) ? value.zoom as PreviewZoom : "fit",
    lastUrl: localPreviewUrl(value.lastUrl),
  };
}

export function readPreviewPreferences(projectId?: string | null, storage?: PreferenceStorage): PreviewPreferences {
  try {
    return normalizePreviewPreferences(JSON.parse((storage ?? localStorage).getItem(previewPreferencesKey(projectId)) ?? "null"));
  } catch {
    return normalizePreviewPreferences(null);
  }
}

export function writePreviewPreferences(projectId: string | null | undefined, prefs: PreviewPreferences, storage?: PreferenceStorage): void {
  try {
    (storage ?? localStorage).setItem(previewPreferencesKey(projectId), JSON.stringify(normalizePreviewPreferences(prefs)));
  } catch {
    // Sem armazenamento: as preferências continuam válidas na instância atual.
  }
}

/** O Preview geral e o painel do mesmo projeto compartilham as alterações na sessão. */
export function createPreviewPreferencesStore(storage?: PreferenceStorage) {
  const values = new Map<string, PreviewPreferences>();
  const listeners = new Set<() => void>();
  const get = (projectId?: string | null) => {
    const key = previewPreferencesKey(projectId);
    if (!values.has(key)) values.set(key, readPreviewPreferences(projectId, storage));
    return values.get(key)!;
  };
  return {
    get,
    update(projectId: string | null | undefined, patch: Partial<PreviewPreferences>) {
      const next = normalizePreviewPreferences({ ...get(projectId), ...patch });
      values.set(previewPreferencesKey(projectId), next);
      writePreviewPreferences(projectId, next, storage);
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** Só o palco visível mais recente pode posicionar a única view nativa. */
export function createPreviewStageOwnership() {
  let owner: symbol | null = null;
  return {
    claim(token: symbol) { owner = token; },
    owns(token: symbol) { return owner === token; },
    release(token: symbol) {
      if (owner !== token) return false;
      owner = null;
      return true;
    },
  };
}
