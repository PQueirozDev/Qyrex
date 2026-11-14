// E2E do Qyrex: sobe o servidor de simulação das APIs, o Vite e o Electron
// (perfil temporário, DevTools Protocol na porta 9223) e percorre os fluxos
// reais pela interface: integrações, chat, Council, uso, GitHub, Spotify,
// Google Agenda, git, terminal, CRUDs e a interface em inglês.
//
// Uso: npm run e2e            (E2E_SHOTS=<pasta> salva screenshots)
// O app só aceita o desvio de APIs fora do instalador e para 127.0.0.1.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startMockServer } from "./mock-server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CDP_PORT = 9223;
const DEV_PORT = Number(process.env.QYREX_DEV_PORT ?? 5173);
if (!Number.isInteger(DEV_PORT) || DEV_PORT < 1024 || DEV_PORT > 65535) throw new Error("QYREX_DEV_PORT deve ser uma porta entre 1024 e 65535.");
const SHOTS = process.env.E2E_SHOTS ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const problems = [];
let failed = 0;

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? "✔" : "✘"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer().once("error", () => resolve(false)).once("listening", () => s.close(() => resolve(true)));
    s.listen(port, "127.0.0.1");
  });
}

async function waitTcp(port, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const ok = await new Promise((resolve) => {
      const s = net.connect(port, "localhost").once("connect", () => (s.end(), resolve(true))).once("error", () => resolve(false));
    });
    if (ok) return;
    await sleep(300);
  }
  throw new Error(`porta ${port} não abriu`);
}

// ---------- preparação ----------
for (const port of [DEV_PORT, CDP_PORT, 43821]) {
  if (!(await portFree(port))) {
    console.error(`A porta ${port} está em uso. Feche o que estiver nela (outro dev server/instância de teste) e rode de novo.`);
    process.exit(2);
  }
}

console.log("Compilando o processo main...");
execFileSync(process.execPath, [path.join(ROOT, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.main.json"], { cwd: ROOT, stdio: "inherit" });
execFileSync(process.execPath, [path.join(ROOT, "scripts/copy-migrations.mjs")], { cwd: ROOT, stdio: "inherit" });

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "qrz-e2e-"));
const PROFILE = path.join(TMP, "perfil");
const WORK = path.join(TMP, "trabalho");
const PROJECT = path.join(WORK, "demo");
const TMP_NAME = path.basename(TMP);
fs.mkdirSync(PROJECT, { recursive: true });
fs.writeFileSync(path.join(PROJECT, "README.md"), "# Demo E2E\n\nConteúdo secreto-e2e para anexo.\n");
const git = (...args) => execFileSync("git", args, { cwd: PROJECT, encoding: "utf8" }).trim();
git("init", "-q", "-b", "main");
git("config", "user.email", "e2e@qyrex.local");
git("config", "user.name", "Qyrex E2E");
git("add", "-A");
git("commit", "-q", "-m", "Primeiro commit");

const mock = await startMockServer();
const API = `http://127.0.0.1:${mock.port}`;
console.log(`Mock das APIs em ${API} | perfil ${PROFILE}`);

const children = [];
function cleanup() {
  for (const c of children) {
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { stdio: "ignore" });
      else c.kill("SIGKILL");
    } catch {
      /* já saiu */
    }
  }
  mock.server.close();
}
process.on("exit", cleanup);
process.on("SIGINT", () => process.exit(130));

const vite = spawn(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "--port", String(DEV_PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
children.push(vite);
await waitTcp(DEV_PORT);

const electronExe = (await import("electron")).default;
const appEnv = { ...process.env, QYREX_TEST_API: API, QYREX_DEV_PORT: String(DEV_PORT) };
delete appEnv.ELECTRON_RUN_AS_NODE;
const app = spawn(electronExe, [".", `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${CDP_PORT}`], {
  cwd: ROOT,
  env: appEnv,
  stdio: ["ignore", "pipe", "pipe"],
});
children.push(app);
let mainLog = "";
app.stdout.on("data", (d) => (mainLog += d));
app.stderr.on("data", (d) => (mainLog += d));

// ---------- DevTools Protocol ----------
let ws;
let seq = 0;
const pending = new Map();

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.startsWith(`http://localhost:${DEV_PORT}`));
      if (!page) throw new Error("sem página");
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        ws.addEventListener("open", resolve);
        ws.addEventListener("error", reject);
      });
      ws.addEventListener("message", (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) {
          pending.get(m.id)(m);
          pending.delete(m.id);
        } else if (m.method === "Runtime.exceptionThrown") {
          problems.push(`EXCEPTION: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
        } else if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) {
          const text = m.params.args.map((a) => a.value ?? a.description).join(" ");
          // Aviso padrão do Electron em dev (CSP com unsafe-inline por causa do HMR do Vite).
          if (!/Electron Security Warning|Download the React DevTools/.test(text)) problems.push(`console.${m.params.type}: ${text.slice(0, 300)}`);
        }
      });
      await send("Runtime.enable");
      await send("Page.enable");
      await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      return;
    } catch {
      await sleep(500);
    }
  }
  throw new Error(`sem conexão com o DevTools do app
${mainLog.slice(-3000)}`);
}

const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });

async function ev(expr) {
  const res = await send("Runtime.evaluate", { expression: `(async () => { ${HELPERS}; ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text);
  return res.result?.result?.value;
}

// Funções usadas dentro da página.
const HELPERS = `
  const visible = (el) => !!el && el.getClientRects().length > 0;
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)].filter(visible);
  const textOf = (el) => (el?.textContent ?? "").replace(/\\s+/g, " ").trim();
  const findButton = (label, root = document) =>
    $$("button", root).filter(visible).find((b) => textOf(b) === label || b.getAttribute("aria-label") === label || b.title === label) ??
    $$("button", root).filter(visible).find((b) => textOf(b).includes(label));
  const cardOf = (title) => $$("p").filter(visible).find((p) => textOf(p) === title)?.closest(".card-interactive") ?? null;
  const dialog = () => $$("[role=dialog]").filter(visible).pop() ?? null;
  const setSelect = (sel, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    setter.call(sel, value);
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  };
`;

async function waitFor(expr, { timeout = 10_000, label = expr } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      // Elementos do DOM não atravessam o CDP por valor: vira true.
      last = await ev(`const v = (${expr}); return v instanceof Node ? true : v;`);
      if (last) return last;
    } catch (err) {
      last = err.message;
    }
    await sleep(200);
  }
  throw new Error(`tempo esgotado esperando: ${label} (último: ${JSON.stringify(last)?.slice(0, 200)})`);
}

async function click(label, scopeExpr = "document") {
  const ok = await ev(`const b = findButton(${JSON.stringify(label)}, ${scopeExpr}); if (!b) return false; if (b.disabled) return "disabled"; b.click(); return true;`);
  if (ok !== true) throw new Error(`botão "${label}" ${ok === "disabled" ? "desabilitado" : "não encontrado"}`);
  await sleep(150);
}

/** Foca o elemento e digita como um usuário (dispara os eventos do React). */
async function type(selectorExpr, text, { enter = false } = {}) {
  const ok = await ev(`const el = ${selectorExpr}; if (!el) return false; el.focus(); if (el.select) el.select(); return true;`);
  if (!ok) throw new Error(`campo não encontrado: ${selectorExpr}`);
  await send("Input.insertText", { text });
  if (enter) {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  }
  await sleep(100);
}

const nav = async (label) => {
  const r = await ev(`const b = $$("aside nav button").find((e) => textOf(e) === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true;`);
  if (!r) throw new Error(`item "${label}" não está na barra lateral`);
  await waitFor(`$$("aside nav button[aria-current=page]").some(b => textOf(b) === ${JSON.stringify(label)})`, { label: `navegação para ${label}` });
  await sleep(700);
};

async function shot(name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const res = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(res.result.data, "base64"));
}

