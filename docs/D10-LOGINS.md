# D-10 · logins no Galt (contrato do worker)

Fluxo entregue em 23/12/2026: a D-10 monta, a cada execução, um item por contrato do snapshot
e dispara o login das credenciais pendentes para o Galt; o Galt devolve o resultado e a tela
mostra um kanban por execução com a linha do tempo de cada item.

## Fluxo

1. A tela chama a Edge Function `tua-d10` (botão **Rodar D-10 e disparar logins**) → cria a
   execução em `tua_private.d10_execucoes` → consulta o Moltrio e grava o snapshot do dia em
   `tua_private.d10_contratos`.
2. Ao final de `executar()`, depois de gravar o snapshot e marcar a execução como `concluida`,
   a Edge chama `public.tua_d10` com `p_op = 'login_iniciar'` e `p_args = { execucao_id }`
   usando a chave de serviço. É idempotente: repetir devolve os mesmos totais.
3. `login_iniciar` cria um item por contrato do snapshot em `tua_private.d10_login_itens`
   (unique por `execucao_id, contrato_id`) e grava os eventos em `tua_private.d10_login_eventos`:
   - contrato sem vínculo em `tua_private.d10_acessos` → `sem_credencial`
     (motivo `Sem credencial vinculada`), com o evento `elegivel`;
   - acesso com `situacao_login = 'logado'` e `testado_em` nos últimos 7 dias → `logado`
     (evento `reaproveitado`, sem novo login);
   - caso contrário → `enviado`, marca `portal_acessos.teste_pedido_em = now()` e enfileira
     um pedido em `public.tua_galt_pedidos` com `contrato = 'd10_logins'` e
     `contexto = { execucao_id, acesso_ids: [...] }`. O índice `tua_galt_aberto` permite um
     único pedido aberto por contrato (`resultado is null`): se já existe um `d10_logins`
     aberto, ele passa a apontar para a execução nova e mantém a união dos `acesso_ids`
     pendentes; senão, é criado um.
   - Sem snapshot na data da execução, usa o último snapshot até aquela data.
   - O mapa contrato → credencial (`tua_private.d10_acessos`) não depende do dia: se o snapshot
     ainda não tem mapa próprio, vale o último mapa até a data do snapshot; contrato fora do
     mapa fica `sem_credencial`.
4. O Galt externo lê os casos (`login_casos`) e devolve o resultado de cada acesso
   (`login_resultado_acesso`).
5. A tela (D-10 → **Kanban**) abre na execução mais recente com itens, permite escolher outra
   no histórico e mostra as colunas **Pendente** (`pendente`, `enviado`, `sem_credencial`),
   **Login confirmado**, **Login com falha** (com o motivo) e **Concluído** (reservada para
   fatura/boleto). O cartão abre um drawer com os dados e a linha do tempo. Enquanto há itens
   em `enviado`, a tela consulta `login_itens` a cada 2 s.

## O que o Galt externo passa a chamar

Endpoint (PostgREST):
`POST https://ppnlkjsoxhjrhutzivng.supabase.co/rest/v1/rpc/tua_d10`

Cabeçalhos: `Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY`, `apikey: $SUPABASE_SERVICE_ROLE_KEY`,
`Content-Type: application/json`.

As duas ops abaixo exigem a chave de serviço (`auth.jwt()->>'role' = 'service_role'`); com JWT
de usuário a resposta é `403 PT403`. As ops de tela (`iniciar`, `execucao`, `execucoes`,
`resumo`, `listar`, `login_iniciar`, `login_itens`, `hoje`, `login_reenviar`) exigem owner/admin da TUA.

### `hoje` — resumo do cockpit (Hoje e Autopilot)

`p_args = {}`. Devolve, em uma chamada, a última execução com itens
(`id`, `status`, `dataRef`, `iniciadoEm`, `concluidoEm`, `duracaoSegundos`, `total`, `itens`,
`porStatus { pendente, enviado, logado, falha, semCredencial, concluido }`), `ultimaTentativaEm`
(último evento `tentativa`), `ultimoEventoEm` (último `tentativa`/`resultado` ou tentativa de
portal), `acessos { total, logados, pendentes, recusados, impedidos, dadosPendentes, naoTestados,
ultimoTesteEm }` (só ativos) e `geradoEm`. A tela atualiza a leitura a cada 15 s.

### `login_reenviar` — corrigir e re-testar um item em falha

