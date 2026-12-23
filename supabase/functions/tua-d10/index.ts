// D-10: contratos ativos cuja fatura vence em até N dias (padrão 10).
// Fonte: Moltrio API v1 (benefit_contracts -> policies/{id}.pending_invoices[].due_date).
// Dois acessos:
//  - service_role (rotina/worker): executa na hora e devolve a lista;
//  - JWT de usuário (owner/admin): cria a execução e roda em segundo plano; a plataforma acompanha os logs.
const MOLTRIO = 'https://tuaseguros-insurance.moltrio.com.br/api/v1'
const SUPA = Deno.env.get('SUPABASE_URL') ?? ''
const SVC = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const headers = {
  'content-type': 'application/json',
  'cache-control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers })
}

function spDate(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
}

function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

function diffDays(a: string, b: string) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
}

function jwtRole(token: string): string | null {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    const norm = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(norm + '='.repeat((4 - (norm.length % 4)) % 4)))
    return typeof payload.role === 'string' ? payload.role : null
  } catch {
    return null
  }
}

async function moltrio(path: string, token: string, ms = 20000) {
  const r = await fetch(MOLTRIO + path, {
    headers: { Authorization: token, Accept: 'application/json' },
    signal: AbortSignal.timeout(ms),
  })
  if (!r.ok) throw new Error(`moltrio ${r.status} ${path}`)
  return await r.json()
}

async function workerRpc(name: string, body: Record<string, unknown>) {
  const r = await fetch(`${SUPA}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${SVC}`, apikey: SVC, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  })
  if (!r.ok) {
    const texto = await r.text().catch(() => '')
    throw new Error(`rpc ${name} ${r.status}${texto ? ` ${texto.slice(0, 160)}` : ''}`)
  }
  const txt = await r.text()
  try {
    return JSON.parse(txt)
  } catch {
    return null
  }
}