async function step(name, fn) {
  const before = problems.length;
  try {
    const detail = await fn();
    const newProblems = problems.slice(before);
    check(name, newProblems.length === 0, [detail, ...newProblems].filter(Boolean).join(" | "));
  } catch (err) {
    check(name, false, err.message);
    if (SHOTS) {
      const html = await ev(`return document.body.outerHTML`).catch(() => "");
      fs.mkdirSync(SHOTS, { recursive: true });
      fs.writeFileSync(path.join(SHOTS, `falha-${name.replace(/[^\w]+/g, "-")}.html`), html);
    }
    await shot(`falha-${name.replace(/[^\w]+/g, "-")}`);
  }
}

const mockLog = () => fetch(`${API}/__log`).then((r) => r.json());
const mockCalls = async (re) => (await mockLog()).filter((l) => re.test(`${l.method} ${l.path}`));

// ---------- fluxos ----------
await connect();
await waitFor(`document.querySelector("#root")?.children.length > 0`, { timeout: 30_000, label: "app renderizar" });

await step("perfil de teste (pasta autorizada, onboarding)", async () => {
  const r = await ev(`
    const w = window.workspace;
    const a = await w.settings.addAllowedDir(${JSON.stringify(WORK)});
    const s = await w.settings.update({ onboardingCompleted: true, userName: "E2E" });
    return [a.ok || a.error, s.ok || s.error].join(",");`);
  await send("Page.reload");
  await sleep(2000);
  await waitFor(`$$("aside nav button").length > 5`, { label: "barra lateral" });
  const discord = await ev(`return (await window.workspace.discord.status()).data`);
  if (discord !== "disabled") throw new Error(`Discord deveria ficar desligado no modo de teste (está ${discord})`);
  return r;
});

await step("integrações de IA conectadas pela UI (Claude, OpenAI, Gemini)", async () => {
  await nav("Integrações");
  for (const [title, key] of [["Claude (Anthropic)", "sk-ant-e2e"], ["OpenAI", "sk-e2e-openai"], ["Gemini (Google)", "AIza-e2e-0123456789"]]) {
    await waitFor(`cardOf(${JSON.stringify(title)})`, { label: `card ${title}` });
    // Claude e OpenAI mostram primeiro "Usar minha assinatura"; a API key fica atrás de "Usar API key".
    await ev(`const b = findButton("Usar API key", cardOf(${JSON.stringify(title)})); if (b) b.click(); return 1;`);
    await sleep(150);
    await type(`cardOf(${JSON.stringify(title)}).querySelector("input[type=password]")`, key);
    await click("Conectar", `cardOf(${JSON.stringify(title)})`);
    await waitFor(`textOf(cardOf(${JSON.stringify(title)})).includes("API key:")`, { label: `${title} conectado` });
  }
  const invalid = await ev(`return (await window.workspace.ai.connect("openai", "chave-invalida-e2e")).data`);
  if (invalid?.ok !== false) throw new Error("key inválida deveria ser recusada");
  const still = await ev(`return (await window.workspace.integrations.list()).data.find((i) => i.id === "openai").state`);
  if (still !== "connected") throw new Error(`key antiga deveria continuar valendo (estado: ${still})`);
  const masked = await ev(`return textOf(cardOf("OpenAI"))`);
  if (masked.includes("sk-e2e-openai")) throw new Error("key aparece inteira na tela");
  return "keys mascaradas; key inválida recusada";
});

await step("GitHub conectado pela UI", async () => {
  await type(`cardOf("GitHub").querySelector("input[type=password]")`, "github_pat_e2e_0123456789abcdef");
  await click("Conectar", `cardOf("GitHub")`);
  await waitFor(`textOf(cardOf("GitHub")).includes("qrz-e2e")`, { label: "login do GitHub" });
});

await step("Google Agenda: OAuth (PKCE + loopback) e sincronização", async () => {
  await type(`cardOf("Google Agenda").querySelector("input:not([type=password])")`, "e2e.apps.googleusercontent.com");
  await type(`cardOf("Google Agenda").querySelector("input[type=password]")`, "GOCSPX-e2e");
  await click("Conectar", `cardOf("Google Agenda")`);
  await waitFor(`findButton("Testar / Sincronizar", cardOf("Google Agenda"))`, { timeout: 15_000, label: "Google conectado" });
  const token = await mockCalls(/POST \/google\/token/);
  if (!token.length) throw new Error("não trocou o código pelo token");
});

await step("Spotify (opcional): OAuth (PKCE + loopback) e controles pela Web API", async () => {
  await type(`cardOf("Spotify").querySelector("input")`, "spotify-client-e2e");
  await click("Conectar", `cardOf("Spotify")`);
  await waitFor(`textOf(cardOf("Spotify")).includes("Conta: Ouvinte E2E")`, { timeout: 15_000, label: "conta Spotify" });
  const track = await ev(`return (await window.workspace.spotify.playback()).data?.track`);
  if (track !== "Faixa de Teste") throw new Error(`faixa: ${track}`);
  await ev(`await window.workspace.spotify.control("next"); await window.workspace.spotify.control("pause"); return 1;`);
  const player = await (await fetch(`${API}/__player`)).json();
  if (player.isPlaying || player.track !== 1) throw new Error(`mock: ${JSON.stringify(player)}`);
  await shot("integracoes");
  return "próxima e pausar";
});

await step("mini player lê a mídia do Windows (sem controlar a música de quem roda o teste)", async () => {
  const res = await ev(`const r = await window.workspace.media.state(); return { ok: r.ok, title: r.data?.title ?? null }`);
  if (!res.ok) throw new Error("media:state falhou");
  const expected = res.title ?? "Nada tocando agora";
  await waitFor(`textOf(document.querySelector("aside")).includes(${JSON.stringify(expected)})`, { timeout: 10_000, label: "mini player" });
  const bad = await ev(`return (await window.workspace.media.control("rm -rf")).ok`);
  if (bad !== false) throw new Error("ação de mídia fora da lista foi aceita");
  return res.title ? "tocando: " + res.title : "nada tocando";
});

