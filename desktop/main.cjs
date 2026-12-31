const { app, BrowserWindow, Menu, Tray, nativeImage, ipcMain, dialog, shell, session, Notification } = require("electron");
const path = require("path");
const fs = require("fs");
const https = require("https");
const { SerialPort } = require("serialport");
const { autoUpdater } = require("electron-updater");
const log = require("electron-log");
const diagnosticsModule = require("./diagnostics.cjs");
// Diagnóstico remoto (travamentos/quedas enviados ao servidor); criado em app.whenReady.
let diagnostics = null;
const printerModule = require("./printer.cjs");
const offlineDb = require("./db.cjs");
const fiscalAgent = require("./fiscal-agent.cjs");
// Janela de PIN do token A3. Carregamento tolerante: se faltar por qualquer motivo, o app abre normalmente e o A3 cai no pedido do driver.
app.on("will-quit", () => { try { fiscalAgent.stopWorker(); } catch { /* sem sessão aberta */ } });
let pinPrompt = null;
try { pinPrompt = require("./pin-prompt.cjs"); } catch (e) { console.error("[fiscal-agent] janela de PIN indisponivel:", e && e.message); }
const remotePrint = require("./remote-print.cjs");
const webcache = require("./webcache.cjs");
const offlineSync = require("./offline-sync.cjs");
const legacyMigration = require("./legacy-migration.cjs");

// A janela só minimiza pra bandeja ao fechar (nunca encerra o processo de verdade,
// ver handler "close" abaixo) — sem esse lock, clicar no ícone de novo sem lembrar
// que o app já está aberto (na bandeja) cria uma instância Electron nova a cada
// clique, em vez de trazer a janela existente pra frente.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

// ─── Config persistence (userData/config.json) ──────────────────────────────
const configPath = () => path.join(app.getPath("userData"), "config.json");

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf-8"));
  } catch {
    return {};
  }
}

function writeConfig(cfg) {
  fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2), "utf-8");
}

// ─── Printer config helpers ──────────────────────────────────────────────────
function getPrinterConfig() {
  return readConfig().printer || null;
}

function savePrinterConfig(cfg) {
  writeConfig({ ...readConfig(), printer: cfg });
}

// ─── Terminal (pareamento) ───────────────────────────────────────────────────
// Cada instalação tem um terminal_uid próprio, gerado uma vez e persistido —
// é só um identificador técnico local; o vínculo de fato com o tenant só
// acontece quando o operador digita o código de pareamento no painel web (ver
// requestPairingCode/pairTerminal no backend).
function getTerminalUid() {
  const cfg = readConfig();
  if (cfg.terminalUid) return cfg.terminalUid;
  const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
  writeConfig({ ...cfg, terminalUid: uid });
  return uid;
}

function getPairedTerminal() {
  return readConfig().pairedTerminal || null;
}

function savePairedTerminal(terminal) {
  writeConfig({ ...readConfig(), pairedTerminal: terminal });
}

// Faz uma chamada JSON ao backend já configurado neste terminal (mesmo servidor
// usado pelo BrowserWindow principal) — reaproveita o https nativo já usado em
// testServer(), sem precisar de dependência HTTP nova.
function apiRequest(method, apiPath, body, authToken, extraHeaders) {
  return new Promise((resolve, reject) => {
    const { server } = readConfig();
    if (!server) { reject(new Error("Servidor não configurado")); return; }
    const [host, port] = server.split(":");
    const data = body ? JSON.stringify(body) : undefined;
    const req = https.request(
      {
        host,
        port: port || 443,
        path: `/api${apiPath}`,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(data ? { "Content-Length": Buffer.byteLength(data) } : {}),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(extraHeaders || {}),
        },
        timeout: 10000,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => { raw += chunk; });
        res.on("end", () => {
          try {
            const json = raw ? JSON.parse(raw) : {};
            if (res.statusCode >= 200 && res.statusCode < 300) resolve(json);
            else reject(new Error(json.error || `HTTP ${res.statusCode}`));
          } catch {
            reject(new Error("Resposta inválida do servidor"));
          }
        });
      }
    );
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("Tempo esgotado ao contatar o servidor")); });
    if (data) req.write(data);
    req.end();
  });
}

// Lê o token JWT já salvo no localStorage do renderer principal — usado pelas
// telas auxiliares (ex.: configuração de múltiplas impressoras) que precisam
// chamar endpoints autenticados do backend, mas não têm sessão própria (são
// janelas separadas do BrowserWindow principal).
async function getAuthToken() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  try {
    return await mainWindow.webContents.executeJavaScript('localStorage.getItem("token")');
  } catch {
    return null;
  }
}

function apiRequestAuthed(method, apiPath, body) {
  return getAuthToken().then((token) => {
    if (!token) return Promise.reject(new Error("Faça login no terminal principal antes de configurar impressoras."));
    return apiRequest(method, apiPath, body, token);
  });
}

// Chamada autenticada pela credencial do próprio terminal (não depende de usuário logado).
function terminalRequest(method, apiPath, body) {
  const { terminalUid, terminalToken } = readConfig();
  if (!terminalUid || !terminalToken) return Promise.reject(new Error("Terminal sem credencial ainda."));
  return apiRequest(method, apiPath, body, undefined, {
    "x-terminal-uid": terminalUid,
    "x-terminal-token": terminalToken,
  });
}