`p_args = { "item_id": 123 }`. Só aceita item em `falha` com credencial vinculada:
volta o item para `enviado` (motivo limpo), grava o evento `enviado` na linha do tempo do item,
marca `portal_acessos.teste_pedido_em = now()` e reenfileira o `acesso_id` no pedido aberto
`d10_logins` (`tua_galt_pedidos`), criando um se não houver. Resposta:
`{ itemId, execucaoId, status: "enviado", pedidoId }`. Erros: `PT404` (item), `PT409` (item não
está mais em falha), `PT422` (item sem credencial).

### `login_casos` — credenciais com itens `enviado`

```bash
curl -sS -X POST "https://ppnlkjsoxhjrhutzivng.supabase.co/rest/v1/rpc/tua_d10" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"p_op":"login_casos","p_args":{}}'
```

- `p_args`: `{}` (usa a execução mais recente que tem itens `enviado`), ou
  `{"execucao_id": 22}`, ou `{"limite": 50}` (padrão 50, máximo 200 acessos).
- Resposta: lista agrupada por `acesso_id` —
  `[{ acessoId, urlId, cliente, url, codigoEmpresa, usuario, senha, itemIds: [], contratoIds: [] }]`.
- `itemIds` são os itens `enviado` daquela execução para o acesso (um acesso pode cobrir
  vários contratos).

### `login_resultado_acesso` — resultado de um acesso

```bash
curl -sS -X POST "https://ppnlkjsoxhjrhutzivng.supabase.co/rest/v1/rpc/tua_d10" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"p_op":"login_resultado_acesso","p_args":{"acesso_id":"<uuid>","resultado":"logado","detalhe":"Portal abriu a home","worker":"galt-login","versao_script":"v1","iniciado_em":"2026-12-23T13:00:00Z"}}'
```

- `resultado`: `logado | recusado | impedido | inconclusivo | dados_pendentes | erro`
  (outro valor → `422 PT422`).
- Faz o mesmo trabalho de `tua_worker_resultado` na mesma transação: grava `portal_tentativas`,
  atualiza `portal_acessos.situacao_login`, `detalhe_login`, `testado_em` e limpa
  `teste_pedido_em`, e registra `portal_acessos_historico`.
- Fecha **todos** os itens `enviado` da execução mais recente daquele acesso: `logado` →
  `logado`; os demais → `falha` com motivo legível:
  - `recusado` → `Credencial desatualizada — usuário/senha recusados pelo portal`
  - `impedido` → `Portal bloqueou (captcha/robô)`
  - `inconclusivo` → `Não deu para confirmar`
  - `dados_pendentes` → `Portal pediu dado pendente`
  - `erro` → `Erro técnico na tentativa`
- Grava os eventos `tentativa` e `resultado` em cada item fechado e guarda o `tentativa_id`.
- Resposta: `{ acessoId, resultado, status, motivo, tentativaId, execucaoId, itensFechados }`.
  Repetir para um acesso já fechado devolve `itensFechados: 0` (o resultado continua sendo
  aplicado no `portal_acessos`).

## Inspector e credencial

O drawer do cartão do kanban (e o da linha da tabela de Acessos aos portais) é o mesmo
componente `Inspector`. Para um item em `falha`, o formulário "Corrigir e re-testar" lê a
credencial por `tua_acessos` (`acessos.obter { id }`, que devolve um acesso por id — a resposta
de `login_itens` continua sem senha), salva usuário/senha/código da empresa com
`acessos.salvar` e chama `login_reenviar`. Em Acessos aos portais o mesmo formulário salva e
chama `acessos.testar`; ao mudar a credencial, `acessos.salvar` limpa `teste_pedido_em` para o
novo teste não cair no limite de 10 minutos.

## Observações para o worker

- O pedido em `tua_galt_pedidos` usa `contrato = 'd10_logins'` e
  `contexto = { execucao_id, acesso_ids }`. Marcar `concluido` quando o lote terminar, como no
  fluxo `resolver_logins`.
- `tua_worker_casos` e `tua_worker_resultado` continuam valendo para o fluxo antigo (Portais).
- Não há credencial em nenhuma resposta das ops de tela nem no log da execução.
- Erros: `PT403` (op do worker sem service_role), `PT422` (parâmetro ou resultado inválido),
  `PT404` (execução ou acesso inexistente).

## Tabelas

- `tua_private.d10_login_itens` (RLS, sem exposição): `execucao_id`, `data_ref`, `contrato_id`,
  `acesso_id`, `status`, `motivo`, `tentativa_id`, `criado_em`, `atualizado_em`; índices
  `(execucao_id, status)` e `(acesso_id)`; único `(execucao_id, contrato_id)`.
- `tua_private.d10_login_eventos`: `item_id`, `em`, `etapa`, `detalhe`, `ator`.
