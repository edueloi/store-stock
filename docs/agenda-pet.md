# Agenda Pet — contrato (backend, painel, página pública)

Módulo para lojas de banho e tosa / serviços pet: o estabelecimento cadastra serviços, profissionais e horários;
o cliente final agenda sozinho por uma página pública (instalável no celular como app, com a logo da loja);
o painel mostra a agenda do dia/semana. Tudo em pt-BR. Fuso fixo `America/Sao_Paulo` (UTC-03:00, sem horário de verão).

## Liberação e menu
- `Tenant.pet_enabled` (já existe, migration `20261210120000_pet_enabled`). Liberado por plano (feature `agenda_pet`) ou manualmente.
- Chave de menu/permissão: `agenda_pet` (já em `MENU_KEYS`). Rotas admin: `requireMenuPermission("agenda_pet")` + `requireTenantFeature("pet_enabled")`.
- Menu do painel (já pronto em `AdminDashboard.tsx`) aponta para: `/admin/agenda-pet` (agenda), `/pets`, `/servicos`, `/profissionais`, `/horarios`, `/pagina`.
  Lojas com `pet_enabled` têm menu enxuto (sem técnicos, vendedores, NF, maquininhas, O.S., orçamentos, trocas).
- Página pública: `/s/:slug/agendar` (ou `/agendar` em subdomínio da loja). Componente `src/views/Public/PetBooking.tsx` (já registrado no App.tsx).
- Painel: `src/views/Dashboard/AgendaPet.tsx` (já registrado em `agenda-pet/*`).

## Modelos Prisma (tabelas com prefixo `pet_`)
Todos com `tenant_id` e relação com `Tenant`. Datas `DateTime`, valores `Decimal(10,2)`.

- `PetService` (`pet_services`): id, tenant_id, name, description?, price, duration_min (Int, múltiplos de 5), species ("all"|"dog"|"cat"|"other", default "all"),
  price_by_size Json? (`{"small":50,"medium":70,"large":90}` — se existir, substitui `price` conforme o porte do pet), color? (hex), image_url?, is_active (default true), sort_order (Int), created_at, updated_at.
- `PetProfessional` (`pet_professionals`): id, tenant_id, name, photo_url?, specialty?, color?, service_ids Json? (null = faz todos os serviços), is_active, sort_order, created_at, updated_at.
- `PetScheduleSettings` (`pet_schedule_settings`, 1 por tenant, unique tenant_id): slot_step_min (Int, 15|20|30|60, default 30), min_notice_hours (Int, default 2), max_advance_days (Int, default 60),
  auto_confirm (Boolean, default true), capacity (Int, default 1 — atendimentos simultâneos quando não há profissionais cadastrados), cancel_limit_hours (Int, default 4),
  weekly_hours Json (`{"0":[],"1":[{"start":"09:00","end":"12:00"},{"start":"13:00","end":"18:00"}],...,"6":[...]}` — chave = dia da semana 0=domingo; lista vazia = fechado),
  page_title?, page_intro?, cover_url?, accent_color? (default: cor primária da loja), booking_enabled (Boolean, default true), notify_whatsapp (Boolean, default true), created_at, updated_at.
- `PetTimeOff` (`pet_time_off`): id, tenant_id, professional_id? (null = loja toda), start_at, end_at, reason?, created_at.
- `PetPatient` (`pet_patients`) — o pet e o tutor: id, tenant_id, customer_id? (Customer existente), tutor_name, tutor_phone (somente dígitos), tutor_email?, pet_name, species ("dog"|"cat"|"other"), breed?, size ("small"|"medium"|"large"), birth_date? (Date), notes? (alergias, comportamento), photo_url?, created_at, updated_at. Único lógico: (tenant_id, tutor_phone, pet_name).
- `PetAppointment` (`pet_appointments`): id, tenant_id, code (String unique, 10 chars aleatórios URL-safe — token público p/ consultar/cancelar), patient_id, service_id, professional_id?, start_at, end_at (DateTime),
  status ("pending"|"confirmed"|"in_progress"|"done"|"cancelled"|"no_show"), source ("public"|"admin"), price (Decimal — valor do serviço no momento), notes?, cancel_reason?, cancelled_at?, created_at, updated_at.
  Índices: (tenant_id, start_at), (tenant_id, professional_id, start_at), unique code.
  Agendamentos que ocupam horário: status `pending`, `confirmed`, `in_progress`, `done`.