// Impressora do terminal para um papel (role): usa a credencial do terminal e, se ela
// ainda não existir (app recém-atualizado, ninguém logou), cai para o login da tela.
async function findPrinterForRole(role) {
  let mine = null;
  try {
    mine = await terminalRequest("GET", "/desktop-terminals/me");
  } catch {
    const terminal = getPairedTerminal();
    if (!terminal?.id) return null;
    const terminals = await apiRequestAuthed("GET", "/desktop-terminals");
    mine = Array.isArray(terminals) ? terminals.find((t) => t.id === terminal.id) : null;
  }
  const printers = mine?.printers || [];
  return printers.find((p) => p.role === role && p.is_default) || printers.find((p) => p.role === role) || null;
}

// Mantém a conexão em segundo plano com o servidor para receber impressões remotas.
// Pedidos fiscais um de cada vez: o token A3 atende uma operação por vez; vários 'Reemitir' juntos abriam várias janelas de PIN e travavam tudo.
let fiscalChain = Promise.resolve();
function serialFiscal(fn) { const p = fiscalChain.then(fn, fn); fiscalChain = p.catch(() => {}); return p; }

function startRemotePrint() {
  fiscalAgent.setLogger((m) => log.info(m));
  const { server, terminalUid, terminalToken } = readConfig();
  remotePrint.start({
    server,
    uid: terminalUid,
    token: terminalToken,
    log,
    // Certificado A3 (token/cartão) deste computador: lista, assina e fala com a SEFAZ a pedido do servidor
    onFiscal: (action, payload) => serialFiscal(async () => {
      if (process.platform !== "win32") return { ok: false, error: "O certificado A3 só é suportado no Windows." };
      log.info(`[fiscal-agent] pedido: ${action}`);
      if (action === "list") return fiscalAgent.listCerts();
      if (action === "sign" || action === "http") {
        // Primeira assinatura do dia: janelinha visível do app como "janela-mãe" para a janela de PIN do driver abrir por cima dela.
        // Com a sessão do token já aberta (PIN dado hoje) não mostra nada: o PIN vale o dia todo.
        const wait = !fiscalAgent.sessionOpen() && pinPrompt ? pinPrompt.showWaiting() : { hwnd: "", close() {} };
        try {
          return action === "sign" ? await fiscalAgent.signData({ ...payload, hwnd: wait.hwnd }) : await fiscalAgent.httpRequest({ ...payload, hwnd: wait.hwnd });
        } finally { wait.close(); }
      }
      return { ok: false, error: "Pedido desconhecido." };
    }),
    onPrint: async (role, text, html, size) => {
      const printer = await findPrinterForRole(role);
      if (!printer) return { ok: false, error: `Nenhuma impressora configurada para "${role}"` };
      if (html) return printHtmlOnDevice(html, printer.config?.usbPrinterName, size);
      return printerModule.printReceipt(text, printer.config);
    },
  });
}

// ─── URL helpers ─────────────────────────────────────────────────────────────
function normalizeServer(input) {
  let v = String(input || "").trim().toLowerCase();
  if (!v) return null;
  v = v.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!/^[a-z0-9.-]+(:\d+)?$/.test(v)) return null;
  return v;
}

function entryUrl(server, mode) {
  const route = mode === "admin" ? "admin" : mode === "classic" ? "pdv-classico" : "pdv";
  return `https://${server}/${route}`;
}

function normalizeMode(mode) {
  return mode === "admin" || mode === "classic" ? mode : "pdv";
}

function windowTitle(mode) {
  if (mode === "admin") return "Store BoxSys — Painel Completo";
  if (mode === "classic") return "Store BoxSys — Caixa Clássico";
  return "Store BoxSys — Terminal de Caixa";
}