await step("projeto com repositório GitHub: issues e PRs no painel", async () => {
  const r = await ev(`
    const res = await window.workspace.projects.create({ name: "Demo E2E", localPath: ${JSON.stringify(PROJECT)}, githubUrl: "https://github.com/qrz/demo" });
    return res.ok || res.error;`);
  if (r !== true) throw new Error(String(r));
  await nav("Projetos");
  await waitFor(`$$("p").some((p) => textOf(p) === "Demo E2E")`, { label: "card do projeto" });
  await click("Detalhes");
  await waitFor(`textOf(document.querySelector("[data-drawer]")).includes("Bug no login")`, { timeout: 15_000, label: "issues do GitHub" });
  const txt = await ev(`return textOf(document.querySelector("[data-drawer]"))`);
  if (!txt.includes("PR: melhora o README")) throw new Error("PR não apareceu");
  const issuesPart = txt.slice(txt.indexOf("Issues abertas"));
  if (issuesPart.includes("PR: melhora o README")) throw new Error("PR listado também como issue");
  await shot("projeto-github");
  return "2 issues + 1 PR";
});

await step("commit pelo painel do projeto (com confirmação)", async () => {
  fs.writeFileSync(path.join(PROJECT, "novo.txt"), "alteração do E2E\n");
  await click("Atualizar", `document.querySelector("[data-drawer]")`);
  await waitFor(`textOf(document.querySelector("[data-drawer]")).includes("1 alterado")`, { label: "status git com alteração" });
  await type(`document.querySelector("[data-drawer]").querySelector("[placeholder='Mensagem do commit']")`, "Commit pelo E2E");
  await click("Commit", `document.querySelector("[data-drawer]")`);
  await waitFor(`$$("[role=dialog]").some((d) => textOf(d).includes("Criar commit?"))`, { label: "confirmação do commit" });
  await click("Commitar", `$$("[role=dialog]").find((d) => textOf(d).includes("Criar commit?"))`);
  await waitFor(`textOf(document.querySelector("[data-drawer]")).includes("Limpo")`, { label: "git limpo após commit" });
  const last = git("log", "-1", "--pretty=%s");
  if (last !== "Commit pelo E2E") throw new Error(`último commit: ${last}`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  return last;
});

const chatBox = `document.querySelector("section textarea")`;
const lastAssistant = `textOf($$("section .prose, section [data-role=assistant]").pop())`;

await step("chat com Claude: streaming e resposta salva", async () => {
  await nav("IA");
  await click("Nova conversa");
  await waitFor(`dialog() && textOf(dialog()).includes("Começar")`, { label: "diálogo nova conversa" });
  await ev(`const sel = $$("select", dialog()).find((s) => [...s.options].some((o) => o.textContent === "Demo E2E")); setSelect(sel, [...sel.options].find((o) => o.textContent === "Demo E2E").value); return 1;`);
  await click("Começar", `dialog()`);
  await waitFor(`${chatBox}`, { label: "caixa de mensagem" });
  await type(chatBox, "Olá, tudo bem?", { enter: true });
  await waitFor(`textOf(document.querySelector("section")).includes("Resposta do Claude para: Olá, tudo bem?")`, { timeout: 15_000, label: "resposta do Claude" });
  await waitFor(`findButton("Regenerar resposta")`, { label: "fim do streaming" });
  const conv = await ev(`const c = (await window.workspace.ai.conversations.list()).data[0]; return (await window.workspace.ai.messages.list(c.id)).data.map((m) => m.role).join(",")`);
  if (conv !== "user,assistant") throw new Error(`mensagens salvas: ${conv}`);
  return conv;
});

await step("comando sugerido pela IA: diálogo de permissão e execução", async () => {
  await type(chatBox, "me passe um comando", { enter: true });
  await waitFor(`findButton("Executar")`, { timeout: 15_000, label: "botão Executar" });
  await click("Executar");
  await waitFor(`dialog() && textOf(dialog()).includes("Write-Output 'qyrex-ok'")`, { label: "diálogo de permissão" });
  const risk = await ev(`return textOf(dialog())`);
  await click("Permitir uma vez", `dialog()`);
  await waitFor(`textOf(document.querySelector("section")).includes("Código de saída 0")`, { timeout: 20_000, label: "saída do comando" });
  const out = await ev(`return textOf(document.querySelector("section"))`);
  if (!out.includes("qyrex-ok")) throw new Error("saída do comando não apareceu");
  return risk.match(/Risco: \S+/)?.[0] ?? "";
});

await step("regenerar resposta", async () => {
  const before = (await mockCalls(/POST \/anthropic\/v1\/messages/)).length;
  await click("Regenerar resposta");
  await waitFor(`findButton("Regenerar resposta")`, { timeout: 15_000, label: "nova resposta" });
  const after = (await mockCalls(/POST \/anthropic\/v1\/messages/)).length;
  if (after !== before + 1) throw new Error(`chamadas ${before} -> ${after}`);
});

await step("interromper resposta em andamento", async () => {
  await type(chatBox, "responda devagar", { enter: true });
  await waitFor(`textOf(document.querySelector("section")).includes("palavra3")`, { timeout: 15_000, label: "stream lento começar" });
  await click("Interromper");
  await waitFor(`findButton("Enviar")`, { label: "streaming parar" });
  await sleep(800);
  const txt = await ev(`return textOf(document.querySelector("section"))`);
  if (txt.includes("palavra199")) throw new Error("stream não foi interrompido");
  return "parou antes do fim";
});

await step("anexar arquivo do projeto à mensagem", async () => {
  await click("Anexar");
  await waitFor(`dialog() && textOf(dialog()).includes("README.md")`, { label: "lista de arquivos" });
  await ev(`$$("div", dialog()).find((d) => d.children.length >= 2 && textOf(d).startsWith("README.md")).click(); return 1;`);
  await click("Confirmar anexos", `dialog()`);
  await waitFor(`textOf(document.querySelector("section")).includes("Serão enviados:")`, { label: "chip do anexo" });
  await type(chatBox, "leia o anexo", { enter: true });
  await waitFor(`findButton("Regenerar resposta")`, { timeout: 15_000, label: "resposta com anexo" });
  const msgs = await ev(`const c = (await window.workspace.ai.conversations.list()).data[0]; return (await window.workspace.ai.messages.list(c.id)).data.filter((m) => m.role === "user").pop()`);
  if (!msgs.attachedFiles?.some((f) => f.name === "README.md")) throw new Error("anexo não registrado na mensagem");
  return "README.md anexado";
});

await step("AI Council com 3 providers + síntese", async () => {
  await click("AI Council");
  await waitFor(`$$("input[type=checkbox]").filter((c) => c.checked).length === 3`, { label: "3 providers marcados" });
  await type(`$$("textarea").find((t) => t.placeholder.startsWith("Pergunta para o conselho"))`, "Qual a melhor stack?");
  await click("Perguntar ao conselho");
  await waitFor(`dialog() && textOf(dialog()).includes("Enviar para 3")`, { label: "confirmação de 3 providers" });
  await click("Enviar para 3", `dialog()`);
  await waitFor(`$$("span").filter((s) => textOf(s) === "Pronto").length >= 3`, { timeout: 20_000, label: "3 respostas prontas" });
  const txt = await ev(`return textOf(document.querySelector("section"))`);
  for (const p of ["Resposta do Claude", "Resposta do GPT", "Resposta do Gemini"]) if (!txt.includes(p)) throw new Error(`faltou: ${p}`);
  await click("Sintetizar respostas");
  await waitFor(`textOf(document.querySelector("section")).includes("Síntese do")`, { timeout: 15_000, label: "síntese" });
  await shot("council");
});

await step("aba Uso registra tokens reais dos 3 providers", async () => {
  await click("Uso");
  await waitFor(`textOf(document.querySelector("section")).includes("claude-opus-5")`, { label: "tabela por modelo" });
  const s = await ev(`return (await window.workspace.ai.usage.summary(30)).data`);
  const providers = new Set(s.byModel.map((m) => m.provider));
  if (providers.size < 3) throw new Error(`providers no uso: ${[...providers]}`);
  if (!(s.totals.inputTokens > 0 && s.totals.outputTokens > 0)) throw new Error("tokens zerados");
  const gpt = s.byModel.find((m) => m.provider === "openai");
  // prompt_tokens 120 com 20 em cache: 100 de entrada normal + 20 de leitura de cache por chamada.
  if (gpt.inputTokens % 100 !== 0 || gpt.cacheReadTokens % 20 !== 0 || gpt.cacheReadTokens === 0) throw new Error(`tokens do GPT deveriam vir do chunk de usage, veio ${JSON.stringify(gpt)}`);
  await shot("uso");
  return `${s.totals.requests} req, ${s.totals.inputTokens} in / ${s.totals.outputTokens} out`;
});

await step("Agenda mostra eventos do Google (sem os cancelados) e cria evento", async () => {
  await nav("Agenda");
  await waitFor(`textOf(document.querySelector("main")).includes("Reunião Google E2E")`, { label: "evento do Google" });
  const txt = await ev(`return textOf(document.querySelector("main"))`);
  if (txt.includes("Cancelado")) throw new Error("evento cancelado apareceu");
  await click("Novo evento");
  await waitFor(`dialog()`, { label: "form do evento" });
  await type(`dialog().querySelector("input[placeholder='Título do evento']")`, "Evento criado no E2E");
  await click("Criar evento", `dialog()`);
  await waitFor(`textOf(document.querySelector("main")).includes("Evento criado no E2E")`, { label: "evento novo na agenda" });
  await shot("agenda");
});

await step("Notion: conectar, buscar, ler, criar página e mandar para a IA", async () => {
  await nav("Integrações");
  await waitFor(`cardOf("Notion")`, { label: "card do Notion" });
  const bad = await ev(`return (await window.workspace.notion.connect("token-qualquer")).ok`);
  if (bad !== false) throw new Error("token fora do formato foi aceito");
  await type(`cardOf("Notion").querySelector("input[type=password]")`, "ntn_e2e0123456789abcdefghijklmnop");
  await click("Conectar", `cardOf("Notion")`);
  await waitFor(`textOf(cardOf("Notion")).includes("Workspace E2E")`, { label: "workspace do Notion" });
  const masked = await ev(`return textOf(cardOf("Notion"))`);
  if (masked.includes("0123456789abcdef")) throw new Error("token aparece inteiro na tela");

  await nav("Notion");
  await waitFor(`textOf(document.querySelector("main")).includes("Briefing E2E")`, { label: "página na lista" });
  await click("Briefing E2E");
  await waitFor(`textOf(document.querySelector("main")).includes("Vender assinaturas de café pelo site.")`, { timeout: 30_000, label: "conteúdo da página (Markdown carregado sob demanda)" });

  await click("Subpágina");
  await waitFor(`dialog() && textOf(dialog()).includes("Nova página no Notion")`, { label: "diálogo de nova página" });
  await ev(`const sel = dialog().querySelector("select"); setSelect(sel, "22222222-2222-4222-8222-222222222222"); return 1;`);
  await type(`dialog().querySelector("input.input")`, "Página criada pelo E2E");
  await type(`dialog().querySelector("textarea")`, "# Resumo\n- [ ] Revisar layout");
  await click("Criar página", `dialog()`);
  await sleep(1200);
  const created = await (await fetch(`${API}/__notion`)).json();
  if (created?.parent?.database_id !== "22222222-2222-4222-8222-222222222222") throw new Error(`pai errado: ${JSON.stringify(created?.parent)}`);
  if (!created.properties?.Tarefa) throw new Error("título não foi na propriedade de título do banco (Tarefa)");
  if (created.children?.[0]?.type !== "heading_1" || created.children?.[1]?.type !== "to_do") throw new Error("conteúdo não virou blocos");

  await nav("Notion");
  await waitFor(`textOf(document.querySelector("main")).includes("Briefing E2E")`, { label: "lista de novo" });
  await click("Briefing E2E");
  await waitFor(`findButton("Perguntar à IA") && !findButton("Perguntar à IA").disabled`, { label: "botão Perguntar à IA" });
  await click("Perguntar à IA");
  await waitFor(`(document.querySelector("section textarea")?.value ?? "").includes("Vender assinaturas de café")`, { timeout: 10_000, label: "rascunho no chat com o conteúdo" });
  return "conectado, lido, criado no banco e enviado para a IA";
});

await step("Tarefas: criar pelo campo rápido", async () => {
  await nav("Tarefas");
  await type(`$$("input").find((i) => i.placeholder.startsWith("Adicionar tarefa"))`, "Tarefa do E2E", { enter: true });
  await waitFor(`textOf(document.querySelector("main")).includes("Tarefa do E2E")`, { label: "tarefa criada" });
  const id = await ev(`return (await window.workspace.tasks.list({})).data.find((t) => t.title === "Tarefa do E2E")?.id ?? null`);
  if (!id) throw new Error("tarefa não salva no banco");
});

await step("Tarefas: excluir pelo diálogo de edição", async () => {
  await type(`$$("input").find((i) => i.placeholder.startsWith("Adicionar tarefa"))`, "Tarefa para excluir", { enter: true });
  await waitFor(`findButton("Tarefa para excluir", document.querySelector("main"))`, { label: "tarefa na lista" });
  await click("Tarefa para excluir", `document.querySelector("main")`);
  await waitFor(`dialog() && findButton("Excluir", dialog())`, { label: "botão Excluir no diálogo" });
  await click("Excluir", `dialog()`);
  // Diálogo de confirmação por cima do formulário.
  await waitFor(`textOf(dialog()).includes("Essa ação não pode ser desfeita")`, { label: "confirmação" });
  await click("Excluir", `dialog()`);
  await waitFor(`!textOf(document.querySelector("main")).includes("Tarefa para excluir") && !dialog()`, { label: "tarefa sumiu e diálogo fechou" });
  const still = await ev(`return (await window.workspace.tasks.list({})).data.some((t) => t.title === "Tarefa para excluir")`);
  if (still) throw new Error("tarefa continua no banco");
});

await step("Projetos: excluir pelo menu do card sem apagar a pasta", async () => {
  const dir = path.join(WORK, "descartavel");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "manter.txt"), "não pode sumir");
  const r = await ev(`const res = await window.workspace.projects.create({ name: "Projeto para excluir", localPath: ${JSON.stringify(dir)} }); return res.ok || res.error;`);
  if (r !== true) throw new Error(String(r));
  await nav("Projetos");
  await waitFor(`$$("p").some((p) => textOf(p) === "Projeto para excluir")`, { label: "card do projeto" });
  const clicked = await ev(`
    const card = $$("p").find((p) => textOf(p) === "Projeto para excluir").closest(".card-interactive");
    const menu = $$("button", card).find((x) => x.getAttribute("aria-label") === "Mais opções");
    if (!menu) return false; menu.click(); return true;`);
  if (!clicked) throw new Error("menu do card não encontrado");
  // A exclusão fica no menu "⋯" do card (2.2), longe do clique acidental.
  await waitFor(`$$("button").some((b) => textOf(b) === "Excluir projeto")`, { label: "item do menu" });
  await ev(`$$("button").find((b) => textOf(b) === "Excluir projeto").click(); return true;`);
  await waitFor(`textOf(dialog()).includes("Nenhum arquivo da pasta é excluído")`, { label: "confirmação" });
  await click("Excluir", `dialog()`);
  await waitFor(`!$$("p").some((p) => textOf(p) === "Projeto para excluir") && !dialog()`, { label: "card sumiu" });
  const still = await ev(`return (await window.workspace.projects.list()).data.some((p) => p.name === "Projeto para excluir")`);
  if (still) throw new Error("projeto continua no banco");
  if (!fs.existsSync(path.join(dir, "manter.txt"))) throw new Error("a pasta do projeto foi apagada");
  return "cadastro excluído, pasta intacta";
});

