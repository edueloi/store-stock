import { useEffect } from "react";
import { apiBase } from "./api";

/**
 * Torna a página instalável como app da loja: troca o manifest padrão do sistema
 * (injetado pelo index.html), o apple-touch-icon, o theme-color e o título, e
 * restaura tudo ao sair da página para não afetar o resto do sistema.
 *
 * O service worker NÃO é registrado aqui: o app já registra o SW global (src/sw.ts,
 * escopo "/", com handler fetch via workbox), que já controla esta página.
 */
export function usePetPageMeta(slug: string, storeName?: string, accentHex?: string) {
  // Manifest + ícones: dependem só do slug.
  useEffect(() => {
    if (!slug) return;
    const head = document.head;
    const base = apiBase(slug);

    const oldManifests = Array.from(head.querySelectorAll<HTMLLinkElement>('link[rel="manifest"]'));
    oldManifests.forEach((l) => l.remove());
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = `${base}/manifest.webmanifest`;
    manifest.dataset.petBooking = "1";
    head.appendChild(manifest);

    const oldTouch = Array.from(head.querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-icon"]'));
    oldTouch.forEach((l) => l.remove());
    const touch = document.createElement("link");
    touch.rel = "apple-touch-icon";
    touch.href = `${base}/icon/192.png`;
    touch.dataset.petBooking = "1";
    head.appendChild(touch);

    const oldIcons = Array.from(head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]'));
    const oldIconHrefs = oldIcons.map((l) => l.href);
    oldIcons.forEach((l) => (l.href = `${base}/icon/192.png`));

    return () => {
      manifest.remove();
      touch.remove();
      oldManifests.forEach((l) => head.appendChild(l));
      oldTouch.forEach((l) => head.appendChild(l));
      oldIcons.forEach((l, i) => (l.href = oldIconHrefs[i]));
    };
  }, [slug]);

  // theme-color
  useEffect(() => {
    if (!accentHex) return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const created = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    const prev = meta.content;
    meta.content = accentHex;
    return () => {
      if (created) meta!.remove();
      else meta!.content = prev;
    };
  }, [accentHex]);

  // título da aba / nome ao adicionar à tela inicial no iOS
  useEffect(() => {
    if (!storeName) return;
    const prevTitle = document.title;
    document.title = storeName;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    const prevApple = meta?.content;
    if (meta) meta.content = storeName;
    return () => {
      document.title = prevTitle;
      if (meta && prevApple !== undefined) meta.content = prevApple;
    };
  }, [storeName]);
}
