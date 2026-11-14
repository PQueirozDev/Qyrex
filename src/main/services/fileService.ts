import fs from "node:fs";
import path from "node:path";
import {
  assertPathAllowed,
  assertPathAllowedAndExists,
  assertSafeName,
  getAllowedDirs,
  isWithin,
} from "../security/paths.js";
import type { DirEntry, EditableFile, FilePreview, SaveFileResult } from "../../shared/types.js";
import { tt } from "../i18n.js";

function toEntry(full: string, stat: fs.Stats): DirEntry {
  return {
    name: path.basename(full),
    path: full,
    isDirectory: stat.isDirectory(),
    size: stat.size,
    modifiedAt: stat.mtime.toISOString(),
  };
}

export function listDir(dirPath: string): DirEntry[] {
  const resolved = assertPathAllowedAndExists(dirPath);
  if (!fs.statSync(resolved).isDirectory()) throw new Error("O caminho não é uma pasta.");
  const entries: DirEntry[] = [];
  for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
    const full = path.join(resolved, entry.name);
    try {
      entries.push(toEntry(full, fs.statSync(full)));
    } catch {
      // Arquivo bloqueado/sem permissão (ex.: pagefile, link quebrado): ignora.
    }
  }
  return entries.sort((a, b) =>
    a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name, "pt-BR") : a.isDirectory ? -1 : 1
  );
}

export function createFolder(dirPath: string, name: string): DirEntry {
  const parent = assertPathAllowedAndExists(dirPath);
  const target = path.join(parent, assertSafeName(name));
  assertPathAllowed(target); // garante que o novo caminho ainda cai dentro da allowlist
  if (fs.existsSync(target)) throw new Error("Já existe um item com esse nome.");
  fs.mkdirSync(target);
  return toEntry(target, fs.statSync(target));
}

export function renameEntry(oldPath: string, newName: string): string {
  const resolvedOld = assertPathAllowedAndExists(oldPath);
  if (getAllowedDirs().some((root) => path.resolve(root) === resolvedOld)) {
    throw new Error("Não é possível renomear um diretório autorizado raiz.");
  }
  const newPath = path.join(path.dirname(resolvedOld), assertSafeName(newName));
  assertPathAllowed(newPath);
  if (fs.existsSync(newPath) && newPath.toLowerCase() !== resolvedOld.toLowerCase()) {
    throw new Error("Já existe um item com esse nome.");
  }
  fs.renameSync(resolvedOld, newPath);
  return newPath;
}