await step("Preview: abre servidor local isolado e recusa endereço externo", async () => {
  await nav("Preview");
  const external = await ev(`return (await window.workspace.preview.open("https://example.com/")).ok`);
  if (external !== false) throw new Error("abriu endereço externo");
  const url = `${API}/github/user`;
  const st = await ev(`return (await window.workspace.preview.open(${JSON.stringify(url)})).data`);
  if (!st?.open || st.error) throw new Error(`preview não abriu: ${JSON.stringify(st)}`);
  await waitFor(`!!document.querySelector("[data-preview-frame]")`, { label: "palco do preview" });
  // Entra na própria página do preview (alvo separado no DevTools) e confere o isolamento.
  const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
  const target = targets.find((t) => t.url.startsWith(url));
  if (!target) throw new Error("alvo do preview não encontrado no DevTools");
  const isolated = await new Promise((resolve, reject) => {
    const sock = new WebSocket(target.webSocketDebuggerUrl);
    const timer = setTimeout(() => reject(new Error("CDP do preview sem resposta")), 8000);
    sock.onopen = () =>
      sock.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "[typeof window.workspace, typeof require, typeof process].join()", returnByValue: true } }));
    sock.onmessage = (m) => {
      const msg = JSON.parse(String(m.data));
      if (msg.id !== 1) return;
      clearTimeout(timer);
      sock.close();
      resolve(msg.result?.result?.value);
    };
  });
  if (isolated !== "undefined,undefined,undefined") throw new Error(`a página do preview vê APIs do app: ${isolated}`);
  await ev(`await window.workspace.preview.close(); return 1`);
  return "localhost aberto sem window.workspace/require/process; externo recusado";
});

