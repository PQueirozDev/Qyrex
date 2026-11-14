// Demo web do Qyrex (portfólio): a interface REAL do app, com `window.workspace`
// simulado. A simulação é instalada antes de importar o app.
import { resetDemo, workspaceMock } from "./workspaceMock";
import { CHANGELOG } from "../shared/changelog";

window.workspace = workspaceMock;

// Idioma pedido pelo portfólio (?lang=en).
const lang = new URLSearchParams(location.search).get("lang");
// Só reaplica quando o portfólio muda de idioma: a troca feita dentro da demo continua valendo.
if (lang && sessionStorage.getItem("qrz-demo-lang") !== lang) {
  sessionStorage.setItem("qrz-demo-lang", lang);
  localStorage.setItem("qrz.language", lang === "en" ? "en" : "pt");
  void workspaceMock.settings.update({ language: lang === "en" ? "en" : "pt" });
}

const en = (localStorage.getItem("qrz.language") ?? "pt") === "en";
const badge = document.createElement("div");
badge.className = "demo-badge";
badge.innerHTML = `<span class="demo-dot"></span><b>Demo ${CHANGELOG[0].version}</b><span>${en ? "sample data · changes last only this visit" : "dados fictícios · alterações valem só nesta visita"}</span><button type="button">${en ? "Reset" : "Restaurar"}</button>`;
badge.querySelector("button")!.addEventListener("click", resetDemo);
document.body.appendChild(badge);

async function openDemo() {
  const params = new URLSearchParams(location.search);
  const { PAGES, useUIStore } = await import("../renderer/stores/useUIStore");
  const requested = params.get("page");
  const target = PAGES.find((page) => page === (requested === "monitor" ? "processos" : requested));
  if (target) {
    const response = await workspaceMock.projects.list();
    const project = response.ok ? response.data.find((item) => item.id === params.get("project")) : undefined;
    let param: string | null = target === "processos" ? requested === "monitor" ? "monitor" : "processos" : null;
    if (project) {
      if (target === "arquivos") param = project.localPath;
      else if (["workspace", "terminal", "preview"].includes(target)) param = project.id;
      if (target === "processos") await workspaceMock.runner.start({ projectId: project.id, script: "dev" }, true);
      if (target === "workspace") {
        const { useWorkspaceStore } = await import("../renderer/stores/useWorkspaceStore");
        const { useEditorDock } = await import("../renderer/components/workspace/EditorDock");
        useWorkspaceStore.getState().openProject(project.id);
        useEditorDock.getState().openFile(project.id, `${project.localPath}\\README.md`);
      }
    }
    useUIStore.getState().navigate(target, param);
  }
  await import("../renderer/main");
}
void openDemo();
