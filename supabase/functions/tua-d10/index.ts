// D-10: contratos ativos cuja fatura vence em até N dias (padrão 10).
// Fonte: Moltrio API v1 (benefit_contracts -> policies/{id}.pending_invoices[].due_date).
// Acesso: apenas chave de serviço (JWT role = service_role, já verificado pelo gateway).
const MOLTRIO = 'https://tuaseguros-insurance.moltrio.com.br/api/v1'
const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' }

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

Deno.serve(async (request) => {
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const auth = request.headers.get('authorization') ?? ''
  const token = auth.replace(/^Bearer\s+/i, '').trim()
  if (!token || jwtRole(token) !== 'service_role') return json({ error: 'unauthorized' }, 401)

  const mol = Deno.env.get('MOLTRIO_TOKEN')
  if (!mol) return json({ error: 'moltrio_token_missing' }, 503)

  const url = new URL(request.url)
  const pedido = Number(url.searchParams.get('dias') ?? '10')
  const dias = Number.isFinite(pedido) ? Math.min(Math.max(Math.trunc(pedido), 0), 30) : 10

  const hoje = spDate(new Date())
  const ate = addDays(hoje, dias)
  const numeros = new Set<number>()
  for (let i = 0; i <= dias; i++) numeros.add(Number(addDays(hoje, i).slice(8, 10)))

  try {
    const base = await moltrio('/benefit_contracts?status=active', mol, 120000)
    const contratos: Record<string, unknown>[] = Array.isArray(base?.contracts) ? base.contracts : []
    const candidatos = contratos.filter((c) => {
      const d = Number((c as { due_day?: unknown }).due_day)
      return Number.isInteger(d) && numeros.has(d) && (c as { apolice_id?: unknown }).apolice_id
    })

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
          } catch (_e) {
            // contrato sem leitura de apólice: fica fora do lote e a resposta informa a cobertura
          }
        }),
      )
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
    const svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    try {
      await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/tua_worker_d10_salvar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${svc}`, apikey: svc, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_dados: payload }),
        signal: AbortSignal.timeout(20000),
      })
    } catch (_e) {
      // snapshot não gravado: a resposta ainda devolve a lista calculada
    }
    return json(payload)
  } catch (e) {
    return json({ error: 'moltrio_unavailable', detalhe: e instanceof Error ? e.message : String(e) }, 502)
  }
})
