# Estilo do frontend executivo · Plataforma Tua

Guia do que existe e do que usar ao criar ou mudar uma tela do frontend executivo
(`src/app`, `src/features`, `src/components/tua`). Complementa `docs/TUA-ACESSOS.md`
(domínio de acesso) e `docs/TUA.md` (produto e arquitetura).

## Princípios

- Consequência primeiro: uma tela responde uma pergunta; o título é a decisão, os números e
  tabelas vêm antes do detalhe. Nada de densidade decorativa.
- Carvão e verde Tua, sem azul nas telas da plataforma. Fontes do sistema (sem importar
  família externa). Textos sempre em pt-BR, curtos e no presente.
- O padrão é o kit em `src/components/tua` sobre os primitivos de `src/components/ui`.
  Se o kit não tem o que você precisa, primeiro pergunte se a tela precisa de fato daquilo.
- Acessibilidade não é acabamento: foco visível (`--ring` verde), rótulo em todo controle,
  teclado em tudo, contraste AA, nada de largura maior que a tela em 390 px.
- Desempenho faz parte do estilo: rota/seção carregada sob demanda (`React.lazy`), sem
  dependência nova sem medir o bundle antes e depois.
- Compatibilidade preservada: o visual do login (`src/features/auth/access.css`) foi
  aprovado nas etapas anteriores, é legado e tem paleta própria — não replique nem mexa.

## Paleta

Tokens em `src/globals.css` (HSL triplo, como o Tailwind espera) e classes do tema
em `tailwind.config.ts`.

| Token | HSL | Hex ≈ | Uso |
|---|---|---|---|
| `--background` | `216 33% 97%` | `#f4f5f6` | canvas das telas |
| `--foreground` | `217 61% 16%` | `#15181c` | tinta, títulos e texto padrão |
| `--card` | `0 0% 100%` | `#ffffff` | cartões, tabelas, superfícies elevadas |
| `--primary` | `214 12% 12%` | `#1a1d21` | carvão: botão primário, faixas neutras |
| `--muted` / `--secondary` | `213 27% 95%` | `#eff2f6` | fundo de selos e linhas de apoio |
| `--muted-foreground` | `215 18% 42%` | `#58687e` | texto de apoio (contraste AA no branco) |
| `--accent` | `213 30% 94%` | `#ebeff4` | hover de itens de menu/lista |
| `--border` / `--input` | `214 25% 88%` / `86%` | `#dbe3df` / `#d2dae4` | linhas e contornos de campo |
| `--ring` | `136 39% 30%` | `#2f6b3f` | foco visível (anel verde) |
| `--destructive` | `4 70% 40%` | `#ad281f` | ação destrutiva (sempre com `ConfirmDialog`) |

Shell escuro (`src/app/PlatformPage.tsx`, `PlatformNav.tsx`): fundo `#14171a`, item ativo
`#2b3037` com faixa `#61ce70`, texto `#c6ced5`; o anel de foco no escuro também é `#61ce70`.

Selos (`StatusBadge`, `KpiCard`) — o mesmo tom significa a mesma coisa em toda a plataforma:

| Tom | Fundo / borda / texto | Ponto | Quando |
|---|---|---|---|
| `ok` | `#eaf5e2` / `#cfe3c0` / `#2f5b19` | `#478603` | confirmado, ativo, aceito, salvo |
| `warn` | `#fff2da` / `#efdcb2` / `#795000` | `#a86a00` | pendente, desatualizado, atenção |
| `bad` | `#fdecea` / `#f1c9c4` / `#8f2a24` | `#b3392f` | falha, revogado, erro |
| `neutral` | `#e9ebee` / `#d5d9de` / `#1a1d21` | `#1a1d21` | expirado, cancelado, sem estado |
| `info` | `#eef0f2` / `#dce0e4` / `#4b5560` | `#7c8794` | em andamento, informativo |

Cor nunca é o único sinal: o selo sempre leva texto.

## Componentes do kit (`src/components/tua`)

Importe sempre pelo barril `@/components/tua`.