async function executar(execucaoId: number | null, mol: string, dias: number) {
  const log = async (mensagem: string, nivel = 'info') => {
    if (!execucaoId) return
    try {
      await workerRpc('tua_worker_d10_logo', { p_execucao: execucaoId, p_mensagem: mensagem, p_nivel: nivel })
    } catch {
      // log é best-effort
    }
  }
  try {
    if (execucaoId) await workerRpc('tua_worker_d10_status', { p_execucao: execucaoId, p_status: 'rodando' })
    const hoje = spDate(new Date())
    const ate = addDays(hoje, dias)
    const t0 = Date.now()
    await log(`Consultando contratos ativos no Moltrio (janela ${hoje} → ${ate})…`)
    const base = await moltrio('/benefit_contracts?status=active', mol, 120000)
    const contratos: Record<string, unknown>[] = Array.isArray(base?.contracts) ? base.contracts : []
    await log(`Moltrio respondeu em ${Math.round((Date.now() - t0) / 1000)}s: ${contratos.length} contratos ativos.`)

    const numeros = new Set<number>()
    for (let i = 0; i <= dias; i++) numeros.add(Number(addDays(hoje, i).slice(8, 10)))
    const candidatos = contratos.filter((c) => {
      const d = Number((c as { due_day?: unknown }).due_day)
      return Number.isInteger(d) && numeros.has(d) && (c as { apolice_id?: unknown }).apolice_id
    })
    await log(`Pré-filtro pelo dia de vencimento (due_day ${hoje.slice(8)}–${ate.slice(8)}): ${candidatos.length} candidatos.`)

    const achados: Record<string, unknown>[] = []
    for (let i = 0; i < candidatos.length; i += 12) {
      const lote = candidatos.slice(i, i + 12)
      await Promise.all(
        lote.map(async (c) => {
          try {
            const r = await moltrio(`/policies/${(c as { apolice_id: number }).apolice_id}`, mol)
            const p = Array.isArray(r?.policies) ? r.policies[0] : null
            if (!p) return
            for (const inv of p.pending_invoices ?? []) {
              if (inv?.due_date && inv.due_date >= hoje && inv.due_date <= ate) {
                achados.push({
                  contratoId: c.id,
                  apoliceId: c.apolice_id,
                  policyNumber: c.policy_number ?? p.policy_number ?? '',
                  cliente: c.stipulator_name ?? '',
                  subestipulante: c.substipulator_name ?? '',
                  operadora: c.insurer_name ?? '',
                  produto: c.product_name ?? '',
                  dueDate: inv.due_date,
                  diasRestantes: diffDays(hoje, inv.due_date),
                  emitePendente: inv.still_pending === true,
                  competencia: inv.scope_month ?? null,
                })
              }
            }
          } catch {
            // contrato sem leitura de apólice: fica fora do lote
          }
        }),
      )
      const feitos = Math.min(i + 12, candidatos.length)
      if (i === 0 || i % 24 === 0 || feitos === candidatos.length) {
        await log(`Conferindo apólices: ${feitos}/${candidatos.length} (${achados.length} faturas na janela até agora)`)
      }
    }
    achados.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
    const payload = {
      dataRef: hoje,
      geradoEm: new Date().toISOString(),
      janela: { de: hoje, ate, dias },
      contratosAtivos: contratos.length,
      candidatos: candidatos.length,
      total: achados.length,
      contratos: achados,
    }
    try {
      await workerRpc('tua_worker_d10_salvar', { p_dados: payload })
    } catch {
      await log('Não foi possível gravar o snapshot do dia.', 'erro')
    }
    await log(`D-10 fechado: ${achados.length} contratos com fatura vencendo entre ${hoje} e ${ate}. Snapshot do dia gravado.`)
    if (execucaoId) {
      await workerRpc('tua_worker_d10_status', {
        p_execucao: execucaoId,
        p_status: 'concluida',
        p_totais: {
          contratosAtivos: contratos.length,
          candidatos: candidatos.length,
          total: achados.length,
          janelaDe: hoje,
          janelaAte: ate,
        },
      })
      // Monta os itens de login da execução (idempotente) e enfileira o pedido ao Galt.
      // Sem credenciais na resposta: só os contadores, para o log da tela.
      try {
        const r = (await workerRpc('tua_d10', { p_op: 'login_iniciar', p_args: { execucao_id: execucaoId } })) as {
          itens?: number
          porStatus?: Record<string, number>
          acessosUnicos?: number
        } | null
        if (r && typeof r.itens === 'number') {
          const por = r.porStatus ?? {}
          await log(
            `Logins: ${r.itens} contratos — ${por.logado ?? 0} já confirmados, ${por.enviado ?? 0} enviados ao Galt` +
              `${r.acessosUnicos ? ` (${r.acessosUnicos} credenciais a testar)` : ''}, ${por.sem_credencial ?? 0} sem credencial.`,
          )
        }
      } catch (e) {
        await log(`Itens de login não foram montados: ${e instanceof Error ? e.message : String(e)}`, 'erro')
      }
    }
    return payload
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await log(`Falha: ${msg}`, 'erro')
    if (execucaoId) {
      try {
        await workerRpc('tua_worker_d10_status', { p_execucao: execucaoId, p_status: 'erro', p_erro: msg })
      } catch {
        // ignora
      }
    }
    throw e
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const auth = request.headers.get('authorization') ?? ''
  const token = auth.replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'unauthorized' }, 401)

  const mol = Deno.env.get('MOLTRIO_TOKEN')
  if (!mol) return json({ error: 'moltrio_token_missing' }, 503)

  const url = new URL(request.url)
  const pedido = Number(url.searchParams.get('dias') ?? '10')
  const dias = Number.isFinite(pedido) ? Math.min(Math.max(Math.trunc(pedido), 0), 30) : 10

  if (jwtRole(token) === 'service_role') {
    let execucaoId: number | null = null
    try {
      const id = await workerRpc('tua_worker_d10_nova', { p_origem: 'rotina', p_dias: dias })
      execucaoId = typeof id === 'number' ? id : null
    } catch {
      execucaoId = null
    }
    try {
      const payload = await executar(execucaoId, mol, dias)
      return json(payload)
    } catch (e) {
      return json({ error: 'moltrio_unavailable', detalhe: e instanceof Error ? e.message : String(e) }, 502)
    }
  }

  // Usuário autenticado: confirma o JWT no Auth e pede a execução ao RPC (que checa owner/admin).
  const me = await fetch(`${SUPA}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: ANON },
    signal: AbortSignal.timeout(15000),
  })
  if (!me.ok) return json({ error: 'unauthorized' }, 401)

  const iniciar = await fetch(`${SUPA}/rest/v1/rpc/tua_d10`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_op: 'iniciar', p_args: { dias } }),
    signal: AbortSignal.timeout(15000),
  })
  if (!iniciar.ok) {
    const txt = await iniciar.text()
    const status = txt.includes('PT403') ? 403 : txt.includes('PT401') ? 401 : 500
    return json({ error: 'nao_iniciou', detalhe: txt.slice(0, 300) }, status)
  }
  const dados = (await iniciar.json()) as { execucaoId: number; reaproveitada?: boolean }
  const tarefa = executar(dados.execucaoId, mol, dias).catch(() => null)
  const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
  if (runtime?.waitUntil) runtime.waitUntil(tarefa)
  else await tarefa
  return json({ execucaoId: dados.execucaoId, status: dados.reaproveitada ? 'em_andamento' : 'iniciada' }, 202)
})
