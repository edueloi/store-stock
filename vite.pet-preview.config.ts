// Pré-visualização local do painel/página da Agenda Pet usando a API real (store.boxsys.com.br).
// Uso: npx vite --config vite.pet-preview.config.ts   (porta 4180). Só para desenvolvimento/capturas de tela.
import { defineConfig, mergeConfig } from "vite";
import base from "./vite.config";

export default defineConfig((env) => {
  const resolved = typeof base === "function" ? (base as any)(env) : base;
  return mergeConfig(resolved, {
    server: {
      port: 4180,
      strictPort: true,
      host: "127.0.0.1",
      proxy: {
        "/api": { target: "https://store.boxsys.com.br", changeOrigin: true, secure: true },
        "/uploads": { target: "https://store.boxsys.com.br", changeOrigin: true, secure: true },
      },
    },
  });
});