## Motor de horários (backend/services/pet-agenda/slots.ts)
Entrada: tenant, service_id, date (YYYY-MM-DD), professional_id? (opcional). Saída: lista de horários `"HH:mm"` com `professional_ids` livres para aquele horário.
Regras:
1. Dia da semana de `date` → blocos de `weekly_hours`. Slots a cada `slot_step_min` dentro de cada bloco; o serviço (`duration_min`) precisa terminar até o fim do bloco.
2. Sem profissionais ativos cadastrados: a "agenda da loja" tem `capacity` vagas simultâneas (professional_ids = []). Com profissionais: cada um é uma agenda; só os que fazem o serviço (`service_ids` null ou contendo o serviço).
3. Remove horários que colidem com agendamentos que ocupam horário (sobreposição [start,end)), com `PetTimeOff` (do profissional ou da loja toda) e que começam antes de agora + `min_notice_hours`. Limite `max_advance_days`.
4. Se `professional_id` for informado, considera só ele. Se não, um horário está livre se ao menos um profissional (ou a capacidade) estiver livre; `professional_ids` lista os livres.
5. A criação do agendamento revalida tudo dentro de uma transação (evita dois clientes no mesmo horário) e, sem profissional escolhido, atribui automaticamente o menos ocupado do dia.
6. `price` = `price_by_size[size]` se houver, senão `price`.

## API pública (sem login; `:slug` = slug OU subdomain da loja) — prefixo `/api/public/pet-agenda/:slug`
- `GET /` → `{ tenant:{name,slug,logo_url,primary_color,whatsapp,address,city,instagram_url}, settings:{page_title,page_intro,cover_url,accent_color,booking_enabled,auto_confirm,min_notice_hours,max_advance_days,cancel_limit_hours,weekly_hours}, services:[{id,name,description,price,price_by_size,duration_min,species,color,image_url}], professionals:[{id,name,photo_url,specialty,service_ids}] }` (só ativos). 404 se loja sem `pet_enabled`.
- `GET /availability?service_id=&month=YYYY-MM&professional_id=` → `{ days:[{date:"2026-12-10", available:true}] }` (marca dias com ao menos um horário livre).
- `GET /slots?service_id=&date=YYYY-MM-DD&professional_id=` → `{ date, slots:[{ time:"09:00", professional_ids:[3,5] }] }`.
- `POST /appointments` body `{ service_id, date, time, professional_id?, tutor_name, tutor_phone, tutor_email?, pet_name, species, breed?, size, notes? }` → 201 `{ code, status, start_at, end_at, price, service:{name}, professional:{name}|null }`. Faz upsert do `PetPatient`. Status inicial = `confirmed` se `auto_confirm`, senão `pending`. Limite de taxa por IP (ex.: 10/hora). Erros 409 `{error:"Horário indisponível…"}`, 422 validações, 403 se agenda desativada.
- `GET /appointments/:code` → dados do agendamento (para a tela de confirmação / consulta pelo link). `POST /appointments/:code/cancel` body `{reason?}` → respeita `cancel_limit_hours`.
- `GET /manifest.webmanifest` → manifest PWA da loja: `name` (page_title || nome), `short_name` (nome da loja, máx 12), `start_url` `/s/:slug/agendar` (em subdomínio: `/agendar`), `scope` idem, `display:"standalone"`, `background_color:"#ffffff"`, `theme_color` (accent_color || primary_color), `lang:"pt-BR"`, `icons` apontando para `/icon/192.png`, `/icon/512.png` (purpose "any") e `/icon/512-maskable.png` (purpose "maskable").
- `GET /icon/:size.png` (192 | 512 | 512-maskable) → PNG gerado com `sharp` a partir da `logo_url` da loja (fundo branco/cor da marca, logo centralizada com margem; maskable = zona segura de 80%). Sem logo: ícone com a inicial da loja sobre a cor da marca. Cache-Control público de 1 hora.