function uniqueDestination(destDir: string, name: string): string {
  let candidate = path.join(destDir, name);
  if (!fs.existsSync(candidate)) return candidate;
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  for (let i = 1; i < 1000; i++) {
    candidate = path.join(destDir, `${base} (${i > 1 ? tt("cópia {n}", { n: i }) : tt("cópia")})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  throw new Error("Não foi possível gerar um nome de destino livre.");
}

function assertNotIntoItself(source: string, destDir: string): void {
  if (isWithin(source, destDir)) throw new Error("Não é possível copiar/mover uma pasta para dentro dela mesma.");
}

export function copyEntry(sourcePath: string, destDir: string): string {
  const source = assertPathAllowedAndExists(sourcePath);
  const dest = assertPathAllowedAndExists(destDir);
  if (!fs.statSync(dest).isDirectory()) throw new Error("O destino precisa ser uma pasta.");
  assertNotIntoItself(source, dest);
  const target = uniqueDestination(dest, path.basename(source));
  assertPathAllowed(target);
  fs.cpSync(source, target, { recursive: true, errorOnExist: true, force: false });
  return target;
}

/** Ação sensível: requer confirmação no renderer (validada no handler IPC). */
export function moveEntry(sourcePath: string, destDir: string): string {
  const source = assertPathAllowedAndExists(sourcePath);
  const dest = assertPathAllowedAndExists(destDir);
  if (getAllowedDirs().some((root) => path.resolve(root) === source)) {
    throw new Error("Não é possível mover um diretório autorizado raiz.");
  }
  if (!fs.statSync(dest).isDirectory()) throw new Error("O destino precisa ser uma pasta.");
  assertNotIntoItself(source, dest);
  const target = path.join(dest, path.basename(source));
  assertPathAllowed(target);
  if (fs.existsSync(target)) throw new Error("Já existe um item com esse nome no destino.");
  try {
    fs.renameSync(source, target);
  } catch (err) {
    // Entre unidades diferentes rename falha (EXDEV): copia e remove a origem.
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
    fs.cpSync(source, target, { recursive: true, errorOnExist: true, force: false });
    fs.rmSync(source, { recursive: true });
  }
  return target;
}

/** Ação sensível: requer confirmação no renderer (validada no handler IPC). */
export function deleteEntry(targetPath: string): void {
  const resolved = assertPathAllowedAndExists(targetPath);
  if (getAllowedDirs().some((root) => path.resolve(root) === resolved)) {
    throw new Error("Um diretório autorizado raiz não pode ser excluído pelo Qyrex.");
  }
  fs.rmSync(resolved, { recursive: true, force: false });
}

// --- Preview -------------------------------------------------------------------

const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
};

const LANGUAGE_BY_EXT: Record<string, string> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".json": "json",
  ".md": "markdown",
  ".markdown": "markdown",
  ".html": "xml",
  ".htm": "xml",
  ".xml": "xml",
  ".css": "css",
  ".scss": "scss",
  ".py": "python",
  ".php": "php",
  ".java": "java",
  ".go": "go",
  ".rs": "rust",
  ".sql": "sql",
  ".sh": "bash",
  ".ps1": "powershell",
  ".yml": "yaml",
  ".yaml": "yaml",
  ".txt": "plaintext",
  ".env": "plaintext",
  ".log": "plaintext",
};

export function languageFor(filePath: string): string {
  return LANGUAGE_BY_EXT[path.extname(filePath).toLowerCase()] ?? "plaintext";
}

function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 8000));
  return sample.includes(0);
}

const MAX_TEXT_PREVIEW = 512 * 1024;
const MAX_IMAGE_PREVIEW = 8 * 1024 * 1024;

export function previewFile(filePath: string): FilePreview {
  const resolved = assertPathAllowedAndExists(filePath);
  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) throw new Error("Não é possível pré-visualizar uma pasta.");
  const ext = path.extname(resolved).toLowerCase();

  if (IMAGE_MIME[ext]) {
    if (stat.size > MAX_IMAGE_PREVIEW) return { kind: "too_large", size: stat.size };
    const data = fs.readFileSync(resolved).toString("base64");
    return { kind: "image", dataUrl: `data:${IMAGE_MIME[ext]};base64,${data}` };
  }

  const fd = fs.openSync(resolved, "r");
  try {
    const length = Math.min(stat.size, MAX_TEXT_PREVIEW);
    const buffer = Buffer.alloc(length);
    fs.readSync(fd, buffer, 0, length, 0);
    if (looksBinary(buffer)) return { kind: "binary", size: stat.size };
    return {
      kind: "text",
      language: languageFor(resolved),
      content: buffer.toString("utf-8"),
      truncated: stat.size > MAX_TEXT_PREVIEW,
    };
  } finally {
    fs.closeSync(fd);
  }
}

/** Leitura de texto para contexto da IA — só arquivos explicitamente anexados. */
export function readTextFile(filePath: string, maxBytes = 100_000): string {
  const preview = previewFile(filePath);
  if (preview.kind === "text") {
    const content = preview.content.length > maxBytes ? preview.content.slice(0, maxBytes) : preview.content;
    const truncated = preview.truncated || preview.content.length > maxBytes;
    return truncated ? `${content}\n[... arquivo truncado ...]` : content;
  }
  if (preview.kind === "image") return "[imagem — conteúdo binário não enviado]";
  return `[arquivo binário ou grande demais (${preview.size} bytes) — não enviado]`;
}

// --- Editor embutido ----------------------------------------------------------------

export const MAX_EDITABLE_BYTES = 5 * 1024 * 1024;
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

function assertEditableFile(filePath: string): { resolved: string; stat: fs.Stats } {
  // "arquivo.txt:fluxo" (alternate data stream do NTFS) nunca é um arquivo de texto do projeto.
  if (process.platform === "win32" && path.resolve(filePath).indexOf(":", 2) !== -1) throw new Error("Caminho inválido.");
  const resolved = assertPathAllowedAndExists(filePath);
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) throw new Error("Selecione um arquivo para editar.");
  return { resolved, stat };
}

/** Lê um arquivo de texto inteiro para o editor (sem truncar: editar um pedaço corromperia o arquivo). */
export function readForEdit(filePath: string): EditableFile {
  const { resolved, stat } = assertEditableFile(filePath);
  if (stat.size > MAX_EDITABLE_BYTES) {
    throw new Error(tt("Arquivo grande demais para o editor ({size} MB no máximo).", { size: MAX_EDITABLE_BYTES / 1024 / 1024 }));
  }
  const buffer = fs.readFileSync(resolved);
  if (looksBinary(buffer)) throw new Error("Arquivo binário — não dá para editar no Qyrex.");
  const bom = buffer.subarray(0, 3).equals(UTF8_BOM);
  let content: string;
  try {
    // Decodificação estrita: um arquivo em Latin-1/ANSI seria corrompido ao salvar como UTF-8.
    content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer.subarray(bom ? 3 : 0));
  } catch {
    throw new Error("O arquivo não está em UTF-8 — abra no VS Code para não corromper os acentos.");
  }
  const crlf = content.indexOf("\r\n");
  const lf = content.indexOf("\n");
  return {
    path: resolved,
    content,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    bom,
    eol: crlf !== -1 && crlf < lf ? "\r\n" : "\n",
  };
}

/**
 * Grava o texto no lugar (sem arquivo temporário + rename: preserva permissões
 * e hardlinks e não falha quando outro programa está com o arquivo aberto).
 * Se `expectedMtimeMs` não bater com o disco e não for `force`, nada é gravado.
 */
export function saveText(filePath: string, content: string, expectedMtimeMs: number | null, bom: boolean, force: boolean): SaveFileResult {
  const { resolved, stat } = assertEditableFile(filePath);
  const data = Buffer.from(content, "utf-8");
  if (data.length + (bom ? 3 : 0) > MAX_EDITABLE_BYTES) {
    throw new Error(tt("Arquivo grande demais para o editor ({size} MB no máximo).", { size: MAX_EDITABLE_BYTES / 1024 / 1024 }));
  }
  // `force` só pula a checagem de conflito; a allowlist acima vale sempre.
  if (!force && expectedMtimeMs !== null && stat.mtimeMs !== expectedMtimeMs) {
    return { status: "conflict", mtimeMs: stat.mtimeMs };
  }
  fs.writeFileSync(resolved, bom ? Buffer.concat([UTF8_BOM, data]) : data);
  const after = fs.statSync(resolved);
  return { status: "saved", mtimeMs: after.mtimeMs, size: after.size };
}

/** Cria um arquivo vazio (falha se já existir). */
export function createFile(dirPath: string, name: string): DirEntry {
  const parent = assertPathAllowedAndExists(dirPath);
  if (!fs.statSync(parent).isDirectory()) throw new Error("O caminho não é uma pasta.");
  const target = path.join(parent, assertSafeName(name));
  assertPathAllowed(target);
  try {
    fs.writeFileSync(target, "", { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new Error("Já existe um item com esse nome.");
    throw err;
  }
  return toEntry(target, fs.statSync(target));
}

// --- Busca ------------------------------------------------------------------------

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "release", "dist-electron", "__pycache__", ".venv", "vendor"]);

/**
 * Busca por nome dentro dos diretórios autorizados (ou de um deles).
 * Usa leitura assíncrona em lotes e cede o event loop durante a varredura.
 * Profundidade, quantidade de resultados e itens visitados continuam limitados.
 */
export async function searchFiles(query: string, root?: string, limit = 50): Promise<DirEntry[]> {
  const q = query.trim().toLowerCase();
  const resultLimit = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 50;
  if (q.length < 2 || resultLimit === 0) return [];
  const roots = root ? [assertPathAllowedAndExists(root)] : getAllowedDirs();
  const results: DirEntry[] = [];
  const seenDirectories = new Set<string>();
  let visited = 0;
  const MAX_VISITED = 20_000;
  const MAX_DEPTH = 6;

  const authorizedRealPath = async (target: string): Promise<string | null> => {
    const allowed = getAllowedDirs();
    if (!allowed.some((allowedRoot) => isWithin(allowedRoot, target))) return null;
    try {
      const [real, realRoots] = await Promise.all([
        fs.promises.realpath(target),
        Promise.all(allowed.map(async (dir) => {
          try { return await fs.promises.realpath(dir); } catch { return null; }
        })),
      ]);
      const current = getAllowedDirs();
      if (current.length !== allowed.length || current.some((dir, index) => dir !== allowed[index])) return null;
      return realRoots.some((allowedRoot) => allowedRoot !== null && isWithin(allowedRoot, real)) ? real : null;
    } catch {
      return null;
    }
  };

  const walk = async (dir: string, depth: number): Promise<void> => {
    if (results.length >= resultLimit || visited >= MAX_VISITED || depth > MAX_DEPTH) return;
    try {
      // Revalida o destino real de cada pasta; junctions e links descendentes não são seguidos.
      const real = await authorizedRealPath(dir);
      if (real === null) return;
      const identity = process.platform === "win32" ? real.toLowerCase() : real;
      if (seenDirectories.has(identity)) return;
      seenDirectories.add(identity);
      const entries = await fs.promises.opendir(dir);
      for await (const entry of entries) {
        if (results.length >= resultLimit || visited >= MAX_VISITED) return;
        visited++;
        if (visited % 128 === 0) await new Promise<void>((resolve) => setImmediate(resolve));
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (entry.name.toLowerCase().includes(q)) {
          try {
            const stat = await fs.promises.lstat(full);
            if (!stat.isSymbolicLink() && await authorizedRealPath(full)) {
              results.push(toEntry(full, stat));
            }
          } catch {
            // Ignora itens inacessíveis ou cuja autorização mudou durante a busca.
          }
        }
        if (entry.isDirectory() && !SKIP_DIRS.has(entry.name) && !entry.name.startsWith(".")) {
          const stat = await fs.promises.lstat(full).catch(() => null);
          if (stat?.isDirectory() && !stat.isSymbolicLink()) await walk(full, depth + 1);
        }
      }
    } catch {
      // Pastas removidas, protegidas ou desconectadas não interrompem as outras raízes.
    }
  };

  for (const r of roots) await walk(r, 0);
  return results;
}