| Componente | Quando usar |
|---|---|
| `PageHeader` | topo de toda tela: título (`h1`), descrição curta, ações à direita e trilha opcional |
| `DataTable` | qualquer lista tabular: colunas tipadas, busca, ordenação, densidade, CSV, vazio/erro/carregando. Densidade padrão: compacta a partir de 768 px, confortável no celular; a última escolha do usuário (localStorage) sempre vence |
| `Field` | todo campo de formulário: rótulo, dica, erro e `aria-*` ligados ao controle filho |
| `StatusBadge` | selo semântico de estado (tabela de tons acima) |
| `KanbanBoard` | quadro em colunas por etapa do fluxo, com contador em cada título, cartões clicáveis e "Mostrar mais"; no celular vira abas das mesmas colunas |
| `Inspector` | drawer único de detalhe (à direita): dados, `Timeline` e ações de um contrato, credencial, evento ou pessoa; abre por clique ou Enter, fecha com Esc e devolve o foco ao acionador |
| `AttentionList` | fila de atenção de Hoje: cada bloco traz número, uma frase do porquê e uma única ação que leva à visão já filtrada; bloco com zero não entra |
| `AutopilotStatus` | indicador vivo da barra superior (`Na fila N · Falhas M · última rodada há X min`), com ponto verde pulsando em evento recente, âmbar com fila e cinza ocioso; clicar leva a Hoje |
| `Kbd` | tecla ou atalho em texto (`⌘K`, `Ctrl K`, `Esc`), ao lado do controle ou no rodapé da paleta |
| `Timeline` | linha do tempo vertical (etapa, hora, detalhe e quem fez) em drawer, histórico ou auditoria de um item |
| `KpiCard` | número-chave no topo da tela (rótulo, valor, apoio e tom) |
| `ConfirmDialog` | confirmação antes de ação sensível; `tone="destructive"` para excluir/revogar |
| `EmptyState` | lista ou painel sem dados, com ação quando houver |
| `ErrorState` | falha de carga ou de seção, com "Tentar novamente" |
| `PageSkeleton` | carregamento de página/seção (fallback de `Suspense` e de `QueryView`) |
| `avisarFeito` / `avisarInfo` / `avisarErro` | aviso depois de salvar, editar, testar, exportar ou falhar |
| `useUrlParam` / `useUrlParams` / `useUrlSort` | filtros, busca e ordenação gravados na query string (`replace`) |
| `useCompactViewport` | colunas alternativas para celular (até 767 px), sem rolagem horizontal |

### Exemplos curtos

```tsx
const colunas: DataTableColumn<Acesso>[] = [
  { id: 'cliente', header: 'Cliente', kind: 'text', value: (a) => a.cliente, cell: (a) => a.cliente },
  { id: 'situacao', header: 'Situação', kind: 'badge', cell: (a) => <StatusBadge tone="ok" dot>Login confirmado</StatusBadge> },
  { id: 'acoes', header: <span className="sr-only">Ações</span>, kind: 'actions', cell: (a) => <Button size="sm" variant="ghost">Abrir</Button> },
];
<DataTable data={acessos} columns={colunas} searchable exportCsv exportFileName="acessos.csv" sort={ordem} onSortChange={setOrdem} pageSize={25} />
```

```tsx
const colunas: KanbanColumnDef[] = [
  { id: 'pendente', title: 'Pendente', tone: 'warn', empty: 'Nada pendente.' },
  { id: 'ok', title: 'Login confirmado', shortTitle: 'Confirmado', tone: 'ok' },
];
<KanbanBoard columns={colunas} items={itens} columnId={(i) => i.coluna} cardKey={(i) => i.id}
  renderCard={(i) => <div>{i.cliente}</div>} onItemClick={(i) => abrir(i)} label="Logins por etapa" />
<Timeline label="Linha do tempo do login" entries={eventos.map((e) => ({ key: e.id, em: e.em, label: e.etapa, detail: e.detalhe, tone: 'info' }))} />
```

```tsx
<Inspector open={aberto} onOpenChange={setAberto} title={item.cliente} description={item.operadora}>
  <StatusBadge tone="bad" dot>Falha no login</StatusBadge>
  <Timeline label="Linha do tempo do login" entries={eventos} />
</Inspector>
<AttentionList items={[{ key: 'falha', count: 3, tone: 'bad', title: 'Login com falha no D-10', reason: '…', action: { label: 'Ver falhas no D-10', to: '/plataforma?secao=d10&visao=kanban&status=falha' } }]} />
<AutopilotStatus queued={41} failures={1} lastRunAt="2026-12-23T13:38:20Z" lastEventAt="…" to="/plataforma?secao=hoje" />
```