## API do painel (autenticada) — prefixo `/api/pet-agenda`
- `GET/PUT /settings` (cria o padrão se não existir; PUT valida `weekly_hours` e números).
- `GET/POST /services`, `PUT/DELETE /services/:id` · `GET/POST /professionals`, `PUT/DELETE /professionals/:id` (DELETE desativa se houver histórico).
- `GET/POST /time-off`, `DELETE /time-off/:id`.
- `GET /appointments?from=YYYY-MM-DD&to=YYYY-MM-DD&status=&professional_id=` → lista com `patient`, `service`, `professional` embutidos, ordenada por `start_at`.
- `POST /appointments` (agendamento manual pelo painel; mesmos campos do público + `patient_id?`, `status?`, `force?` para encaixe fora do horário) · `PATCH /appointments/:id` (status, `date`+`time` para remarcar, professional_id, notes, price) · `DELETE /appointments/:id`.
- `GET /slots?service_id=&date=&professional_id=` (mesmo motor do público, usado no agendamento manual e na remarcação).
- `GET /pets?search=` · `POST /pets` · `PUT /pets/:id` · `GET /pets/:id` (com histórico de atendimentos) · `DELETE /pets/:id`.
- `GET /summary?date=YYYY-MM-DD` → `{ today:{total,pending,confirmed,done}, week_total, next:[...próximos 5...], revenue_month }`.
- Notificação: ao criar agendamento público e a loja tiver WhatsApp conectado + `notify_whatsapp`, enviar mensagem de confirmação ao tutor usando o serviço de WhatsApp existente do projeto (se não for trivial ligar, deixar um ponto de extensão `notifyAppointment()` documentado e sem quebrar nada).

## Design (painel e página pública)
- Muito polido, moderno, caloroso (pet), 100% responsivo (mobile primeiro: 360px até 1440px+), toques grandes, sem rolagem horizontal. Respeitar o design system existente (`src/components/ui`, Tailwind, `lucide-react`; ver `Settings.tsx`/`ContasPagar.tsx` como referência de espaçamento e cards).
- Página pública: cor de destaque = `accent_color` ou `primary_color` da loja; logo da loja no topo; capa opcional; fluxo em etapas com barra de progresso: 1) Serviço (cards com preço/duração) → 2) Profissional (opcional, "Sem preferência") → 3) Data (calendário mensal com dias disponíveis destacados) e Horário (chips agrupados por manhã/tarde/noite) → 4) Seus dados e do pet → 5) Confirmação (resumo, botão "Adicionar ao calendário" .ics, botão WhatsApp da loja, link para consultar/cancelar). Estados de carregamento, vazio e erro bem tratados.
- Instalável como app: `<link rel="manifest">` apontando para `/api/public/pet-agenda/:slug/manifest.webmanifest` (injetado dinamicamente pela página), `theme-color`, `apple-touch-icon` com a logo (`/icon/192.png`), título da aba = nome da loja. Botão "Instalar app" (evento `beforeinstallprompt` no Android/Chrome; no iPhone, instrução "Compartilhar → Adicionar à Tela de Início"). Service worker mínimo com handler `fetch` (necessário para instalar): usar/estender o que já existe no projeto, sem interferir no resto do sistema (escopo limitado ou registro só nessa página).
- Painel: Agenda com visão Dia (linha do tempo por profissional), Semana e Lista; cards coloridos por status; ações rápidas (confirmar, iniciar, concluir, faltou, cancelar, remarcar); botão "Novo agendamento" (modal com busca de pet/tutor existente); indicadores no topo (hoje, pendentes, próximo atendimento, faturamento do mês). Telas: Pets & Tutores (busca, ficha com histórico), Serviços Pet (cards, duração, preço por porte), Profissionais, Horários & Folgas (editor semanal + bloqueios), Página de agendamento (link para copiar/QR Code, capa, textos, cor, preview, botão para abrir o link e instruções de instalação do app para o cliente).

---

# EXTENSÃO (v2) — registro de banho/tosa, ocupar/liberar agenda, mensagens WhatsApp

## Fluxo de status (substitui a lista anterior)
`pending` (aguardando confirmação) → `confirmed` → `checked_in` (pet chegou) → `in_progress` (em atendimento) → `ready` (pronto, aguardando retirada) → `done` (retirado/finalizado). Saídas: `cancelled`, `no_show`.
Ocupam horário: pending, confirmed, checked_in, in_progress, ready, done. Timestamps no agendamento: `checked_in_at`, `started_at`, `ready_at`, `picked_up_at`.

