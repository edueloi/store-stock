// Abre Orçamentos / Ordens de Serviço numa janela própria a partir do PDV.
// No app desktop (Electron) vira uma janela do app, com o mesmo login e as mesmas impressoras;
// no navegador vira uma nova aba. Exige internet, porque são telas do sistema completo.
export type SystemWindowPage = "orcamentos" | "os";

const PATHS: Record<SystemWindowPage, string> = {
  orcamentos: "/admin/orcamentos",
  os: "/admin/ordens-servico",
};

export function openSystemWindow(page: SystemWindowPage): void {
  window.open(`${window.location.origin}${PATHS[page]}`, "_blank");
}