// Quick reachability test against the server
function testServer(server) {
  return new Promise((resolve) => {
    const req = https.get(
      { host: server.split(":")[0], port: server.split(":")[1] || 443, path: "/", timeout: 8000 },
      (res) => {
        res.resume();
        resolve(res.statusCode > 0);
      }
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

// ─── Window ──────────────────────────────────────────────────────────────────
let mainWindow = null;
let tray = null;
let startedHidden = process.argv.includes("--hidden");
let dataSync = null;
// Controla se "fechar a janela" deve realmente encerrar o processo — só true
// quando o usuário escolhe "Sair" (menu ou bandeja) ou o SO pede pra fechar de
// vez. Sem isso, o botão X da janela mataria o processo e nenhuma notificação
// push conseguiria chegar com o app "fechado" (objetivo da bandeja).
let isQuitting = false;

// ─── Bandeja (tray) ──────────────────────────────────────────────────────────
function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, "icon.png"));
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("Store BoxSys");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Abrir Store BoxSys", click: () => showMainWindow() },
    { type: "separator" },
    { label: "Sair", click: () => { isQuitting = true; app.quit(); } },
  ]));
  tray.on("click", () => showMainWindow());
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) { createWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// Aviso mostrado só na primeira vez que o usuário fecha a janela (X) depois
// dessa mudança — evita susto de "o app ainda está aberto?" quando na verdade
// ele só foi minimizado pra bandeja, não encerrado.
function maybeShowTrayNotice() {
  const cfg = readConfig();
  if (cfg.trayNoticeShown) return;
  writeConfig({ ...cfg, trayNoticeShown: true });
  dialog.showMessageBox(mainWindow, {
    type: "info",
    title: "BoxSys PDV continua ativo",
    message: "O BoxSys PDV agora continua rodando na bandeja do sistema mesmo depois de fechar esta janela — assim notificações e impressões remotas continuam funcionando.",
    detail: 'Para encerrar de vez, clique com o botão direito no ícone da bandeja e escolha "Sair", ou use o menu PDV → Sair.',
  });
}

// Telas do sistema que abrem numa janela do próprio app (com impressora e login já ativos), em vez do navegador.
const TOOL_PAGES = {
  orcamentos: { path: "/admin/orcamentos", title: "Orçamentos" },
  os: { path: "/admin/ordens-servico", title: "Ordens de Serviço" },
};
const TOOL_PATH_RE = /^\/admin\/(orcamentos|ordens-servico)(\/|$)/;

const TOOL_WEB_PREFERENCES = {
  preload: path.join(__dirname, "preload.cjs"),
  contextIsolation: true,
  nodeIntegration: false,
};

// Links externos abrem no navegador do sistema. Ficam dentro do app: a vitrine da loja (/s/...),
// Orçamentos e Ordens de Serviço (/admin/...) e os PDFs/blobs gerados pelas próprias telas.
// A janela nova usa o mesmo preload, então imprime na térmica/A4 configurada como o PDV.
function appWindowOpenHandler(getCurrentUrl) {
  return ({ url }) => {
    try {
      if (/^blob:/i.test(url)) {
        return { action: "allow", overrideBrowserWindowOptions: { width: 1000, height: 800, autoHideMenuBar: true, webPreferences: TOOL_WEB_PREFERENCES } };
      }
      const target = new URL(url);
      const current = new URL(getCurrentUrl());
      if (target.origin === current.origin && /^\/s\//.test(target.pathname)) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: { width: 1280, height: 860, autoHideMenuBar: true, title: "Catálogo" },
        };
      }
      if (target.origin === current.origin && TOOL_PATH_RE.test(target.pathname)) {
        const title = target.pathname.startsWith("/admin/orcamentos") ? "Orçamentos" : "Ordens de Serviço";
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            width: 1280, height: 860, minWidth: 900, minHeight: 600, autoHideMenuBar: true, title,
            icon: path.join(__dirname, "icon.png"), backgroundColor: "#ffffff", webPreferences: TOOL_WEB_PREFERENCES,
          },
        };
      }
    } catch {}
    shell.openExternal(url);
    return { action: "deny" };
  };
}

// Abre (ou traz para frente) a janela de Orçamentos / Ordens de Serviço pelo menu do PDV.
const toolWindows = {};
function openToolWindow(key) {
  const page = TOOL_PAGES[key];
  const { server } = readConfig();
  if (!page || !server) return;
  const existing = toolWindows[key];
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600, autoHideMenuBar: true, title: page.title,
    icon: path.join(__dirname, "icon.png"), backgroundColor: "#ffffff", webPreferences: TOOL_WEB_PREFERENCES,
  });
  toolWindows[key] = win;
  win.on("closed", () => { delete toolWindows[key]; });
  win.webContents.setWindowOpenHandler(appWindowOpenHandler(() => win.webContents.getURL() || `https://${server}/`));
  win.loadURL(`https://${server}${page.path}`);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 640,
    title: "BoxSys PDV",
    icon: path.join(__dirname, "icon.png"),
    backgroundColor: "#0f172a",
    // Aberto pelo Windows na inicialização (--hidden): fica só na bandeja, recebendo
    // impressões; o operador abre a janela pelo ícone quando precisar.
    show: !startedHidden,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!startedHidden) mainWindow.maximize();
  startedHidden = false;

  // External links open in the OS browser, not inside the PDV window
  // Exceção: vitrine pública da própria loja (/s/<slug>/...) abre numa janela do
  // próprio app (Chromium atual) — o navegador padrão do PC do cliente pode ser
  // muito antigo (ex.: Edge legado) e não renderizar o catálogo.
  mainWindow.webContents.setWindowOpenHandler(appWindowOpenHandler(() => mainWindow.webContents.getURL()));

  // Connection lost / server unreachable → offline screen with retry
  mainWindow.webContents.on("did-fail-load", (_e, code, _desc, validatedURL) => {
    // Ignore aborts (code -3) triggered by in-app navigation
    if (code === -3) return;
    if (validatedURL && validatedURL.startsWith("http")) {
      mainWindow.loadFile(path.join(__dirname, "offline.html"));
    }
  });

  // Fechar a janela (botão X) minimiza pra bandeja em vez de encerrar o
  // processo — necessário pra notificações push e impressão remota
  // continuarem funcionando mesmo com a janela "fechada". Só "Sair" (menu ou
  // bandeja) ou before-quit do SO de fato encerram (ver isQuitting acima).
  mainWindow.on("close", (e) => {
    if (isQuitting) return;
    e.preventDefault();
    mainWindow.hide();
    maybeShowTrayNotice();
  });

  loadEntry();
}

function loadEntry() {
  const { server, mode } = readConfig();
  if (server) {
    mainWindow.setTitle(windowTitle(mode));
    mainWindow.loadURL(entryUrl(server, mode));
  } else {
    mainWindow.setTitle("BoxSys — Configuração");
    mainWindow.loadFile(path.join(__dirname, "setup.html"));
  }
}