await step("Runner + Monitor: roda processo real, mede a árvore e encerra", async () => {
  const projectId = await ev(`return (await window.workspace.projects.list()).data.find((p) => !p.archivedAt)?.id ?? null`);
  if (!projectId) throw new Error("sem projeto para rodar");
  // Sem confirmação o main recusa.
  const refused = await ev(`return (await window.workspace.runner.start({ projectId: ${JSON.stringify(projectId)}, command: "node -v" }, false)).ok`);
  if (refused !== false) throw new Error("runner rodou sem confirmação");
  const proc = await ev(`return (await window.workspace.runner.start({ projectId: ${JSON.stringify(projectId)}, command: "node -e \\"console.log('qyrex-runner-ok'); setInterval(() => {}, 1000)\\"" }, true)).data`);
  if (!proc?.id) throw new Error("runner não iniciou");
  await waitFor(`(await window.workspace.runner.output(${JSON.stringify(proc.id)})).data.includes("qyrex-runner-ok")`, { timeout: 20_000, label: "saída do processo" });
  await nav("Processos");
  await ev(`await window.workspace.runner.monitor(); return 1`);
  await sleep(1500);
  const sample = await ev(`return (await window.workspace.runner.monitor()).data`);
  const mine = sample?.processes?.find((p) => p.runnerId === proc.id);
  if (!(sample?.memTotal > 0) || !(sample?.app?.memory > 0)) throw new Error(`leitura do sistema inválida: ${JSON.stringify(sample)}`);
  if (!mine || mine.memory <= 0 || mine.processCount < 2) throw new Error(`árvore do processo não medida: ${JSON.stringify(mine)}`);
  await ev(`await window.workspace.runner.stop(${JSON.stringify(proc.id)}); return 1`);
  await waitFor(`(await window.workspace.runner.list()).data.find((p) => p.id === ${JSON.stringify(proc.id)})?.status === "stopped"`, { timeout: 15_000, label: "processo encerrado" });
  return `árvore com ${mine.processCount} processos, ${Math.round(mine.memory / 1e6)} MB; encerrada`;
});

