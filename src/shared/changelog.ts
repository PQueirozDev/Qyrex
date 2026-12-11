/**
 * Patch notes exibidas na aba "Novidades". A versão mais recente vem primeiro.
 * Ao publicar uma versão: bump no package.json + nova entrada aqui (pt e en).
 */
/** Compara versões "1.10.0" x "1.9.2" numericamente (negativo: a < b). Sufixos (-beta) são ignorados. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.split(/[-+]/)[0].split(".").map((n) => Number(n) || 0);
  const [pa, pb] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: { pt: string; en: string };
  sections: { kind: "new" | "improved" | "fixed" | "security"; items: { pt: string; en: string }[] }[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "2.4.0",
    date: "2026-11-14",
    title: { pt: "Qyrex 2.4: continue no seu fluxo", en: "Qyrex 2.4: stay in your flow" },
    sections: [
      { kind: "new", items: [
        { pt: "O Editor agora pode ficar no Workspace, junto dos arquivos, terminal e Preview. A página Editor e os painéis compartilham as mesmas abas, modelos e alterações pendentes.", en: "The Editor can now live in the Workspace alongside files, terminal and Preview. The Editor page and panels share the same tabs, models and pending changes." },
        { pt: "Voltar e Avançar no cabeçalho, com Alt+setas. Arquivos preserva a pasta, a busca, a seleção e os ramos abertos ao navegar para outra página.", en: "Back and Forward in the header, with Alt+arrows. Files preserves the folder, search, selection and expanded branches when navigating to another page." },
      ] },
      { kind: "improved", items: [
        { pt: "Reorganizar, dividir ou trocar layouts mantém o terminal e os painéis que continuam abertos. O terminal do Workspace respeita o shell escolhido nas configurações.", en: "Rearranging, splitting or switching layouts preserves the terminal and panels that remain open. The Workspace terminal respects the shell selected in settings." },
        { pt: "O Preview guarda a última URL e as preferências por projeto, com ação explícita para reabrir a página local.", en: "Preview remembers the last URL and preferences per project, with an explicit action to reopen the local page." },
        { pt: "Site preserva a composição Onsen anterior, com paisagem em pixel art animada e reativa ao cursor, capturas ampliáveis e demonstração contextual por recurso.", en: "The website keeps its previous Onsen composition, with an animated pixel art landscape that responds to the cursor, expandable screenshots and contextual demos for each feature." },
      ] },
      { kind: "fixed", items: [
        { pt: "Notas preserva o rascunho e conclui gravações pendentes ao fechar o painel. Respostas antigas de busca não substituem a consulta atual.", en: "Notes preserves drafts and completes pending saves when closing the panel. Older search responses no longer replace the current query." },
        { pt: "O terminal diferencia ausência de saída recente de conclusão do comando e libera registros de sessões encerradas.", en: "The terminal distinguishes a lack of recent output from command completion and releases records for ended sessions." },
        { pt: "Os limites da assinatura do Claude Code voltaram a aparecer: o formato novo do /usage, que mostra o tempo da janela no meio da linha, não era reconhecido.", en: "Claude Code subscription limits show up again: the new /usage format, which shows the window time in the middle of the line, was not recognized." },
      ] },
    ],
  },
  {
    version: "2.3.0",
    date: "2026-11-13",
    title: { pt: "Qyrex 2.3: seu espaço, do seu jeito", en: "Qyrex 2.3: your space, your way" },
    sections: [
      {
        kind: "new",
        items: [
          { pt: "Arquivos ganhou uma árvore de navegação com guias de hierarquia, seleção visível, recolher tudo e navegação por teclado. As pastas são carregadas somente quando abertas.", en: "Files now has a navigation tree with hierarchy guides, visible selection, collapse all and keyboard navigation. Folders load only when opened." },
          { pt: "Organize o Início diretamente na grade: arraste os widgets pela alça, mova pelas setas ou escolha tamanho compacto e amplo. Salve a organização ou cancele as alterações.", en: "Arrange Home directly in the grid: drag widgets by their handle, move them with the arrows or choose compact and wide sizes. Save the layout or cancel changes." },
          { pt: "Cada tema agora tem uma mini cena Onsen com a capivara, água, sol ou lua. As prévias mantêm as cores de cada tema e respeitam movimento reduzido.", en: "Each theme now has a mini Onsen scene with the capybara, water, sun or moon. Previews keep each theme's colors and respect reduced motion." },
        ],
      },
      {
        kind: "improved",
        items: [
          { pt: "Continuar de onde parou abre o Workspace salvo do projeto. Os atalhos de VS Code, terminal, editor e Explorer continuam disponíveis.", en: "Pick up where you left off opens the project's saved Workspace. VS Code, terminal, editor and Explorer shortcuts remain available." },
          { pt: "O site apresenta o fluxo em três etapas, com prévia sincronizada, mini cenas no seletor de temas e pontilhado reativo ao ponteiro, sem animação contínua em repouso.", en: "The website presents the workflow in three steps, with synchronized previews, mini scenes in the theme picker and pointer-reactive dithering without continuous idle animation." },
        ],
      },
    ],
  },
  {
    version: "2.2.0",
    date: "2026-11-13",
    title: { pt: "Qyrex 2.2: workspace, preview, monitor e cara nova", en: "Qyrex 2.2: workspace, preview, monitor and a new look" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Workspace por projeto: arquivos, terminal, Git, preview, IA, tarefas, notas, processos e monitor lado a lado. Divida, arraste abas entre painéis, maximize e escolha um layout pronto (Desenvolvimento, Debug, Git, Foco). Cada projeto guarda o seu, e vários projetos abrem em abas.",
            en: "Per-project Workspace: files, terminal, Git, preview, AI, tasks, notes, processes and monitor side by side. Split, drag tabs between panels, maximize and pick a ready layout (Development, Debug, Git, Focus). Each project keeps its own, and several projects open in tabs.",
          },
          {
            pt: "Preview web: sua aplicação local dentro do Qyrex, isolada do app (só abre localhost), com tamanhos de desktop, tablet e celular, zoom, console da página e DevTools.",
            en: "Web preview: your local app inside Qyrex, isolated from the app (localhost only), with desktop, tablet and phone sizes, zoom, page console and DevTools.",
          },
          {
            pt: "Monitor: CPU e memória do PC, do Qyrex e de cada processo que o Qyrex iniciou, com histórico, alertas e intervalo ajustável.",
            en: "Monitor: CPU and memory of your PC, of Qyrex and of each process Qyrex started, with history, alerts and adjustable interval.",
          },
          {
            pt: "A capivara virou assistente: reage a tarefas concluídas, builds e foco, e responde perguntas rápidas só com os dados do seu PC. Perguntas livres à IA só com o seu consentimento.",
            en: "The capybara became an assistant: it reacts to finished tasks, builds and focus, and answers quick questions using only your PC's data. Free questions to AI only with your consent.",
          },
          {
            pt: "Plugins declarativos: links rápidos, modelos de projeto e notas, com permissões claras e sem rodar código de terceiros. Dá para instalar pacotes locais.",
            en: "Declarative plugins: quick links, project templates and notes, with clear permissions and no third-party code running. Local packages can be installed.",
          },
          {
            pt: "Processos: rode os scripts do package.json (ou qualquer comando) e acompanhe a saída ao vivo, com o endereço local detectado, reiniciar e encerrar. Tudo é encerrado ao fechar o Qyrex.",
            en: "Processes: run package.json scripts (or any command) and follow the output live, with the local address detected, restart and stop. Everything is stopped when Qyrex closes.",
          },
          {
            pt: "Painel de portas: veja quem está usando a 3000, a 5173... e libere a porta com um clique (sempre com confirmação).",
            en: "Ports panel: see who is using 3000, 5173... and free the port with one click (always with confirmation).",
          },
          {
            pt: "Utilitários offline: JSON, JWT, Base64, URL, timestamp, regex, comparar textos, UUID, hash, cores e conversão de nomes. Nada do que você cola sai do PC.",
            en: "Offline utilities: JSON, JWT, Base64, URL, timestamp, regex, text diff, UUID, hash, colors and name casing. Nothing you paste leaves your PC.",
          },
          {
            pt: "Sugerir mensagem de commit com IA, a partir do diff dos arquivos marcados. A IA só preenche o campo; o commit continua sendo seu.",
            en: "Suggest a commit message with AI from the diff of the selected files. The AI only fills in the field; the commit is still yours.",
          },
          {
            pt: "Resumo para a daily no Início: seus commits e tarefas desde o último dia útil, em Ontem / Hoje / Bloqueios.",
            en: "Standup summary on Home: your commits and tasks since the last workday, as Yesterday / Today / Blockers.",
          },
          {
            pt: "No projeto: scripts para rodar com um clique, status do CI (GitHub Actions) e conferência do .env contra o .env.example (só nomes, nunca valores).",
            en: "In the project: one-click scripts, CI status (GitHub Actions) and a .env check against .env.example (names only, never values).",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "Arquivos com acesso rápido aos projetos e pastas autorizadas, caminho completo visível e botão para subir uma pasta. Processos abre no Monitor com CPU e memória do próprio Qyrex em destaque.",
            en: "Files now has quick access to projects and authorized folders, a visible full path and a parent-folder button. Processes opens on Monitor with Qyrex CPU and memory usage highlighted.",
          },
          {
            pt: "Abertura mais breve, com luz de pixels na cor do tema, carregamento discreto e movimento reduzido respeitado. Cabeçalhos recebem o mesmo brilho pontilhado do Início.",
            en: "A shorter startup with pixel light in the theme color, a subtle loading indicator and reduced motion support. Page headers share Home's dithered glow.",
          },
          {
            pt: "Central de notificações com o histórico do que aconteceu na sessão, atalhos configuráveis, modo compacto e uma paleta de comandos (Ctrl+K) que abre workspace, preview, monitor, layouts e links.",
            en: "Notification center with the session's history, configurable shortcuts, compact mode and a command palette (Ctrl+K) that opens workspace, preview, monitor, layouts and links.",
          },
          {
            pt: "Barra lateral reorganizada por momento de uso (dia a dia, Desenvolvimento, Ferramentas, Sistema) e Início com widgets de servidores ativos e avisos importantes.",
            en: "Sidebar reorganized by what you're doing (day to day, Development, Tools, System) and Home with active servers and important notices widgets.",
          },
          {
            pt: "Cara nova: o tema padrão ganhou o laranja da marca, a capivara aparece nos estados vazios e o Início ficou mais limpo, com \"continuar de onde parou\".",
            en: "New look: the default theme got the brand orange, the capybara shows up in empty states and Home is cleaner, with \"pick up where you left off\".",
          },
          {
            pt: "Barra de status no rodapé (projeto, branch, commits a enviar/receber, processos rodando, uso da IA) e barra lateral que recolhe para só ícones.",
            en: "Status bar at the bottom (project, branch, commits to push/pull, running processes, AI usage) and a sidebar that collapses to icons.",
          },
          {
            pt: "Cards de projeto com linguagens, último commit e atividade das últimas 12 semanas, e uma nova visão em lista.",
            en: "Project cards with languages, last commit and activity over the last 12 weeks, plus a new list view.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "Três terminais em grade agora preenchem a área lado a lado, sem deixar uma quarta posição vazia.",
            en: "Three terminals in grid view now fill the area side by side, without leaving an empty fourth slot.",
          },
        ],
      },
    ],
  },
  {
    version: "2.1.0",
    date: "2026-11-10",
    title: { pt: "Qyrex 2.1: 100% para desenvolvedores", en: "Qyrex 2.1: 100% for developers" },
    sections: [
      {
        kind: "improved",
        items: [
          {
            pt: "O Qyrex agora é só para desenvolvimento: saíram Clientes, cobranças e manutenção mensal, Marketing e WhatsApp, junto com o seletor de modo Dev/Negócio.",
            en: "Qyrex is now development only: Clients, billing and monthly maintenance, Marketing and WhatsApp are gone, along with the Dev/Business mode switch.",
          },
          {
            pt: "Os dados de clientes e de conteúdo são apagados na atualização. Antes disso o app guarda um backup automático em Configurações → Backup; se o backup falhar, a atualização do banco não acontece.",
            en: "Client and content data are deleted by the update. Before that the app saves an automatic backup in Settings → Backup; if the backup fails, the database update does not run.",
          },
          {
            pt: "Projetos, tarefas, foco, automações e histórico continuam como estavam; só o vínculo com cliente sai.",
            en: "Projects, tasks, focus, automations and history stay as they were; only the link to a client is removed.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "Tarefa com horário logo depois da meia-noite agora recebe o aviso antecipado na noite anterior.",
            en: "A task due just after midnight now gets its early reminder the night before.",
          },
          {
            pt: "Exportações de configurações antigas voltam a importar mesmo citando o card de cobranças do Início.",
            en: "Old settings exports import again even when they mention the Home billing card.",
          },
        ],
      },
    ],
  },
  {
    version: "2.0.0",
    date: "2026-10-19",
    title: { pt: "Qyrex 2.0: backup, Git visual, foco e automações", en: "Qyrex 2.0: backup, visual Git, focus and automations" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Backup local em Configurações → Backup: cópia verificada (integridade e hash) do banco, da foto de perfil e dos ícones, automática todo dia e antes de cada atualização mudar o banco. Restaurar guarda antes uma cópia do estado atual.",
            en: "Local backup in Settings → Backup: a verified copy (integrity and hash) of the database, profile photo and icons, automatic every day and before any update changes the database. Restoring first saves a copy of the current state.",
          },
          {
            pt: "Sincronização entre PCs por uma pasta do OneDrive, Google Drive ou Dropbox: cada cópia vai cifrada com a sua senha, nada sincroniza sozinho e, se os dois PCs mudarem, você escolhe qual manter.",
            en: "Sync between PCs through a OneDrive, Google Drive or Dropbox folder: each copy is encrypted with your password, nothing syncs on its own and, if both PCs change, you choose which to keep.",
          },
          {
            pt: "Exportar e importar configurações (sem pastas autorizadas e sem chaves).",
            en: "Export and import settings (without authorized folders and without keys).",
          },
          {
            pt: "Git visual nos detalhes do projeto: diff de cada arquivo, commit só dos arquivos marcados, criar e trocar de branch, fetch, estado de sincronização e aviso de conflitos.",
            en: "Visual Git in the project details: diff for each file, commit only the checked files, create and switch branches, fetch, sync status and conflict warnings.",
          },
          {
            pt: "Modo Foco: temporizador no topo com pausa, ligado a um projeto, com histórico do dia, da semana e por projeto e meta diária opcional.",
            en: "Focus mode: a timer in the top bar with pause, linked to a project, with daily, weekly and per-project history and an optional daily goal.",
          },
          {
            pt: "Automações: sequências de comandos e ações de um projeto (testes, lint, build, Git, abrir o ambiente), com modelos a partir dos scripts do projeto e histórico de cada execução. Nada roda sozinho: você confirma cada execução e vê o risco de cada comando.",
            en: "Automations: sequences of commands and actions for a project (tests, lint, build, Git, opening the workspace), with templates from the project's scripts and a history of every run. Nothing runs on its own: you confirm every run and see each command's risk.",
          },
          {
            pt: "Prompts reutilizáveis na IA: modelos para explicar código, corrigir erros, analisar logs, planejar e resumir alterações, e os seus prompts salvos.",
            en: "Reusable prompts in AI: templates to explain code, fix errors, analyze logs, plan and summarize changes, plus your own saved prompts.",
          },
          {
            pt: "Projetos com status (ativo, pausado, concluído) e arquivamento: o arquivado sai do dia a dia sem apagar nada.",
            en: "Projects with a status (active, paused, done) and archiving: an archived project leaves your daily view without deleting anything.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "Início personalizável: escolha quais cards aparecem e em que ordem, com os novos cards de Foco e Automações.",
            en: "Customizable Home: choose which cards appear and in what order, with the new Focus and Automations cards.",
          },
          {
            pt: "Nova animação de abertura: só a capivara no centro, e o app se abre a partir dela.",
            en: "New opening animation: just the capybara in the center, and the app opens up from it.",
          },
          {
            pt: "Modo só terminais: esconde a barra lateral e deixa os terminais na janela inteira.",
            en: "Terminals-only mode: hides the sidebar and gives the terminals the whole window.",
          },
          {
            pt: "Instalador menor: saíram cópias do editor de código que nunca eram usadas.",
            en: "Smaller installer: unused copies of the code editor's files were removed.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "Arquivos com espaço ou acento no nome aparecem certos na lista de alterações do Git.",
            en: "Files with spaces or accents in their names now show correctly in the Git changes list.",
          },
          {
            pt: "O equalizador do mini player não aparece mais \"cortado\" quando o Windows está com reduzir movimento.",
            en: "The mini player's equalizer no longer looks \"cut off\" when Windows has reduced motion on.",
          },
        ],
      },
    ],
  },
  {
    version: "1.13.0",
    date: "2026-10-05",
    title: { pt: "Ícone dos projetos", en: "Project icons" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Os projetos agora mostram o ícone ou logo do próprio app: o Qyrex encontra sozinho na pasta (Electron, Tauri, Expo, Next.js, Vite, Flutter e outros) e usa nos cards, no Início e nos detalhes.",
            en: "Projects now show their own app icon or logo: Qyrex finds it in the folder by itself (Electron, Tauri, Expo, Next.js, Vite, Flutter and more) and uses it on the cards, on Home and in the details.",
          },
          {
            pt: "Em Editar projeto dá para escolher outra imagem, voltar para a detecção automática ou usar as iniciais.",
            en: "In Edit project you can pick another image, go back to automatic detection or use the initials.",
          },
        ],
      },
    ],
  },
  {
    version: "1.12.0",
    date: "2026-10-05",
    title: { pt: "Editor de código no Qyrex", en: "Code editor in Qyrex" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Nova aba Editor: edite o código dos seus projetos sem sair do Qyrex, com o mesmo motor do VS Code (destaque de sintaxe, autocompletar, vários arquivos em abas e Ctrl+S).",
            en: "New Editor tab: edit your projects' code without leaving Qyrex, powered by the same engine as VS Code (syntax highlighting, autocomplete, multiple files in tabs and Ctrl+S).",
          },
          {
            pt: "Abra direto de Projetos, de Arquivos (\"Editar no Qyrex\") ou pela paleta de comandos (Ctrl+K).",
            en: "Open it straight from Projects, from Files (\"Edit in Qyrex\") or from the command palette (Ctrl+K).",
          },
          {
            pt: "O editor avisa quando o arquivo mudou fora do Qyrex antes de salvar e guarda o que não foi salvo até você voltar, mesmo fechando o app.",
            en: "The editor warns you when a file changed outside Qyrex before saving, and keeps unsaved changes until you come back, even after closing the app.",
          },
        ],
      },
    ],
  },
  {
    version: "1.11.0",
    date: "2026-10-03",
    title: { pt: "Modo Dev e modo Negócio", en: "Dev mode and Business mode" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "O Qyrex agora abre no modo Dev: só projetos, tarefas, terminal, arquivos e IA, sem clientes, cobranças, marketing e WhatsApp.",
            en: "Qyrex now opens in Dev mode: just projects, tasks, terminal, files and AI, without clients, billing, marketing and WhatsApp.",
          },
          {
            pt: "Ligue o modo Negócio em Configurações → Modo de uso para trazer de volta tudo que é de cliente. Nenhum dado é apagado.",
            en: "Turn on Business mode in Settings → Usage mode to bring back everything client-related. No data is deleted.",
          },
        ],
      },
    ],
  },
  {
    version: "1.10.0",
    date: "2026-10-03",
    title: { pt: "Agentes de IA no terminal", en: "AI agents in the terminal" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Abra o Claude Code ou o Codex direto no terminal integrado, já na pasta do projeto (aparecem quando estão instalados no PC).",
            en: "Open Claude Code or Codex right in the built-in terminal, already in the project folder (shown when they are installed on the PC).",
          },
          {
            pt: "Cada aba do terminal mostra se está trabalhando, esperando você ou encerrada.",
            en: "Each terminal tab shows whether it is working, waiting for you or ended.",
          },
          {
            pt: "Aviso quando um terminal termina um trabalho longo enquanto você está em outra aba ou com o Qyrex minimizado.",
            en: "A notice when a terminal finishes a long job while you are on another tab or have Qyrex minimized.",
          },
          {
            pt: "Modo grade: veja todos os terminais lado a lado na mesma tela.",
            en: "Grid mode: see every terminal side by side on the same screen.",
          },
        ],
      },
    ],
  },
  {
    version: "1.9.3",
    date: "2026-10-03",
    title: { pt: "Copiar e colar no terminal", en: "Copy and paste in the terminal" },
    sections: [
      {
        kind: "fixed",
        items: [
          {
            pt: "O terminal integrado agora copia e cola como o Windows Terminal: Ctrl+C com texto selecionado copia, Ctrl+V cola, e o botão direito copia ou cola.",
            en: "The built-in terminal now copies and pastes like Windows Terminal: Ctrl+C with selected text copies, Ctrl+V pastes, and right-click copies or pastes.",
          },
          {
            pt: "Colar uma imagem (print ou foto copiada) no terminal funciona em programas como o Claude Code.",
            en: "Pasting an image (screenshot or copied photo) into the terminal works in programs like Claude Code.",
          },
        ],
      },
    ],
  },
  {
    version: "1.9.2",
    date: "2026-10-03",
    title: { pt: "Acesso a todas as pastas e abertura mais rápida", en: "Access to every folder and a faster opening" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Nova opção \"Permitir todas as pastas do PC\" (Configurações → Pastas autorizadas, onboarding e Arquivos): libera o acesso a todas as unidades sem precisar autorizar pasta por pasta.",
            en: "New \"Allow all folders on the PC\" option (Settings → Authorized folders, onboarding and Files): grants access to every drive without authorizing folders one by one.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "O app abre mais rápido: o mini player não trava mais a janela por alguns segundos na abertura.",
            en: "The app opens faster: the mini player no longer freezes the window for a few seconds on startup.",
          },
          {
            pt: "A animação de abertura só começa quando a janela aparece, então ela é exibida inteira.",
            en: "The opening animation only starts once the window appears, so it is shown in full.",
          },
        ],
      },
    ],
  },
  {
    version: "1.9.1",
    date: "2026-09-30",
    title: { pt: "Abertura com mais calma", en: "A calmer opening" },
    sections: [
      {
        kind: "improved",
        items: [
          {
            pt: "A animação de abertura ficou mais demorada: a capivara entra mais devagar, o nome aparece letra a letra com mais espaço e uma barrinha enche enquanto o app carrega.",
            en: "The opening animation now takes longer: the capybara comes in slower, the name appears letter by letter with more room and a small bar fills while the app loads.",
          },
        ],
      },
    ],
  },
  {
    version: "1.9.0",
    date: "2026-09-30",
    title: { pt: "Animação de abertura e seu tempo de uso", en: "Opening animation and your usage time" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Seu uso do Qyrex: no Início, o botão \"Hoje\" mostra quanto tempo você usou o app hoje e abre o histórico com dias usados, média por dia, sequência de dias, os últimos 7 dias e um mapa dos últimos 6 meses. Só conta com a janela aberta e o PC em uso.",
            en: "Your Qyrex usage: on Home, the \"Today\" button shows how long you used the app today and opens the history with days used, daily average, day streak, the last 7 days and a map of the last 6 months. It only counts with the window open and the PC in use.",
          },
          {
            pt: "Animação de abertura: a capivara entra com mola, o nome sobe letra a letra e a tela se dissolve no app. Dá para desligar em Configurações → Aparência.",
            en: "Opening animation: the capybara springs in, the name rises letter by letter and the screen dissolves into the app. You can turn it off in Settings → Appearance.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "A foto de perfil já vem com o ícone do Qyrex. Para trocar, vá em Configurações → Geral; \"Usar ícone padrão\" volta para a capivara.",
            en: "Your profile photo now starts as the Qyrex icon. To change it, go to Settings → General; \"Use default icon\" brings the capybara back.",
          },
        ],
      },
    ],
  },
  {
    version: "1.8.0",
    date: "2026-09-30",
    title: { pt: "Foto de perfil e tema Onsen", en: "Profile photo and Onsen theme" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Foto de perfil: escolha uma imagem em Configurações → Geral (ou no primeiro acesso). Ela aparece na barra lateral e na saudação do Início, recortada em quadrado e guardada só neste PC.",
            en: "Profile photo: pick an image in Settings → General (or during first-run setup). It shows in the sidebar and in the Home greeting, cropped to a square and kept on this PC only.",
          },
          {
            pt: "Tema Onsen, com as cores da marca: noite azul e laranja de yuzu.",
            en: "Onsen theme, with the brand colors: night blue and yuzu orange.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "No seletor de temas, a opção Sistema ocupa a linha inteira e os temas ficam alinhados.",
            en: "In the theme picker, the System option spans the full row and the themes line up.",
          },
          {
            pt: "Primeiro acesso com o ícone da capivara e sem nome pré-preenchido.",
            en: "First-run setup shows the capybara icon and no longer pre-fills a name.",
          },
        ],
      },
    ],
  },
  {
    version: "1.7.1",
    date: "2026-09-30",
    title: { pt: "Site do Qyrex no app", en: "Qyrex website in the app" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Link para o site (qyrexapp.vercel.app) e para o código no GitHub em Configurações → Sobre, na aba Novidades e no menu da bandeja.",
            en: "Links to the website (qyrexapp.vercel.app) and to the code on GitHub in Settings → About, on the What's new tab and in the tray menu.",
          },
          {
            pt: "Configurações → Sobre agora mostra o ícone da capivara.",
            en: "Settings → About now shows the capybara icon.",
          },
        ],
      },
    ],
  },
  {
    version: "1.7.0",
    date: "2026-09-29",
    title: { pt: "Agora é Qyrex", en: "Now it's Qyrex" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "O QrzSpace agora se chama Qyrex, com ícone novo em pixel art: uma capivara no onsen com uma laranja na cabeça.",
            en: "The app is now called Qyrex, with a new pixel art icon: a capybara in a hot spring with an orange on its head.",
          },
          {
            pt: "O código virou open source, com site próprio.",
            en: "The source code is now open source, with its own website.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "Seus dados (projetos, tarefas, integrações e preferências) são trazidos automaticamente da pasta antiga na primeira abertura. A pasta antiga fica como backup.",
            en: "Your data (projects, tasks, integrations and preferences) is carried over from the old folder automatically on first launch. The old folder is kept as a backup.",
          },
        ],
      },
    ],
  },
  {
    version: "1.6.2",
    date: "2026-09-28",
    title: { pt: "Excluir projetos", en: "Delete projects" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Projetos podem ser excluídos pelo card (lixeira ao passar o mouse), pelo painel de detalhes e pelo diálogo de edição. Só o cadastro sai do QrzSpace; a pasta continua intacta.",
            en: "Projects can be deleted from the card (trash button on hover), the details panel and the edit dialog. Only the entry leaves QrzSpace; the folder stays untouched.",
          },
          {
            pt: "Cards do quadro de Marketing com lixeira ao passar o mouse.",
            en: "Marketing board cards show a trash button on hover.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "A opção de favoritar no painel do projeto aparecia sempre em português.",
            en: "The favorite option in the project panel always showed up in Portuguese.",
          },
        ],
      },
    ],
  },
  {
    version: "1.6.1",
    date: "2026-09-28",
    title: { pt: "Excluir tarefas", en: "Delete tasks" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Botão Excluir no diálogo de edição da tarefa, em qualquer lugar onde ele abre.",
            en: "Delete button in the task edit dialog, wherever it opens.",
          },
          {
            pt: "Cards do quadro de Tarefas com lixeira ao passar o mouse.",
            en: "Task board cards show a trash button on hover.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "O menu de ações da lista de tarefas agora também aparece pelo teclado.",
            en: "The task list's action menu now also shows up with keyboard navigation.",
          },
          {
            pt: "Se a exclusão falhar, a tarefa volta para a lista em vez de sumir só na tela.",
            en: "If deleting fails, the task comes back to the list instead of vanishing only on screen.",
          },
        ],
      },
    ],
  },
  {
    version: "1.6.0",
    date: "2026-09-27",
    title: { pt: "Visual renovado", en: "A refreshed look" },
    sections: [
      {
        kind: "improved",
        items: [
          {
            pt: "Barra lateral e Configurações com a pílula do item ativo deslizando em mola, e cada página com o ícone da sua área no cabeçalho.",
            en: "Sidebar and Settings with the active item's pill sliding on a spring, and every page showing its area's icon in the header.",
          },
          {
            pt: "Início: cards que acendem ao passar o mouse, agenda de hoje em linha do tempo (o próximo compromisso pulsa) e monogramas coloridos nos projetos.",
            en: "Home: cards that light up on hover, today's agenda as a timeline (the next event pulses) and colored monograms on projects.",
          },
          {
            pt: "Caixas de seleção e listas suspensas com o visual do app em todos os temas, foco de teclado visível e carregamento com brilho.",
            en: "Checkboxes and dropdowns styled to match the app in every theme, visible keyboard focus and shimmering loading placeholders.",
          },
          {
            pt: "Quadros de Tarefas e Marketing: a coluna acende ao arrastar um card por cima e colunas vazias mostram onde soltar.",
            en: "Tasks and Marketing boards: the column lights up while you drag a card over it, and empty columns show where to drop.",
          },
          {
            pt: "Chat da IA: blocos de código numa caixa só, com a linguagem e o botão Copiar sempre à mostra.",
            en: "AI chat: code blocks in a single box, with the language and the Copy button always visible.",
          },
          {
            pt: "Clientes e WhatsApp: avatares com cor própria para cada cliente, valores alinhados e telefones formatados.",
            en: "Clients and WhatsApp: each client gets its own avatar color, amounts line up and phone numbers are formatted.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "Contagens com plural de verdade: “1 tarefa”, “3 tarefas” — nada mais de “tarefa(s)”.",
            en: "Counts use real plurals: “1 task”, “3 tasks” — no more “task(s)”.",
          },
          {
            pt: "Com o app em inglês, os grupos da paleta de comandos, o status dos clientes, as etapas do Marketing e a atividade do Início apareciam em português.",
            en: "With the app in English, command palette groups, client statuses, Marketing stages and Home activity still showed up in Portuguese.",
          },
          {
            pt: "O aviso de novidades podia reabrir sem parar depois de visitar a aba Novidades.",
            en: "The what's-new dialog could keep reopening after visiting the What's New tab.",
          },
          {
            pt: "Dias da semana como “Terça-Feira” agora aparecem como “Terça-feira”.",
            en: "Weekday names in the Portuguese interface no longer get a stray capital letter after the hyphen.",
          },
        ],
      },
    ],
  },
  {
    version: "1.5.1",
    date: "2026-09-26",
    title: { pt: "Terminal que não fecha", en: "A terminal that stays open" },
    sections: [
      {
        kind: "fixed",
        items: [
          {
            pt: "Os terminais (PowerShell/CMD) continuam abertos quando você troca de aba: volte para o Terminal e a sessão está lá, com o histórico e o que estava rodando.",
            en: "Terminals (PowerShell/CMD) stay open when you switch tabs: come back to Terminal and the session is still there, with its history and whatever was running.",
          },
        ],
      },
    ],
  },
  {
    version: "1.5.0",
    date: "2026-09-26",
    title: { pt: "Uso da assinatura na barra de título", en: "Subscription usage in the title bar" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "No topo do app: quanto você já usou do limite de 5h do Claude Code e do Codex, e a memória que o QrzSpace está usando.",
            en: "At the top of the app: how much of the 5h limit you've used on Claude Code and Codex, plus the memory QrzSpace is using.",
          },
          {
            pt: "Clique nos números para abrir “Detalhes de uso de IA”: barras da sessão de 5h e da semana, tempo até cada reset, pico, plano, status e resets grátis do Codex.",
            en: "Click the numbers to open “AI usage details”: 5h session and weekly bars, time until each reset, peak, plan, status and Codex free resets.",
          },
        ],
      },
      {
        kind: "security",
        items: [
          {
            pt: "Os números vêm das próprias CLIs (o /usage do Claude Code e o app-server do Codex): o QrzSpace não lê seu login e a consulta não gasta uso.",
            en: "The numbers come from the CLIs themselves (Claude Code's /usage and the Codex app-server): QrzSpace never reads your sign-in and checking doesn't use up your limits.",
          },
        ],
      },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-09-25",
    title: { pt: "Notion no QrzSpace", en: "Notion in QrzSpace" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Integração com o Notion: conecte com o token de uma integração interna e veja, na nova aba Notion, as páginas e bancos compartilhados com ela.",
            en: "Notion integration: connect with an internal integration token and see the pages and databases shared with it in the new Notion tab.",
          },
          {
            pt: "Busque, leia páginas dentro do app, crie páginas novas (inclusive como item de um banco de dados) e abra no Notion com um clique.",
            en: "Search, read pages inside the app, create new pages (also as a database item) and open them in Notion in one click.",
          },
          {
            pt: "“Perguntar à IA”: manda o conteúdo da página para uma conversa nova, pronto para você perguntar.",
            en: "“Ask the AI”: sends the page content to a new conversation, ready for your question.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "Na agenda do início, os próximos dias aparecem como “Dom 27” em vez de nomes cortados.",
            en: "On the home calendar, upcoming days show as “Sun 27” instead of cut-off names.",
          },
        ],
      },
    ],
  },
  {
    version: "1.3.1",
    date: "2026-09-25",
    title: { pt: "Ícone novo", en: "New icon" },
    sections: [
      {
        kind: "improved",
        items: [
          {
            pt: "Ícone novo do QrzSpace: um “Q” luminoso em órbita, no app, na barra de tarefas, no instalador e na atividade do Discord.",
            en: "New QrzSpace icon: a glowing orbiting “Q”, in the app, the taskbar, the installer and your Discord activity.",
          },
        ],
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-09-25",
    title: { pt: "Sua assinatura, sua música e uma HUD nova", en: "Your subscription, your music and a new HUD" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Claude e ChatGPT sem API key: em Integrações, “Usar minha assinatura” conversa pelo Claude Code e pelo Codex já logados no seu PC (Pro/Max e Plus/Pro). Funciona no chat, no AI Council e nas sínteses.",
            en: "Claude and ChatGPT without API keys: in Integrations, “Use my subscription” talks through the Claude Code and Codex already signed in on your PC (Pro/Max and Plus/Pro). Works in chat, AI Council and syntheses.",
          },
          {
            pt: "GitHub com um clique: “Usar login do GitHub CLI” conecta com a sessão do gh, sem copiar token.",
            en: "GitHub in one click: “Use GitHub CLI sign-in” connects with your gh session, no token copying.",
          },
          {
            pt: "Mini player novo: mostra a música que está tocando no Spotify do PC (capa, tempo, pausar, pular, voltar e arrastar a barra), sem precisar conectar conta nem ter Premium.",
            en: "New mini player: shows what is playing in Spotify on your PC (cover, time, pause, skip, previous and drag to seek), no account or Premium needed.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "HUD redesenhada: barra de título integrada ao app, botões em pílula com efeito ao pressionar e brilho, toggles e seletores com animação de mola, notificações em pílula, paleta de comandos com itens em cascata e números que rolam ao mudar.",
            en: "Redesigned HUD: title bar blended into the app, pill buttons with press and shine effects, spring-animated toggles and selectors, pill notifications, cascading command palette and rolling numbers.",
          },
        ],
      },
      {
        kind: "security",
        items: [
          {
            pt: "Pela assinatura, a IA roda com todas as ferramentas desligadas (não lê arquivos, não executa comandos, sem MCP ou plugins), numa pasta vazia e sem salvar a sessão. O QrzSpace nunca lê nem guarda o seu login.",
            en: "With a subscription, the AI runs with every tool turned off (no file reading, no commands, no MCP or plugins), in an empty folder and without saving the session. QrzSpace never reads or stores your sign-in.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            pt: "A bolinha dos botões liga/desliga saía para fora do botão.",
            en: "The knob of on/off switches overflowed the switch.",
          },
        ],
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-09-25",
    title: { pt: "Tudo testado de ponta a ponta", en: "End-to-end tested" },
    sections: [
      {
        kind: "fixed",
        items: [
          {
            pt: "O mini player do Spotify aparece assim que você conecta, sem precisar trocar de janela.",
            en: "The Spotify mini player shows up right after you connect, no need to switch windows.",
          },
          {
            pt: "Colar uma API key errada não derruba mais a key que já estava funcionando.",
            en: "Pasting a wrong API key no longer breaks the key that was already working.",
          },
          {
            pt: "O status do git no painel do projeto atualiza junto com a lista de alterações (arquivos novos contam como alterados).",
            en: "The git status in the project panel refreshes together with the changes list (new files count as changed).",
          },
          {
            pt: "Mensagens de erro, avisos de validação e rótulos que ainda apareciam em português na interface em inglês.",
            en: "Error messages, validation warnings and labels that still showed up in Portuguese in the English interface.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            pt: "O card do Spotify em Integrações mostra a conta conectada.",
            en: "The Spotify card in Integrations shows the connected account.",
          },
          {
            pt: "Chat, AI Council, uso da IA, GitHub, Spotify, Google Agenda, git, terminal e cadastros agora passam por uma bateria de testes automáticos de ponta a ponta antes de cada versão.",
            en: "Chat, AI Council, AI usage, GitHub, Spotify, Google Calendar, git, terminal and records now go through an automated end-to-end test suite before every release.",
          },
        ],
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-09-25",
    title: { pt: "Uso da IA", en: "AI usage" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Nova aba Uso na Central de IA: requisições, tokens de entrada e saída, custo estimado, gráfico por dia, tabela por modelo e últimas requisições (hoje, 7 dias, 30 dias ou tudo).",
            en: "New Usage tab in the AI hub: requests, input and output tokens, estimated cost, daily chart, per-model table and recent requests (today, 7 days, 30 days or all).",
          },
          {
            pt: "A contagem vem direto de cada provider (Claude, OpenAI e Gemini), inclusive em respostas interrompidas, no Council e nas sínteses. Nenhum texto das conversas é guardado nesse histórico.",
            en: "Counts come straight from each provider (Claude, OpenAI and Gemini), including stopped answers, the Council and syntheses. No conversation text is stored in this history.",
          },
          { pt: "Atalho no Ctrl+K: “Ver uso da IA”.", en: "Ctrl+K shortcut: “View AI usage”." },
        ],
      },
    ],
  },
  {
    version: "1.0.2",
    date: "2026-09-25",
    title: { pt: "Ícone no Discord", en: "Discord icon" },
    sections: [
      {
        kind: "fixed",
        items: [
          {
            pt: "O ícone do QrzSpace agora aparece na atividade do Discord mesmo quando o Discord ainda não carregou as imagens do app.",
            en: "The QrzSpace icon now shows in your Discord activity even before Discord has loaded the app's images.",
          },
        ],
      },
    ],
  },
  {
    version: "1.0.1",
    date: "2026-09-25",
    title: { pt: "QrzSpace no seu Discord", en: "QrzSpace on your Discord" },
    sections: [
      {
        kind: "new",
        items: [
          {
            pt: "Discord Rich Presence pronto para usar: o app oficial QrzSpace já vem configurado e seu perfil mostra “Jogando QrzSpace” com o ícone do app. Dá para desligar em Configurações → Discord.",
            en: "Discord Rich Presence ready to go: the official QrzSpace app comes preconfigured and your profile shows “Playing QrzSpace” with the app icon. You can turn it off in Settings → Discord.",
          },
        ],
      },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-09-25",
    title: { pt: "Nasce o QrzSpace", en: "Say hello to QrzSpace" },
    sections: [
      {
        kind: "new",
        items: [
          { pt: "Novo nome e nova identidade: PQueiroz Workspace agora é QrzSpace.", en: "New name and identity: PQueiroz Workspace is now QrzSpace." },
          { pt: "Temas: Escuro, Claro, Meia-noite, Violeta e Areia, com prévia nas Configurações.", en: "Themes: Dark, Light, Midnight, Violet and Sand, with previews in Settings." },
          { pt: "Idioma: português ou inglês, trocando em Configurações.", en: "Language: Portuguese or English, switchable in Settings." },
          { pt: "Discord Rich Presence: mostre no seu perfil o que você está fazendo no QrzSpace (opcional).", en: "Discord Rich Presence: show on your profile what you're doing in QrzSpace (optional)." },
          { pt: "Atualização automática: novas versões são baixadas, verificadas e instaladas ao abrir o app.", en: "Automatic updates: new versions are downloaded, verified and installed when the app opens." },
          { pt: "Esta aba de Novidades, com o histórico de versões.", en: "This What's New tab, with the version history." },
        ],
      },
      {
        kind: "improved",
        items: [
          { pt: "Visual refeito: fonte Inter, sidebar agrupada, indicadores no Início e cards mais refinados.", en: "Refreshed look: Inter font, grouped sidebar, stats on Home and more refined cards." },
          { pt: "Terminal integrado com contraste garantido em qualquer tema.", en: "Built-in terminal with guaranteed contrast in every theme." },
        ],
      },
      {
        kind: "fixed",
        items: [{ pt: "Mensagem mais clara quando um repositório privado do GitHub precisa de token.", en: "Clearer message when a private GitHub repository needs a token." }],
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-09-23",
    title: { pt: "Primeira versão", en: "First release" },
    sections: [
      {
        kind: "new",
        items: [
          { pt: "Projetos com VS Code, terminal, Explorer, Git e GitHub.", en: "Projects with VS Code, terminal, Explorer, Git and GitHub." },
          { pt: "Tarefas, agenda (com Google Calendar), clientes e marketing.", en: "Tasks, calendar (with Google Calendar), clients and marketing." },
          { pt: "Central de IA com Claude, OpenAI e Gemini, e o AI Council.", en: "AI hub with Claude, OpenAI and Gemini, plus the AI Council." },
          { pt: "Mini player do Spotify, atalhos do WhatsApp e notificações.", en: "Spotify mini player, WhatsApp shortcuts and notifications." },
        ],
      },
      {
        kind: "security",
        items: [
          { pt: "Acesso a arquivos restrito às pastas autorizadas; chaves cifradas pelo cofre do Windows.", en: "File access restricted to authorized folders; keys encrypted by the Windows vault." },
        ],
      },
    ],
  },
];
