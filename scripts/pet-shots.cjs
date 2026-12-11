// Capturas de tela da Agenda Pet em vários tamanhos, logado na conta de teste (loja "Pet Teste").
// Pré-requisito: npx vite --config vite.pet-preview.config.ts  (porta 4180, em outro terminal/background)
// Uso: node scripts/pet-shots.cjs <saida-dir> [rota1,rota2,...] [larguras 375,768,1440]
//   rotas do painel: /admin/agenda-pet, /admin/agenda-pet/pets, ... ; página pública: /s/pet-teste/agendar
// Ambiente: PLAYWRIGHT_MODULE (padrão abaixo), BROWSER_PATH (padrão Chrome), PET_EMAIL / PET_PASSWORD.
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "C:/Users/santosED/Desktop/cardapio-delivery/node_modules/playwright");
const BASE = process.env.PET_URL || "http://127.0.0.1:4180";
const out = path.resolve(process.argv[2] || "tmp/pet-shots");
const routes = (process.argv[3] || "/admin/agenda-pet").split(",").map((r) => r.replace(/^.*?(\/admin|\/s\/|\/agendar)/, "$1")); // Git Bash converte "/x" em "C:/Program Files/Git/x"
const widths = (process.argv[4] || "375,768,1440").split(",").map(Number);
fs.mkdirSync(out, { recursive: true });
(async () => {
  if (!process.env.PET_EMAIL || !process.env.PET_PASSWORD) throw new Error("Defina PET_EMAIL e PET_PASSWORD (conta de teste da loja pet).");
  const login = await fetch("https://store.boxsys.com.br/api/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.PET_EMAIL, password: process.env.PET_PASSWORD }),
  }).then((r) => r.json());
  const user = { ...login.user, fluxo_producao_enabled: !!login.tenant?.fluxo_producao_enabled, pet_enabled: !!login.tenant?.pet_enabled, grafica_enabled: !!login.tenant?.grafica_enabled, food_enabled: !!login.tenant?.food_enabled };
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  try {
    for (const w of widths) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 800 : w < 900 ? 1024 : 900 }, deviceScaleFactor: 1, serviceWorkers: "block" });
      await ctx.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", u); }, [login.token, JSON.stringify(user)]);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
      for (const r of routes) {
        await page.goto(BASE + r, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(1200);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        const name = `${r.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}__${w}.png`;
        await page.screenshot({ path: path.join(out, name), fullPage: true });
        console.log(`${name}  overflowX=${overflow}px`);
      }
      if (errors.length) console.log(`[${w}px] erros de console:`, [...new Set(errors)].slice(0, 5));
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