await step("Workspace: abre projeto, troca layout, salva e mantém o terminal", async () => {
  const project = await ev(`return (await window.workspace.projects.list()).data.find((p) => !p.archivedAt) ?? null`);
  if (!project) throw new Error("sem projeto");
  await nav("Workspace");
  await waitFor(`$$("main button").some((b) => textOf(b).includes(${JSON.stringify(project.name)})) || $$("[role=tab]").some((t) => textOf(t).includes(${JSON.stringify(project.name)}))`, { label: "projeto na lista" });
  await ev(`const b = $$("main button").find((x) => textOf(x).includes(${JSON.stringify(project.name)})); if (b) b.click(); return 1;`);
  // Layout padrão (Desenvolvimento): terminal num grupo, abas de painéis.
  await waitFor(`$$("[role=tab]").some((t) => textOf(t) === "Terminal")`, { label: "aba Terminal do workspace" });
  await ev(`$$("[role=tab]").find((t) => textOf(t) === "Terminal").click(); return 1;`);
  await waitFor(`!!document.querySelector("main .xterm")`, { timeout: 15_000, label: "terminal do workspace" });
  await waitFor(`!!document.querySelector('[data-workspace-panel="terminal"] .xterm-helper-textarea')`, { timeout: 15_000, label: "sessão do painel" });
  await ev(`window.__workspaceTerminal=document.querySelector('[data-workspace-panel="terminal"] .xterm');return 1;`);
  await sleep(1800);
  await type(`document.querySelector('[data-workspace-panel="terminal"] .xterm-helper-textarea')`, '$qyrexContinuity = "qyrex-session-preserved"', { enter: true });
  await sleep(500);
  // Preset Git pelo menu de layouts.
  await ev(`$$("button").find((b) => b.getAttribute("aria-label") === "Layouts").click(); return 1;`);
  await waitFor(`$$("button").some((b) => textOf(b).startsWith("Git ·"))`, { label: "menu de layouts" });
  await ev(`$$("button").find((b) => textOf(b).startsWith("Git ·")).click(); return 1;`);
  const saved = await ev(`return JSON.parse(localStorage.getItem("qrz.ws.layout." + ${JSON.stringify(project.id)}))`);
  const flat = JSON.stringify(saved);
  if (!flat.includes('"git"') || saved.kind !== "split") throw new Error(`layout não salvo: ${flat}`);
  if (!await ev(`return document.querySelector('[data-workspace-panel="terminal"] .xterm')===window.__workspaceTerminal`)) throw new Error("terminal remontou ao trocar preset");
  await type(`document.querySelector('[data-workspace-panel="terminal"] .xterm-helper-textarea')`, 'echo $qyrexContinuity', { enter: true });
  await waitFor(`(textOf(document.querySelector('[data-workspace-panel="terminal"] .xterm-rows')).match(/qyrex-session-preserved/g)??[]).length>=2`, { timeout: 10_000, label: "variável preservada na mesma PTY" });
  await ev(`const {useWorkspaceStore}=await import('/stores/useWorkspaceStore.ts');const {findGroupWith}=await import('/lib/workspaceLayout.ts');const ws=useWorkspaceStore.getState();const layout=ws.layoutOf(${JSON.stringify(project.id)});ws.move(${JSON.stringify(project.id)},'terminal',findGroupWith(layout,'files').id,'bottom');return 1;`);
  await sleep(300);
  if (!await ev(`return document.querySelector('[data-workspace-panel="terminal"] .xterm')===window.__workspaceTerminal&&window.__workspaceTerminal.isConnected`)) throw new Error("terminal remontou ao mover entre grupos");
  const session = await ev(`return JSON.parse(localStorage.getItem("qrz.ws.session"))`);
  if (!session?.open?.includes(project.id)) throw new Error("sessão não salva");
  // Notas: fechar imediatamente após digitar deve concluir a gravação pendente.
  await ev(`const {useWorkspaceStore}=await import('/stores/useWorkspaceStore.ts');useWorkspaceStore.getState().openPanel(${JSON.stringify(project.id)},'notes');return 1;`);
  await waitFor(`!!document.querySelector('[data-workspace-panel="notes"] textarea')`, { label: "notas do projeto" });
  await type(`document.querySelector('[data-workspace-panel="notes"] textarea')`, "nota do E2E");
  await ev(`const {useWorkspaceStore}=await import('/stores/useWorkspaceStore.ts');useWorkspaceStore.getState().close(${JSON.stringify(project.id)},'notes');return 1;`);
  await waitFor(`(await window.workspace.notes.get(${JSON.stringify(project.id)})).data.content==='nota do E2E'`, { label: "nota salva ao fechar antes do debounce" });
  const note = await ev(`return (await window.workspace.notes.get(${JSON.stringify(project.id)})).data.content`);
  if (note !== "nota do E2E") throw new Error("nota não salva");
  await ev(`$$("[role=tab]").find((t) => textOf(t).includes(${JSON.stringify(project.name)}))?.querySelector("button[aria-label^='Fechar']")?.click(); return 1;`);
  return "mesma PTY após preset/movimento; nota salva ao fechar; layout persistido";
});

await step("Editor no Workspace: edição compartilhada entre painéis e página", async () => {
  const project = await ev(`return (await window.workspace.projects.list()).data.find((p)=>!p.archivedAt)`);
  await nav("Workspace");
  await ev(`const {useWorkspaceStore}=await import('/stores/useWorkspaceStore.ts');const ws=useWorkspaceStore.getState();ws.openProject(${JSON.stringify(project.id)});ws.applyPreset(${JSON.stringify(project.id)},'dev');return 1;`);
  await waitFor(`$$("[role=treeitem]").some(b=>b.title===${JSON.stringify(path.join(PROJECT, "README.md"))})`, { timeout: 15_000, label: "README na árvore do Workspace" });
  await ev(`$$("[role=treeitem]").find(b=>b.title===${JSON.stringify(path.join(PROJECT, "README.md"))}).click();return 1;`);
  await waitFor(`!!document.querySelector('[data-workspace-panel="editor"] .monaco-editor textarea')`, { timeout: 30_000, label: "Monaco dentro do Workspace" });
  await waitFor(`$$("aside nav button[aria-current=page]").some(b=>textOf(b)==='Workspace')`, { label: "editor não saiu do Workspace" });
  await ev(`window.__sharedEditor=document.querySelector('[data-shared-editor] .monaco-editor');return 1;`);
  await ev(`const {monaco}=await import('/lib/monaco.ts');const editor=monaco.editor.getEditors()[0];editor.focus();editor.trigger('keyboard','type',{text:'Edicao compartilhada 2.4 '});return 1;`);
  await waitFor(`textOf(document.querySelector('[data-shared-editor]')).includes('arquivo não salvo')`, { label: "alteração pendente" });
  await nav("Editor");
  if (!await ev(`return document.querySelector('[data-shared-editor] .monaco-editor')===window.__sharedEditor`)) throw new Error("Monaco foi recriado ao mudar de destino");
  const state = await ev(`const {monaco}=await import('/lib/monaco.ts');const models=monaco.editor.getModels().filter(m=>m.uri.fsPath.endsWith('README.md'));return {count:models.length,content:models[0]?.getValue()};`);
  if (state.count !== 1 || !state.content.includes('Edicao compartilhada 2.4')) throw new Error("modelo duplicado ou edição perdida");
  await click("Voltar", `document.querySelector('header.drag-region')`);
  await waitFor(`$$("aside nav button[aria-current=page]").some(b=>textOf(b)==='Workspace')`, { label: "voltar ao Workspace" });
  await waitFor(`!!document.querySelector('[data-workspace-panel="editor"] .monaco-editor')`, { label: "editor voltou para o painel" });
  await click("Salvar", `document.querySelector('[data-shared-editor]')`);
  await waitFor(`(await window.workspace.files.readForEdit(${JSON.stringify(path.join(PROJECT, "README.md"))})).data.content.includes('Edicao compartilhada 2.4')`, { label: "arquivo salvo pelo mesmo editor" });
  await shot('workspace-editor');
  return "um único Monaco/modelo, rascunho preservado e salvo no Workspace";
});

