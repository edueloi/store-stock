# Agenda Pet — padrão visual e de responsividade (v3, redesign)

Leia também: `src/components/ui/PADRAO-TELAS.md` (padrão geral de telas do sistema) e a API em `docs/agenda-pet.md`.
Objetivo: o módulo inteiro (painel + página pública) deve parecer UM produto só, polido, caloroso e profissional, igual ao nível das melhores telas do sistema (ContasPagar, Settings). Hoje está "feio e sem sentido": corrigir.

## Como ver o resultado (OBRIGATÓRIO: confira com capturas de tela, não só com tsc)
- O servidor de pré-visualização JÁ está rodando em http://127.0.0.1:4180 (Vite apontando para a API real). Se não responder: `export PATH="$HOME/AppData/Local/nvs/node/22.23.1/x64:$PATH"; npx vite --config vite.pet-preview.config.ts` (em background).
- Capturas logadas na loja de teste (Pet Teste, já tem 4 serviços, 2 profissionais, horários e 1 agendamento): `node scripts/pet-shots.cjs tmp/<seu-nome> <rotas separadas por vírgula> 375,768,1440`
  Rotas: `/admin/agenda-pet`, `/admin/agenda-pet/pets`, `/servicos`, `/profissionais`, `/horarios`, `/pagina`, `/mensagens` (todas começam com `/admin/agenda-pet`), página pública `/s/pet-teste/agendar`.
  O script imprime `overflowX=Npx` (deve ser 0 em todas as larguras) e erros de console. Abra os PNGs com a ferramenta Read e CRITIQUE de verdade: alinhamento, espaçamento, hierarquia, cortes de texto, botões espremidos, vazio estranho. Itere até ficar bonito. Para ver modais/estados (novo agendamento, editar serviço, vazio), estenda um script próprio em tmp/ com Playwright (mesmo módulo e Chrome usados no pet-shots.cjs) clicando nos botões.
- A API é a de PRODUÇÃO (loja de teste): criar/editar dados de teste é aceitável, mas NUNCA mexa em outras lojas. Não apague os dados semente (serviços Banho/Tosa/..., Ana, Carlos).

## Anatomia padrão de cada tela do painel (usar o kit `src/components/ui`)
1. Cabeçalho: `SectionTitle` (ícone, título, descrição curta, ações à direita; em telas pequenas as ações descem para baixo do título e o botão principal ocupa a largura toda).
2. Navegação do módulo: `Tabs` do kit (ou o mesmo componente já usado em ContasPagar), rolável na horizontal só dentro da barra, com ícones; a aba ativa sempre visível (scrollIntoView). Esta navegação já existe em `AgendaPet.tsx`: manter UMA só, padronizada.
3. Indicadores: `StatGrid`/`StatCard` (no máximo 4; 2 colunas no celular, valores nunca cortados; usar `tabular-nums`).
4. Conteúdo: `ContentCard`/`PanelCard`; listas em cards no celular e (quando fizer sentido) tabela/grade no desktop. Nada de tabela com rolagem horizontal escondida no celular: vira lista de cards.
5. Modais: `Modal`/`Drawer` do kit; no celular viram tela cheia (bottom-sheet) com rodapé fixo de ações; formulários com `FormRow`, rótulos claros, ajuda curta, validação inline, botão primário à direita (desktop) / largura total (celular).
6. Estados: carregamento com skeleton (não texto solto), vazio com `EmptyState` + ação + dica do próximo passo (ex.: "Cadastre o primeiro serviço"), erro com `Alert` + "Tentar de novo".
7. Texto: pt-BR correto (datas com `Intl.DateTimeFormat('pt-BR')`, "10 de dezembro", NUNCA "De" maiúsculo; primeira letra do dia da semana maiúscula é ok), moeda `R$ 1.234,56`, duração "45 min"/"1h 30".

## Layout e responsividade (mobile first: 360 → 1920)
- Breakpoints: base (≤639), sm 640, md 768, lg 1024, xl 1280. Toque mínimo 44px; sem rolagem horizontal da PÁGINA em nenhuma largura (`overflowX=0`); conteúdo com `min-w-0` onde necessário; textos longos com `truncate`/`line-clamp`.
- Em telas ≥1280 usar a largura (grades 3–4 colunas, painel lateral de detalhes); em ≤639 empilhar, barras de ações viram menu "⋯" ou linha rolável, botões principais com largura total.
- Cores: usar o tema do sistema (azul primário do kit) no painel; cores de STATUS consistentes em TODO o módulo (uma única tabela em `src/components/pet-agenda/shared.tsx`): pending=amber, confirmed=blue, checked_in=violet, in_progress=indigo, ready=emerald (destaque), done=slate, cancelled=rose, no_show=orange. Espaçamento em escala de 4px; raio `rounded-xl`/`2xl` nos cards; sombras suaves; ícones lucide 16–20px.
- Acessibilidade: foco visível, `aria-label` em botões só-ícone, contraste AA, `prefers-reduced-motion` respeitado.
- Primeiro uso (loja vazia) deve guiar: um checklist "Comece por aqui" (1. serviços, 2. profissionais, 3. horários, 4. compartilhar a página) com progresso, na Agenda.

## Propriedade de arquivos (não editar arquivos de outro agente)
- Agente AGENDA: `src/views/Dashboard/AgendaPet.tsx`, `src/components/pet-agenda/{shared.tsx,AgendaView,DayGrid,WeekGrid,ListView,ApptDetailModal,ApptActions,NewAppointmentModal,RescheduleModal,SlotPicker,BlockModal,RecordModal,RecordSummary}.tsx`. É dono de `shared.tsx` (status, formatadores, componentes pequenos reutilizáveis); os outros agentes só IMPORTAM de lá — se precisarem de algo novo compartilhado, criem em arquivo próprio.
- Agente CADASTROS: `PetsPage.tsx`, `ServicesPage.tsx`, `ProfessionalsPage.tsx`.
- Agente CONFIG: `SchedulePage.tsx`, `BookingPagePanel.tsx`, `MessagesPage.tsx`.
- Agente PÚBLICA: `src/views/Public/PetBooking.tsx` e `src/components/pet-booking/*`.
- Todos: `api.ts` e `types.ts` de `pet-agenda` só mudam se for indispensável e de forma compatível (avisar no relatório).
- Não mexer em backend, AdminDashboard.tsx, App.tsx. Não fazer commit/push/deploy. `tsc` completo leva ~6 min: rode UMA vez no fim com `timeout 560 npx tsc --noEmit -p tsconfig.json 2>&1 | grep -iE "pet-agenda|pet-booking|AgendaPet|PetBooking"` (Node 22: `export PATH="$HOME/AppData/Local/nvs/node/22.23.1/x64:$PATH"`) e corrija os erros dos SEUS arquivos. Arquivos podem usar CRLF: prefira a ferramenta Edit; o Bash come barras invertidas em `node -e` inline — grave scripts em arquivo.
- Relatório final: arquivos alterados, o que melhorou (antes/depois), o que ficou pendente, e o resultado do `overflowX` por tela/largura.