## Registro do atendimento (histórico de banho e tosa do pet)
Novos campos em `PetAppointment` (todos opcionais): `record` Json `{ services_done:[string], bath_type?:string, grooming_style?:string (ex.: tosa higiênica, tosa bebê, na máquina 7, na tesoura), coat_condition?:string (nós, sujo, pelos soltos...), skin_notes?:string, behavior?:"calm"|"agitated"|"aggressive"|..., products_used?:string, belongings?:string (laço, coleira, roupinha), observations?:string, next_visit_days?:number (retorno sugerido), weight_kg?:number }`, `before_photo_url?`, `after_photo_url?`.
`PetPatient` ganha: `allergies?`, `weight_kg?`, `coat_type?` (curto|médio|longo|duplo|cacheado), `grooming_preferences?` (texto livre, ex.: "tosa bebê, sem perfume"), `vaccines_ok?` (Boolean), `vet_notes?`.
Endpoints admin: `PATCH /appointments/:id` aceita `record`, `before_photo_url`, `after_photo_url`. `GET /pets/:id` devolve o histórico com os `record` de cada atendimento (mais recente primeiro) + `last_visit_at`, `next_suggested_at`.
Painel: ao iniciar/concluir, botão "Registro do atendimento" (modal com os campos acima, atalhos de tosa/banho comuns, fotos antes/depois via upload existente); a ficha do pet mostra linha do tempo desses registros.

## Ocupar / liberar agenda
- "Ocupar horário" = criar `PetTimeOff` (loja toda ou um profissional) a partir do clique num horário vazio da grade, escolhendo duração/motivo (ex.: almoço, curso, folga); "Liberar" = remover o bloqueio com um clique. Bloqueios aparecem hachurados na grade Dia/Semana e some dos horários públicos. Também: botão "Fechar o dia" (bloqueio do expediente inteiro) e "Reabrir o dia".
- Endpoint extra: `POST /time-off/day` body `{date, professional_id?, reason?}` cria bloqueio do expediente inteiro; `DELETE /time-off/day?date=&professional_id=` reabre.

## Mensagens por WhatsApp
`PetScheduleSettings` ganha: `messages` Json com modelos editáveis por evento — chaves `confirmation`, `reminder`, `ready`, `cancelled`, `rescheduled`, `thanks` (pós-atendimento, opcional) — com variáveis `{tutor}`, `{pet}`, `{servico}`, `{data}`, `{hora}`, `{profissional}`, `{loja}`, `{endereco}`, `{link}` (link para consultar/cancelar); `reminder_hours_before` (Int, default 24; 0 = desligado); `msg_enabled` Json `{confirmation:true,reminder:true,ready:true,cancelled:true,rescheduled:true,thanks:false}`. Modelos padrão carinhosos em pt-BR (com emojis moderados 🐶🐱), ex. ready: "Oi {tutor}! 🐾 O(a) {pet} já está prontinho(a) e cheirosinho(a)! Pode vir buscar. {loja}".
Gatilhos (backend, nunca bloqueiam a resposta nem lançam erro): `confirmation` ao criar agendamento (público ou painel) já confirmado, ou ao confirmar um pendente; `reminder` por agendador periódico (a cada ~5 min; evitar duplicar com campo `reminder_sent_at`); `ready` ao mudar o status para `ready`; `cancelled`/`rescheduled` ao cancelar/remarcar; `thanks` ao ir para `done`.
Envio: usar o serviço de WhatsApp existente do projeto quando a loja tiver número conectado; quando não houver conexão, o painel recebe `whatsapp_link` (`https://wa.me/55<digits>?text=<mensagem>`) para envio manual com um clique. Endpoint: `POST /appointments/:id/notify` body `{ type:"confirmation"|"reminder"|"ready"|"cancelled"|"rescheduled"|"thanks" }` → `{ sent:boolean, via:"whatsapp"|"link", whatsapp_link?, message }` (botão "Avisar que está pronto" no painel). Prévia: `GET /messages/preview?type=&appointment_id=`. Log simples de envios em `PetAppointment.notifications` Json (lista `{type, at, via, ok}`), exibido no detalhe do agendamento.
Painel: aba "Mensagens" na tela "Página de agendamento" (ou rota `/admin/agenda-pet/mensagens`): editar cada modelo com chips das variáveis, prévia com dados de exemplo, ligar/desligar cada aviso, ajustar antecedência do lembrete, mostrar status da conexão do WhatsApp.
Página pública: na confirmação, informar "Você receberá a confirmação pelo WhatsApp" e aceitar o telefone do tutor com DDD.