```tsx
<PageHeader kicker="Operação D-10" title="Vencimentos D-10" description="Contratos com vencimento nos próximos dias." actions={<Button>Rodar apuração</Button>} />
<KpiCard label="Vencem em 10 dias" value={12} hint="3 sem login confirmado" tone="warn" />
<Field label="E-mail" hint="pessoa@tuaseguros.com.br" error={erro} required><Input value={email} onChange={…} /></Field>
<ConfirmDialog open={aberto} onOpenChange={setAberto} title="Revogar acesso?" description="O próximo login será bloqueado." confirmLabel="Revogar" tone="destructive" onConfirm={revogar} />
```

## Regras de tela

- **Um botão primário por tela** (`variant="default"`). O resto é `outline` ou `ghost`;
  destrutivo é `variant="destructive"` e passa por `ConfirmDialog`.
- **Nada de `<button>`, `<select>`, `<input>`, `<table>` nativos** nas telas. Use `Button`,
  `Select`, `Input`/`Textarea` (sempre dentro de `Field`) e `DataTable`. Botão só com ícone
  leva `aria-label`.
- **Selo semântico**: `StatusBadge` com o tom da tabela acima; não crie cor nova para estado.
- **Toasts ao salvar**: depois que a ação der certo, chame `avisarFeito('Acesso salvo.')`
  (frase curta, no passado, com ponto final); falha com `avisarErro`. Não importe `sonner`
  direto na tela.
- **Filtros, busca e ordenação na URL**: `useUrlParam`/`useUrlParams`/`useUrlSort`, para o
  link reproduzir a visão. Preserve `secao`, `grupo` e `aba` do shell.
- **Kanban e linha do tempo**: use `KanbanBoard` e `Timeline` do kit. Coluna sem item mostra o
  texto de `empty` (nunca um espaço em branco); o cartão é um botão quando abre detalhe; a
  linha do tempo ordena do evento mais antigo ao mais recente.
- **Inspector**: todo detalhe de item (cartão do kanban, linha da tabela) abre no `Inspector` —
  um drawer só, à direita, com título acessível, dados, `Timeline` e ações. Ele abre por clique
  ou Enter, fecha com Esc e devolve o foco ao acionador; ação que muda credencial e reenvia
  teste passa por `ConfirmDialog` antes.
- **Hoje é a rota padrão** de `/plataforma` (`?secao=hoje`): fila de atenção com dados reais
  (op `hoje` da RPC `tua_d10`) e atalhos que levam à visão já filtrada (`d10&visao=kanban&status=…`,
  `portais&situacao=pendencia`). Bloco com zero não aparece; estado vazio discreto quando nada
  pede atenção. A barra superior mostra o `AutopilotStatus`, que só informa — não pausa nem roda.
- **Paleta de comandos (⌘K / Ctrl+K)**: `src/app/CommandPalette.tsx`, montada no shell e aberta
  pelo teclado ou pelo botão "Buscar ou agir" da barra superior (que mostra a dica ⌘K no Mac e
  Ctrl K nos outros). Ela abre seções e visões já filtradas, executa ações (Rodar D-10, Enviar
  pendências ao Galt) e busca contratos e credenciais pela op `busca` da RPC `tua_d10` (até 20
  resultados com tipo e rota). Navegação por setas, Enter executa, Esc fecha, foco preso no
  diálogo e `role="combobox"`/`listbox`/`option` com `aria-activedescendant`. Comando novo entra
  como `Opcao` (grupo, título, ícone, palavras sem acento e a ação); resultado da busca leva à
  tela filtrada por `?q=`.
- **Tempo real**: o cockpit relê sozinho quando o banco avisa. Gatilhos em `tua_private` chamam
  `realtime.send` no canal privado `tua:d10` (sem dado sensível, só `{tabela, op}`) e a política
  em `realtime.messages` só deixa assinar quem é owner/admin ativo da Tua — as tabelas continuam
  fechadas ao navegador, nunca exponha `portal_acessos` (tem senha) nem grants diretos. No
  cliente, `useTuaRealtime` (um canal por aba, compartilhado por Hoje, Autopilot e kanban) dispara
  a releitura; quando o canal não está assinado, o polling de reserva vale (15 s em Hoje, 2 s no
  kanban) e, com o canal ao vivo, cai para 60 s e 20 s.