// O app desktop aponta para o sistema web. Ao pedir uma recarga manual, a
// intenção do operador é ver a versão mais recente: limpa somente o cache da
// página e o Service Worker, preservando login, terminal vinculado, impressoras
// e fila offline no perfil do Electron.
async function reloadEntryFromServer() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const ses = mainWindow.webContents.session;
    await ses.clearCache();
    await mainWindow.webContents.executeJavaScript(
      `navigator.serviceWorker?.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister())))`,
      true
    ).catch(() => {});
  } finally {
    loadEntry();
  }
}

// ─── Printer config window ───────────────────────────────────────────────────
let printerConfigWindow = null;

function openPrinterConfigWindow() {
  if (printerConfigWindow) {
    printerConfigWindow.focus();
    return;
  }
  printerConfigWindow = new BrowserWindow({
    width: 900,
    height: 680,
    minWidth: 760,
    minHeight: 520,
    resizable: true,
    minimizable: false,
    maximizable: true,
    parent: mainWindow,
    modal: false,
    title: "Configurar Impressoras",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  printerConfigWindow.setMenuBarVisibility(false);
  printerConfigWindow.loadFile(path.join(__dirname, "printer-config.html"));
  printerConfigWindow.on("closed", () => { printerConfigWindow = null; });
}

// ─── Pairing window ──────────────────────────────────────────────────────────
let pairingWindow = null;

function openPairingWindow() {
  if (pairingWindow) {
    pairingWindow.focus();
    return;
  }
  pairingWindow = new BrowserWindow({
    width: 420,
    height: 480,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: mainWindow,
    modal: false,
    title: "Vincular Dispositivo",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  pairingWindow.setMenuBarVisibility(false);
  pairingWindow.loadFile(path.join(__dirname, "pairing.html"));
  pairingWindow.on("closed", () => { pairingWindow = null; });
}

// ─── Menu ────────────────────────────────────────────────────────────────────
function buildMenu() {
  // No Caixa Clássico a própria tela usa F2/F3/F4/F6/F7/F9/F10: o menu nativo não pode
  // capturar essas teclas antes dela.
  const classic = readConfig().mode === "classic";
  const fkey = (key) => (classic ? undefined : key);
  const template = [
    {
      label: "PDV",
      submenu: [
        { label: "Recarregar", accelerator: "CmdOrCtrl+R", click: () => reloadEntryFromServer() },
        {
          label: "Limpar Cache e Recarregar",
          accelerator: "CmdOrCtrl+Shift+R",
          click: async () => {
            try {
              await reloadEntryFromServer();
            } catch (err) {
              dialog.showMessageBox(mainWindow, {
                type: "error", title: "Limpar Cache",
                message: `Não foi possível limpar o cache: ${err?.message || err}`,
              });
            }
          },
        },
        { label: "Tela Cheia", accelerator: "F11", click: () => mainWindow.setFullScreen(!mainWindow.isFullScreen()) },
        { type: "separator" },
        { label: "Abrir Gaveta", accelerator: fkey("F4"), click: () => mainWindow.webContents.send("pdv:shortcut", "open-drawer") },
        { label: "Buscar Produto", accelerator: fkey("F2"), click: () => mainWindow.webContents.send("pdv:shortcut", "focus-search") },
        { label: "Finalizar Venda", accelerator: fkey("F8"), click: () => mainWindow.webContents.send("pdv:shortcut", "checkout") },
        { label: "Nova Venda / Limpar Carrinho", accelerator: fkey("F9"), click: () => mainWindow.webContents.send("pdv:shortcut", "new-sale") },
        { type: "separator" },
        { label: "Orçamentos", accelerator: "CmdOrCtrl+Alt+O", click: () => openToolWindow("orcamentos") },
        { label: "Ordens de Serviço", accelerator: "CmdOrCtrl+Alt+S", click: () => openToolWindow("os") },
        { type: "separator" },
        {
          label: "Reconfigurar Terminal...",
          click: async () => {
            const { response } = await dialog.showMessageBox(mainWindow, {
              type: "question",
              buttons: ["Cancelar", "Reconfigurar"],
              defaultId: 1,
              title: "Reconfigurar Terminal",
              message: "Deseja trocar o endereço da loja e/ou o modo deste terminal (PDV / Sistema Completo)?",
            });
            if (response === 1) {
              mainWindow.setTitle("BoxSys — Configuração");
              mainWindow.loadFile(path.join(__dirname, "setup.html"));
            }
          },
        },
        { type: "separator" },
        { label: "Configurar Impressoras...", click: () => openPrinterConfigWindow() },
        { label: "Vincular Dispositivo...", click: () => openPairingWindow() },
        {
          label: "Enviar diagnóstico ao suporte",
          click: async () => {
            try {
              if (!diagnostics) throw new Error("Diagnóstico indisponível.");
              await diagnostics.sendSupportBundle();
              dialog.showMessageBox(mainWindow, { type: "info", title: "Diagnóstico", message: "Diagnóstico enviado ao suporte. Obrigado!" });
            } catch (err) {
              dialog.showMessageBox(mainWindow, { type: "error", title: "Diagnóstico", message: "Não foi possível enviar o diagnóstico.", detail: String(err?.message || err) });
            }
          },
        },
        { type: "separator" },
        {
          label: "Verificar Atualizações...",
          click: async () => {
            try {
              if (process.windowsStore) {
                dialog.showMessageBox(mainWindow, {
                  type: "info", title: "Atualizações",
                  message: "Esta versão é atualizada automaticamente pela Microsoft Store.",
                });
                return;
              }
              const result = await autoUpdater.checkForUpdates();
              if (!result || result.updateInfo.version === app.getVersion()) {
                dialog.showMessageBox(mainWindow, {
                  type: "info", title: "Atualizações",
                  message: "Você já está usando a versão mais recente do BoxSys.",
                });
              }
            } catch (err) {
              dialog.showMessageBox(mainWindow, {
                type: "error", title: "Atualizações",
                message: `Não foi possível verificar atualizações: ${err?.message || err}`,
              });
            }
          },
        },
        { type: "separator" },
        { label: "Sair", accelerator: "CmdOrCtrl+Q", click: () => { isQuitting = true; app.quit(); } },
      ],
    },
    {
      label: "Exibir",
      submenu: [
        { role: "zoomIn", label: "Aumentar Zoom" },
        { role: "zoomOut", label: "Diminuir Zoom" },
        { role: "resetZoom", label: "Zoom Padrão" },
        { type: "separator" },
        { role: "toggleDevTools", label: "DevTools" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ─── IPC ─────────────────────────────────────────────────────────────────────
ipcMain.handle("setup:get-current", () => {
  const { server, mode } = readConfig();
  return { server: server || "", mode: normalizeMode(mode) };
});

ipcMain.handle("setup:save-server", async (_e, input, mode) => {
  const server = normalizeServer(input);
  if (!server) return { ok: false, error: "Endereço inválido. Ex: minhaloja.boxsys.com.br" };

  const reachable = await testServer(server);
  if (!reachable) return { ok: false, error: "Não foi possível conectar a este servidor. Verifique o endereço e sua internet." };

  const resolvedMode = normalizeMode(mode);
  writeConfig({ ...readConfig(), server, mode: resolvedMode });
  buildMenu(); // o modo clássico libera as teclas F2/F4/F8/F9 para a própria tela
  mainWindow.setTitle(windowTitle(resolvedMode));
  mainWindow.loadURL(entryUrl(server, resolvedMode));
  return { ok: true };
});

ipcMain.handle("app:retry", () => {
  loadEntry();
  return true;
});

// ─── Printer IPC ─────────────────────────────────────────────────────────────
ipcMain.handle("printer:list-ports", async () => {
  try {
    const ports = await SerialPort.list();
    return ports.map((p) => ({
      path: p.path,
      manufacturer: p.manufacturer || null,
      serialNumber: p.serialNumber || null,
    }));
  } catch {
    return [];
  }
});

// Impressoras instaladas no Windows via driver comum (a maioria das térmicas
// USB modernas aparecem assim, não como porta COM) — lista nativa do próprio
// Electron, sem depender de nenhum módulo externo.
ipcMain.handle("printer:list-usb", async () => {
  try {
    const list = await mainWindow.webContents.getPrintersAsync();
    return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
  } catch {
    return [];
  }
});

ipcMain.handle("printer:get-config", () => getPrinterConfig());

ipcMain.handle("printer:save-config", (_e, cfg) => {
  savePrinterConfig(cfg);
  return { ok: true };
});

ipcMain.handle("printer:test", async (_e, cfg) => {
  const config = cfg || getPrinterConfig();
  if (!config) return { ok: false, error: "Nenhuma impressora configurada" };
  return printerModule.testConnection(config);
});

// Resolve qual config de impressora térmica usar pro cupom de venda — prioriza
// uma impressora role "receipt" cadastrada no novo sistema (multi-impressora,
// backend), caindo pro config.json legado (impressora única, pré-atualização)
// quando o terminal ainda não foi pareado ou não tem nenhuma cadastrada assim.
// Mantém quem já usava impressora funcionando sem precisar reconfigurar nada.
async function resolveReceiptPrinterConfig() {
  try {
    const printer = await findPrinterForRole("receipt");
    if (printer) return printer.config;
  } catch {
    // sem terminal pareado, sem conexão, etc. — cai pro legado abaixo
  }
  return getPrinterConfig();
}

ipcMain.handle("printer:set-logo", (_e, marker) => { printerModule.setReceiptLogo(marker); return true; });

ipcMain.handle("printer:print-receipt", async (_e, text) => {
  const config = await resolveReceiptPrinterConfig();
  if (!config) return { ok: false, error: "Nenhuma impressora térmica configurada" };
  return printerModule.printReceipt(text, config);
});

ipcMain.handle("printer:open-drawer", async () => {
  const config = await resolveReceiptPrinterConfig();
  if (!config) return { ok: false, error: "Nenhuma impressora térmica configurada" };
  return printerModule.openCashDrawer(config);
});

// A tela (logada) entrega a credencial do terminal emitida pelo servidor; a partir daí o
// processo principal mantém a conexão de impressão remota sozinho.
// Abre a janela de vínculo a partir da tela de impressoras (quando o terminal ainda não está vinculado).
ipcMain.handle("pairing:open-window", () => { openPairingWindow(); });

ipcMain.handle("terminal:set-token", (_e, token) => {
  if (typeof token !== "string" || !token) return { ok: false };
  if (readConfig().terminalToken !== token) writeConfig({ ...readConfig(), terminalToken: token });
  startRemotePrint();
  dataSync?.syncNow(); // já baixa o pacote offline com a credencial recém-recebida
  return { ok: true };
});

// Força o download do pacote offline agora (botão "atualizar dados" do PDV clássico).
ipcMain.handle("offline:sync-now", async () => {
  if (!dataSync) return { ok: false, error: "Sincronização indisponível." };
  return dataSync.syncNow();
});

ipcMain.handle("terminal:remote-print-status", () => ({
  hasToken: !!readConfig().terminalToken,
  connected: remotePrint.isConnected(),
}));

// ─── Pairing IPC ─────────────────────────────────────────────────────────────
ipcMain.handle("pairing:get-state", () => ({
  terminalUid: getTerminalUid(),
  paired: getPairedTerminal(),
  hasServer: !!readConfig().server,
}));

ipcMain.handle("pairing:request-code", async () => {
  try {
    const terminal_uid = getTerminalUid();
    const result = await apiRequest("POST", "/desktop-terminals/pairing-code", { terminal_uid });
    return { ok: true, code: result.code, expiresInSeconds: result.expires_in_seconds };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("pairing:check-status", async () => {
  try {
    const terminal_uid = getTerminalUid();
    const result = await apiRequest("GET", `/desktop-terminals/pairing-status/${terminal_uid}`);
    if (result.paired && result.terminal) {
      savePairedTerminal(result.terminal);
    }
    return result;
  } catch (err) {
    return { paired: false, error: err.message };
  }
});

// ─── Printers IPC (múltiplas impressoras, CRUD no backend) ──────────────────
// A lista de impressoras mora no backend (DesktopPrinter), não mais só no
// config.json local — precisa do terminal já pareado pra funcionar.
function requirePairedTerminalId() {
  const terminal = getPairedTerminal();
  if (!terminal?.id) throw new Error("Este terminal ainda não está vinculado. Use Vincular Dispositivo primeiro.");
  return terminal.id;
}

ipcMain.handle("printers:list", async () => {
  try {
    const terminalId = requirePairedTerminalId();
    const terminals = await apiRequestAuthed("GET", "/desktop-terminals");
    const mine = Array.isArray(terminals) ? terminals.find((t) => t.id === terminalId) : null;
    return { ok: true, printers: mine?.printers || [] };
  } catch (err) {
    return { ok: false, error: err.message, printers: [] };
  }
});

ipcMain.handle("printers:create", async (_e, printer) => {
  try {
    const terminalId = requirePairedTerminalId();
    const result = await apiRequestAuthed("POST", `/desktop-terminals/${terminalId}/printers`, printer);
    return { ok: true, printer: result };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("printers:update", async (_e, printerId, printer) => {
  try {
    const terminalId = requirePairedTerminalId();
    await apiRequestAuthed("PUT", `/desktop-terminals/${terminalId}/printers/${printerId}`, printer);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("printers:delete", async (_e, printerId) => {
  try {
    const terminalId = requirePairedTerminalId();
    await apiRequestAuthed("DELETE", `/desktop-terminals/${terminalId}/printers/${printerId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("printers:test", async (_e, config) => printerModule.testConnection(config));

// Imprime num cupom térmico pelo "papel" (role) da impressora, não pela impressora
// especificamente — quem chama não precisa saber qual impressora física está
// configurada, só que quer imprimir "o cupom de venda" (role receipt). Vale só
// pra impressoras térmicas (ESC/POS); role "service_order" (A4) usa a impressora
// padrão do Windows via window.print() direto no renderer, não passa por aqui.
ipcMain.handle("printers:print-by-role", async (_e, role, text) => {
  try {
    requirePairedTerminalId();
    const printer = await findPrinterForRole(role);
    if (!printer) return { ok: false, error: `Nenhuma impressora térmica configurada para "${role}" neste terminal` };
    return printerModule.printReceipt(text, printer.config);
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ─── Impressão de HTML (A4, DANFE, etiquetas) em impressora do Windows ───────
// Renderiza o HTML numa janela invisível e manda para a impressora cadastrada no uso (role),
// sem abrir a janela de impressão. Se a impressora não responde, devolve o erro (quem chama
// cai no diálogo normal).
// size = { widthMm, heightMm }: tamanho exato da página (fileira inteira de etiquetas). Sem isso o driver usa o
// papel padrão dele e as etiquetas das pontas saem cortadas.
// Envia a página ao driver; sempre resolve com { ok, error }.
function sendPrint(win, options) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    // se o driver nunca responder, não deixa a tela esperando para sempre
    const timer = setTimeout(() => finish({ ok: false, error: "A impressora não respondeu em 45 segundos." }), 45000);
    try {
      win.webContents.print(options, (ok, reason) => {
        clearTimeout(timer);
        finish(ok ? { ok: true } : { ok: false, error: reason ? String(reason) : "A impressora recusou o trabalho." });
      });
    } catch (err) {
      clearTimeout(timer);
      finish({ ok: false, error: err.message });
    }
  });
}

async function printHtmlOnDevice(html, deviceName, size) {
  log.info(`[print-html] impressora="${deviceName || "(padrão)"}" tamanho=${size ? `${size.widthMm}x${size.heightMm}mm` : "driver"} bytes=${html.length}`);

  // A impressora cadastrada precisa existir no Windows com exatamente esse nome.
  if (deviceName) {
    try {
      const installed = await mainWindow.webContents.getPrintersAsync();
      if (!installed.some((p) => p.name === deviceName)) {
        const names = installed.map((p) => p.name).join(" | ") || "nenhuma";
        log.warn(`[print-html] impressora "${deviceName}" não encontrada. Instaladas: ${names}`);
        return { ok: false, error: `A impressora "${deviceName}" não está instalada neste Windows (nome mudou ou foi removida). Em Configurar impressoras, escolha-a de novo. Instaladas: ${names}.` };
      }
    } catch (err) {
      log.warn("[print-html] não foi possível listar impressoras: " + err.message);
    }
  }

  // Janela fora da tela (e não "show:false"): alguns drivers (ex.: Argox/PPLA) imprimem em branco quando a página
  // nunca chegou a ser pintada numa janela oculta.
  const win = new BrowserWindow({
    show: true, x: -12000, y: -12000, width: 1000, height: 700, frame: false, skipTaskbar: true, focusable: false,
    webPreferences: { sandbox: true, javascript: true, backgroundThrottling: false },
  });
  try {
    await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    // etiquetas ajustam o conteúdo por script e avisam com window.__labelsReady
    for (let i = 0; i < 80; i++) {
      const ready = await win.webContents.executeJavaScript("(window.__labelsReady === true) || !document.querySelector('.label-safe')").catch(() => true);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    // dá tempo de desenhar (fontes, SVG do código de barras) e força um repaint antes de mandar ao driver
    await new Promise((r) => setTimeout(r, 900));
    try { win.webContents.invalidate(); } catch {}
    await new Promise((r) => setTimeout(r, 150));

    const base = { silent: true, printBackground: true, deviceName: deviceName || undefined, margins: { marginType: "none" } };
    const pageSize = size && size.widthMm > 0 && size.heightMm > 0
      ? { width: Math.round(size.widthMm * 1000), height: Math.round(size.heightMm * 1000) }
      : undefined;

    // 1ª tentativa: com o tamanho exato da fileira. Se o driver recusar, tenta de novo com o papel dele.
    let result = await sendPrint(win, pageSize ? { ...base, pageSize } : base);
    if (!result.ok && pageSize) {
      log.warn(`[print-html] falhou com tamanho ${size.widthMm}x${size.heightMm}mm (${result.error}); tentando com o papel do driver`);
      result = await sendPrint(win, base);
      if (result.ok) log.info("[print-html] ok com o papel do driver (o tamanho exato foi recusado)");
    }
    if (result.ok) log.info("[print-html] enviado ao spooler");
    else log.warn("[print-html] falhou: " + result.error);
    return result;
  } catch (err) {
    log.warn("[print-html] erro: " + err.message);
    return { ok: false, error: err.message };
  } finally {
    setTimeout(() => { try { win.destroy(); } catch {} }, 1500);
  }
}

ipcMain.handle("printers:print-html-by-role", async (_e, role, html, size) => {
  try {
    requirePairedTerminalId();
    const printer = await findPrinterForRole(role);
    if (!printer) return { ok: false, error: `Nenhuma impressora configurada para "${role}" neste terminal`, notConfigured: true };
    return await printHtmlOnDevice(html, printer.config?.usbPrinterName, size);
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("printers:print-html-test", async (_e, config, role) => {
  const name = role === "label" ? "Etiquetadora" : role === "danfe" ? "DANFE A4" : "Ordem de Serviço A4";
  const html = `<!doctype html><meta charset="utf-8"><style>body{font-family:Arial;padding:12mm}h1{font-size:18px}</style><h1>Teste de impressão — ${name}</h1><p>BoxSys Store · ${new Date().toLocaleString("pt-BR")}</p><p>Se você está lendo isto no papel, a impressora está configurada.</p>`;
  return printHtmlOnDevice(html, config?.usbPrinterName);
});

// ─── Offline SQLite IPC ──────────────────────────────────────────────────────
ipcMain.handle("db:save-cache", (_e, key, value) => offlineDb.saveCache(key, value));
ipcMain.handle("db:get-cache", (_e, key) => offlineDb.getCache(key));
ipcMain.handle("db:enqueue-op", (_e, type, localId, payload, createdAt) =>
  offlineDb.enqueueOp(type, localId, payload, createdAt)
);
ipcMain.handle("db:list-ops", (_e, type) => offlineDb.listOps(type));
ipcMain.handle("db:count-ops", (_e, type) => offlineDb.countOps(type));
ipcMain.handle("db:remove-op", (_e, localId) => offlineDb.removeOp(localId));

// ─── Auto-update ─────────────────────────────────────────────────────────────
// Checa e baixa a atualização em segundo plano; só instala quando o app fechar
// (nunca no meio de uma venda) ou se o operador confirmar manualmente pelo aviso.
// Grava o que o autoUpdater faz de verdade (checagem, download, erro) num arquivo
// acessível pelo usuário — sem isso, uma falha de update só aparecia no
// console.error, invisível no app empacotado (sem terminal visível).
log.transports.file.level = "info";
autoUpdater.logger = log;

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

// Ao instalar uma atualização o app PRECISA sair de verdade: sem isso o botão X só esconde a
// janela na bandeja e o instalador não consegue fechar o app ("Não é possível fechar").
autoUpdater.on("before-quit-for-update", () => { isQuitting = true; });

autoUpdater.on("update-downloaded", () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["Depois", "Reiniciar Agora"],
      defaultId: 0,
      title: "Atualização pronta",
      message: "Uma nova versão do BoxSys foi baixada. Ela será instalada automaticamente ao fechar o app, ou você pode reiniciar agora.",
    }).then(({ response }) => {
      if (response === 1) autoUpdater.quitAndInstall();
    });
  }
});

autoUpdater.on("error", (err) => {
  console.error("[autoUpdater] erro:", err?.message || err);
});

// Versão da Microsoft Store (MSIX): quem atualiza é a própria Store, o electron-updater não se aplica.
const IS_STORE_BUILD = !!process.windowsStore;

function checkForUpdates() {
  if (IS_STORE_BUILD) return;
  autoUpdater.checkForUpdates().catch((err) => {
    console.error("[autoUpdater] falha ao checar atualização:", err?.message || err);
  });
}

// Alguém tentou abrir uma segunda instância (ícone clicado de novo) — em vez de
// deixar o Electron seguir com esse processo novo (que já se encerrou via
// app.quit() acima), traz a janela existente pra frente.
app.on("second-instance", () => {
  showMainWindow();
});

// ─── Downloads ───────────────────────────────────────────────────────────────
// Sem isto o Windows mostra a janela "Salvar como" a cada DANFE/cupom/XML (o navegador web salva direto em Downloads).
// Aqui salva direto na pasta Downloads (sem sobrescrever: "nome (1).pdf") e, ao terminar, PDF abre no leitor padrão (ver/imprimir)
// e os demais arquivos (XML, ZIP, planilhas) avisam onde foram salvos.
function uniquePath(dir, name) {
  const base = path.basename(String(name || "arquivo")).replace(/[\/:*?"<>|]+/g, "_") || "arquivo";
  const ext = path.extname(base), stem = base.slice(0, base.length - ext.length);
  let p = path.join(dir, base), i = 1;
  while (fs.existsSync(p)) p = path.join(dir, `${stem} (${i++})${ext}`);
  return p;
}
function installDownloadHandler(ses) {
  ses.on("will-download", (_event, item) => {
    try {
      const target = uniquePath(app.getPath("downloads"), item.getFilename());
      item.setSavePath(target);
      item.once("done", (_e, state) => {
        if (state !== "completed") { log.warn(`[download] nao concluiu: ${path.basename(target)} (${state})`); return; }
        const isPdf = /\.pdf$/i.test(target) || /pdf/i.test(item.getMimeType() || "");
        if (isPdf) { shell.openPath(target).then((err) => { if (err) { log.warn(`[download] nao abriu o PDF: ${err}`); shell.showItemInFolder(target); } }); return; }
        if (Notification.isSupported()) {
          const n = new Notification({ title: "Arquivo salvo", body: `${path.basename(target)} — em Downloads. Clique para abrir a pasta.` });
          n.on("click", () => shell.showItemInFolder(target));
          n.show();
        }
      });
    } catch (e) { log.warn(`[download] falhou ao preparar: ${e && e.message}`); }
  });
}

// ─── Lifecycle ───────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  // Recupera vínculo/impressoras/fila do app antigo (a pasta de dados mudou com o novo nome) ANTES de ler qualquer config.
  legacyMigration.beforeDb({ app, log });
  offlineDb.initDb(app);
  legacyMigration.afterDb({ app, offlineDb, log });
  // Guarda o site em disco para o PDV abrir mesmo sem internet (ver webcache.cjs).
  installDownloadHandler(session.defaultSession);
  const siteCache = webcache.install(session.defaultSession, () => readConfig().server, app.getPath("userData"));
  // Depois que a tela carregou (e foi gravada no cache), completa o resto em segundo plano.
  setTimeout(() => siteCache.prefetchAssets().catch(() => {}), 15000);
  // Registra travamentos/quedas e envia ao servidor (ver diagnostics.cjs). Antes de criar
  // as janelas, para já observar a primeira.
  diagnostics = diagnosticsModule.install({
    app,
    log,
    send: (entries) => terminalRequest("POST", "/desktop-terminals/me/logs", { entries }),
  });
  buildMenu();
  createTray();
  createWindow();

  // Receber impressões remotas exige o app rodando: abre junto com o Windows (na bandeja)
  // e conecta ao servidor sem depender da tela/login.
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: true, args: ["--hidden"] });
  }
  startRemotePrint();

  // Baixa em segundo plano os dados da loja para vender offline (produtos leves, vendedores…).
  dataSync = offlineSync.start({
    log,
    saveCache: (key, value) => offlineDb.saveCache(key, value),
    fetchSnapshot: () => terminalRequest("GET", "/desktop-terminals/me/snapshot"),
  });

  // Checagem assíncrona — não atrasa a abertura da janela principal.
  checkForUpdates();
  setInterval(checkForUpdates, 4 * 60 * 60 * 1000); // a cada 4 horas

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showMainWindow();
  });
});

// A janela agora só esconde ao fechar (ver handler "close" em createWindow),
// então isso só dispara em cenários raros (todas as janelas destruídas sem
// passar pelo handler, ex.: crash) — mantido por segurança, não é mais o
// caminho normal de saída.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && isQuitting) app.quit();
});

// Cobre qualquer caminho de saída que não passe pelos cliques customizados
// (Cmd+Q no macOS, "Encerrar tarefa" do SO, etc.) — garante que o handler de
// "close" da janela não fique tentando esconder um app que já está saindo.
app.on("before-quit", () => { isQuitting = true; });