await step("Arquivos: navegar na pasta autorizada", async () => {
  await nav("Arquivos");
  await waitFor(`textOf(document.querySelector("main")).includes("demo")`, { label: "pasta demo" });
  const outside = await ev(`return (await window.workspace.files.list(${JSON.stringify(os.homedir())})).ok`);
  if (outside !== false) throw new Error("listou pasta fora da allowlist");
  await waitFor(`!!document.querySelector('[role=tree]')`, { label: "árvore de arquivos" });
  await waitFor(`$$("[role=treeitem]").some(b=>b.title===${JSON.stringify(PROJECT)})`, { label: "projeto na árvore" });
  await ev(`$$("[role=treeitem]").find(b=>b.title===${JSON.stringify(PROJECT)}).click(); return 1;`);
  await waitFor(`$$("[role=treeitem]").some(b=>b.title===${JSON.stringify(path.join(PROJECT, "README.md"))})`, { label: "arquivo na árvore" });
  await ev(`const file=$$("[role=treeitem]").find(b=>b.title===${JSON.stringify(path.join(PROJECT, "README.md"))});file.focus();file.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return 1;`);
  await waitFor(`$$("[role=treeitem][aria-selected=true]").some(b=>b.title.endsWith("README.md"))`, { label: "arquivo selecionado por teclado" });
  await ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));return 1;`);
  if (!await ev(`return document.activeElement.title===${JSON.stringify(PROJECT)}`)) throw new Error("seta para esquerda não voltou à pasta");
  // Mover um arquivo deve atualizar tanto o destino quanto a origem já expandida.
  const destination = path.join(PROJECT, "destino");
  await ev(`await window.workspace.files.createFolder(${JSON.stringify(PROJECT)},'destino');return 1;`);
  await click("Atualizar");
  await waitFor(`$$("[role=treeitem]").some(b=>b.title===${JSON.stringify(destination)})`, { label: "pasta de destino" });
  await ev(`const name=$$('main p').find(p=>textOf(p)==='README.md');name.closest('.group').querySelector('button').click();return 1;`);
  await click("Recortar (mover)");
  await ev(`$$("[role=treeitem]").find(b=>b.title===${JSON.stringify(destination)}).click();return 1;`);
  await click("Colar");
  await waitFor(`!!document.querySelector('[role=dialog]')`, { label: "confirmar movimento" });
  await click("Mover", `document.querySelector('[role=dialog]')`);
  await waitFor(`$$("[role=treeitem]").some(b=>b.title===${JSON.stringify(path.join(destination, "README.md"))})&&!$$("[role=treeitem]").some(b=>b.title===${JSON.stringify(path.join(PROJECT, "README.md"))})`, { label: "origem e destino atualizados" });
  await click("Recolher tudo");
  if (!await ev(`return $$("[role=treeitem][aria-expanded=true]").length===0`)) throw new Error("árvore não recolhida");
  await nav("Projetos");
  await click("Voltar", `document.querySelector('header.drag-region')`);
  await waitFor(`$$("aside nav button[aria-current=page]").some(b=>textOf(b)==='Arquivos')`, { label: "histórico de Arquivos" });
  if (!await ev(`return $$("[role=treeitem][aria-expanded=true]").length===0&&textOf(document.querySelector('main')).includes('destino')`)) throw new Error("contexto de Arquivos perdido ao voltar");
  return "árvore, seleção por teclado e permissões ok";
});

await step("Início: organizar widgets e abrir o Workspace salvo", async () => {
  await nav("Início");
  await waitFor(`!!findButton("Organizar")`, { label: "organizar Início" });
  const before = await ev(`return $$("[data-widget]").map(el=>el.dataset.widget)`);
  await click("Organizar");
  await waitFor(`!!findButton("Salvar organização")`, { label: "modo organizar" });
  const first = before[0];
  await click("Amplo", `document.querySelector('[data-widget="${first}"]')`);
  await click("Mover para baixo", `document.querySelector('[data-widget="${first}"]')`);
  await click("Salvar organização");
  await waitFor(`!findButton("Salvar organização")`, { label: "organização salva" });
  const prefs = await ev(`return (await window.workspace.settings.get()).data.dashboard`);
  if (prefs.sizes?.[first] !== "wide" || prefs.order.indexOf(first) <= prefs.order.indexOf(before[1])) throw new Error("organização não persistida");
  await nav("Projetos"); await nav("Início");
  const after = await ev(`return $$("[data-widget]").map(el=>el.dataset.widget)`);
  if (after[1] !== first) throw new Error("ordem mudou após navegar");
  await click("Organizar");
  await click("Mover para cima", `document.querySelector('[data-widget="${first}"]')`);
  await ev(`const handle=document.querySelector('[data-widget="${first}"] button[draggable]');handle.focus();handle.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));return 1;`);
  if ((await ev(`return $$("[data-widget]").map(el=>el.dataset.widget)`)).at(-1) !== first) throw new Error("teclado não moveu o widget para o fim");
  await ev(`document.querySelector('[data-widget="${first}"] button[draggable]').dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:new DataTransfer()}));return 1;`);
  await ev(`const target=document.querySelector('[data-widget]');target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));return 1;`);
  if ((await ev(`return $$("[data-widget]").map(el=>el.dataset.widget)`))[0] !== first) throw new Error("arrastar não moveu o widget para o início");
  await click("Cancelar");
  if ((await ev(`return $$("[data-widget]").map(el=>el.dataset.widget)`))[1] !== first) throw new Error("cancelar salvou o rascunho");
  const resume = await ev(`const label=$$("span").find(e=>textOf(e)==="Continuar de onde parou"); const b=label?.closest("button");if(b)b.click();return !!b;`);
  if (resume) await waitFor(`$$("aside nav button[aria-current=page]").some(b=>textOf(b)==="Workspace")`, { label: "retomada no Workspace" });
  return "tamanho e ordem salvos; cancelar e retomada ok";
});

await step("Terminal: executa comando no PowerShell", async () => {
  await nav("Terminal");
  await waitFor(`!!findButton("Novo terminal")`, { timeout: 15_000, label: "terminal pronto" });
  await click("Novo terminal");
  await waitFor(`$$(".xterm-helper-textarea").find(visible)`, { timeout: 15_000, label: "xterm" });
  await sleep(2500);
  await ev(`$$(".xterm-helper-textarea").find(visible).focus(); return 1;`);
  await send("Input.insertText", { text: "echo qrz-terminal-ok" });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitFor(`(textOf($$(".xterm-rows").find(visible)).match(/qrz-terminal-ok/g) ?? []).length >= 2`, { timeout: 15_000, label: "saída do terminal" });

  // Trocar de aba não pode fechar o shell: volta e a mesma sessão continua respondendo.
  await nav("Projetos");
  await sleep(800);
  await nav("Terminal");
  await waitFor(`/qrz-terminal-ok/.test(textOf($$(".xterm-rows").find(visible)))`, { timeout: 5_000, label: "terminal mantido após trocar de aba" });
  await ev(`$$(".xterm-helper-textarea").find(visible).focus(); return 1;`);
  await send("Input.insertText", { text: "echo qrz-still-open" });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitFor(`(textOf($$(".xterm-rows").find(visible)).match(/qrz-still-open/g) ?? []).length >= 2`, { timeout: 15_000, label: "sessão viva após trocar de aba" });
  await click("Novo terminal");
  await click("Novo terminal");
  await click("Todos os terminais lado a lado");
  await waitFor(`$$("main .xterm").filter(visible).length === 3`, { label: "três terminais na grade" });
  await sleep(800);
  const fills = await ev(`
    const terminals = $$("main .xterm").filter(visible).map(el => el.getBoundingClientRect());
    const grid = document.querySelector("main .grid.gap-px").getBoundingClientRect();
    const area = terminals.reduce((sum, r) => sum + r.width * r.height, 0);
    return area / (grid.width * grid.height);
  `);
  if (fills < 0.8) throw new Error(`grade com espaço vazio: ${(fills * 100).toFixed(1)}% ocupado`);
  return "sessão mantida ao trocar de aba";
});

await step("interface em inglês: sem texto em português", async () => {
  await nav("Configurações");
  // A página Configurações carrega sob demanda: espera o seletor de idioma aparecer.
  await waitFor(`!!document.querySelector('[data-language-option="en"]')`, { label: "seletor de idioma" });
  await ev(`document.querySelector('[data-language-option="en"]').click(); return 1;`);
  await sleep(3500);
  await connect();
  await waitFor(`$$("aside nav button").length > 5`, { label: "recarregar em inglês" });
  const SEEDED = ["e2e.apps.googleusercontent.com", "qyrex.pqueirozdev.com.br", "Português (Brasil)", "Bom dia! 3 tarefas para hoje.", "Demo E2E", "Tarefa do E2E", "Evento criado no E2E", "Reunião Google E2E", "Feriado E2E", "Faixa de Teste", "Segunda Faixa", "Banda E2E", "Álbum Simulado", "Ouvinte E2E", "Resposta do", "Síntese do", "Olá, tudo bem", "Conteúdo secreto", "Primeiro commit", "Commit pelo E2E", "Bug no login", "PR: melhora", "Adicionar modo escuro", "Repositório simulado", "Qual a melhor stack", "leia o anexo", "me passe um comando", "responda devagar"];
  // Inglês não tem acentos nem cedilha: qualquer um fora dos dados de teste é texto sem tradução.
  const PT = /[ãõçáéíóúâêôà]|\b(não|você|para|com|sem|mais|nenhum|nenhuma|tarefa|projeto|cliente|conectado|desconectado|erro)\b/i;
  const leftovers = {};
  for (const label of ["Home", "AI", "Projects", "Terminal", "Files", "Tasks", "Calendar", "Notion", "What's New", "Integrations", "Settings"]) {
    await nav(label);
    await sleep(900);
    const texts = await ev(`
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        if (!visible(n.parentElement) || n.parentElement.closest(".xterm, [data-changelog]")) continue;
        const t = n.textContent.trim();
        if (t.length > 1) out.push(t);
      }
      $$("[placeholder], [title], [aria-label]").filter(visible).forEach((el) => {
        for (const a of ["placeholder", "title", "aria-label"]) { const v = el.getAttribute(a); if (v) out.push(v); }
      });
      return out;`);
    const media = await ev(`const r = await window.workspace.media.state(); return r.data ? [r.data.title, r.data.artist, r.data.album] : []`);
    const bad = texts.filter((t) => PT.test(t) && !SEEDED.some((s) => t.includes(s)) && !media.some((m) => m && t.includes(m)) && !t.includes(TMP_NAME) && !/^[\w.-]+\.(com|dev|io)(\/\S*)?$/.test(t));
    if (bad.length) leftovers[label] = [...new Set(bad)].slice(0, 12);
    await shot(`en-${label.replace(/\W/g, "")}`);
  }
  if (Object.keys(leftovers).length) throw new Error(JSON.stringify(leftovers));
  await nav("Home"); await click("Arrange");
  if (await ev(`return $$("[data-widget] > [role=group]").some(el=>/Agenda de hoje|Tarefas|Atividade|Foco|Projetos recentes|Automações|Servidores ativos|Avisos importantes/.test(textOf(el)))`)) throw new Error("rótulos do modo Arrange em português");
  await click("Cancel");
  return "13 páginas";
});

await step("erros do processo main traduzidos para inglês", async () => {
  const err = await ev(`return (await window.workspace.files.list(${JSON.stringify(os.homedir())})).error`);
  if (!/^Access denied/.test(err ?? "")) throw new Error(`erro em inglês esperado, veio: ${err}`);
  return err.slice(0, 40);
});

// ---------- relatório ----------
console.log(`\n${results.length - failed}/${results.length} etapas OK`);
if (failed) {
  console.log("\nLog do processo main (fim):\n" + mainLog.split("\n").slice(-40).join("\n"));
}
if (process.env.E2E_KEEP) {
  console.log("E2E_KEEP: app aberto para inspeção (Ctrl+C encerra).");
  await new Promise(() => {});
}
cleanup();
await sleep(1500);
// O Electron de desenvolvimento cria um atalho "Electron" no menu Iniciar ao mostrar
// notificações; ele aparece na busca do Windows. Remove se apontar para este repositório.
try {
  const lnk = path.join(process.env.APPDATA ?? "", "Microsoft", "Windows", "Start Menu", "Programs", "Electron.lnk");
  if (fs.existsSync(lnk)) {
    // O .lnk guarda o caminho do alvo em ANSI e/ou UTF-16: procura nos dois.
    const raw = fs.readFileSync(lnk);
    const text = (raw.toString("latin1") + raw.toString("utf16le")).toLowerCase();
    if (text.includes(path.join(ROOT, "node_modules", "electron", "dist", "electron.exe").toLowerCase())) fs.rmSync(lnk);
  }
} catch {
  /* sem permissão ou atalho de outro programa: deixa como está */
}
try {
  fs.rmSync(TMP, { recursive: true, force: true });
} catch {
  /* arquivos presos pelo processo que acabou de fechar */
}
process.exit(failed ? 1 : 0);