- **Toda lista tem três estados**: carregando (`PageSkeleton`), vazio (`EmptyState`) e erro
  (`ErrorState` com retry). Lista longa: `pageSize={25}` ou `pageSize={false}` (scroll
  virtual acima de 200 linhas), nunca tabela própria.
- **Exportação** é do `DataTable` (`exportCsv` + `exportFileName`), com colunas `value`.
- **Sem CSS por tela**: Tailwind + tokens do tema, classes condicionais com `cn()`.
  CSS próprio só para o shell (`src/app/shell.css`) e o login (`access.css`).
- **Foco e teclado**: `:focus-visible` padrão usa `--ring`; componentes que definem o seu
  anel usam `focus-visible:ring-2 focus-visible:ring-ring`; no escuro, `#61ce70`.
- **Ícones** de `lucide-react` com `aria-hidden="true"` quando são decorativos.

## Movimento e densidade

- Tokens em `src/globals.css`: `--motion-fast` (120 ms), `--motion-base` (160 ms) e
  `--motion-ease` (ease-out). Use `tua-transicao` / `tua-transicao-rapida` em troca de estado
  (selo, cartão, linha) e `tua-surgir` na entrada de bloco (paleta). Nada acima de 160 ms fora do
  pulso do Autopilot (`tua-pulso-vivo`, reservado ao ponto de atividade recente).
- Movimento só quando explica uma mudança: no `KanbanBoard`, o cartão que chegou ou mudou de
  coluna ganha o anel verde de `tua-cartao-mudou` (95 ms de destaque, sem remontar o botão — o
  foco de teclado não se perde). Não anime hover, contadores ou entradas de lista inteira.
- `prefers-reduced-motion: reduce` zera animação e transição (regra global em `globals.css`):
  todo movimento novo nasce desligado para quem pediu.
- Densidade: compacta por padrão em telas médias/grandes (`>= 768 px`) e confortável no celular,
  porque a linha compacta aperta o toque; a escolha manual do usuário fica em `localStorage`
  (`tua.tabela.densidade`) e vence o padrão. Quadro e tabela nunca rolam na horizontal em 390 px.

## Proibido

- Azul nas telas da plataforma (a exceção é o login legado em `access.css`).
- Mais de um botão primário na mesma tela; ação destrutiva sem `ConfirmDialog`.
- `<button>`/`<select>`/`<input>`/`<table>` nativos, tabela HTML própria ou CSS por tela
  (arquivo `.css` novo por feature, `style={{}}` para tema).
- `toast` do sonner direto na tela, texto de aviso no infinitivo ou em inglês.
- Estado só por cor, ícone sem rótulo acessível, controle sem `label`/`aria-label`.
- Filtro só em estado local (sem reflexo na URL) em lista filtrável.
- Dependência nova sem medir o bundle; importar de `src/components/ui` além do que já existe
  (o `ui` foi enxugado: só ficam os primitivos usados pelo kit e pelas telas).

## Checklist de tela nova

1. A seção está em `src/app/platformSections.ts` e entra por `React.lazy` em
   `PlatformPage.tsx` (com `key={activeSection}` no `Suspense`).
2. `PageHeader` com título (`h1`), descrição curta e no máximo um botão primário.
3. Dados por `useQuery`/`QueryView` (ou chamada única com `ErrorState` e retry).
4. Listas com `DataTable`, colunas tipadas (`value` para ordenar, buscar e exportar).
5. Filtros e ordenação na URL com os hooks do kit; "Limpar filtros" em uma navegação só.
6. Estados de carregando, vazio e erro cobertos; avisos com `avisarFeito`/`avisarErro`.
7. Teclado e foco conferidos (`Tab`, `Enter`, `Esc`), `aria-label` em botão só ícone.
8. Conferido em 1440 px e 390 px sem rolagem horizontal e sem erro no console.
9. `pnpm exec tsc -b --noEmit` e `pnpm build` verdes; QA/axe sem violação nova.
