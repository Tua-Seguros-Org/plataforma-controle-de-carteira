import { failure, headers, project, readBody, verifyUser } from '../_shared/user-request.ts'

// Acessos aos portais: encaminha o JWT do usuário à RPC public.tua_acessos, que revalida permissão.
const operations = new Set([
  'urls.listar', 'acessos.listar', 'acessos.obter', 'acessos.historico', 'acessos.salvar', 'acessos.testar', 'eventos', 'acessos.enviar_galt', 'pessoas.listar', 'pessoas.criar',
])

function rpcStatus(code: string) {
  if (/^PT(400|401|403|404|409|422|429)$/.test(code)) return Number(code.slice(2))
  if (code === '42501') return 403
  if (['23505', '40001', '40P01'].includes(code)) return 409
  if (/^22/.test(code) || code === '23514') return 422
  return 503
}


async function pessoas(op: string, args: Record<string, unknown>, cfg: { authorization: string; anonKey: string; serviceKey: string }, userId: string, send: typeof fetch) {
  const svc = { apikey: cfg.serviceKey, authorization: 'Bearer ' + cfg.serviceKey, 'content-type': 'application/json' }
  const mem = await send(project + '/rest/v1/tua_memberships?select=management_role&organization=eq.tua&status=eq.active&user_id=eq.' + userId, {
    headers: { authorization: cfg.authorization, apikey: cfg.anonKey }, redirect: 'error', signal: AbortSignal.timeout(8000),
  })
  const rows = mem.ok ? await mem.json() : []
  const role = Array.isArray(rows) ? rows[0]?.management_role : null
  if (!['owner', 'admin'].includes(role)) throw failure(403, 'forbidden')

  if (op === 'pessoas.listar') {
    const [ur, mr] = await Promise.all([
      send(project + '/auth/v1/admin/users?per_page=200', { headers: svc, redirect: 'error', signal: AbortSignal.timeout(8000) }),
      send(project + '/rest/v1/tua_memberships?select=user_id,management_role,status,updated_at', { headers: svc, redirect: 'error', signal: AbortSignal.timeout(8000) }),
    ])
    if (!ur.ok || !mr.ok) throw failure(503, 'unavailable')
    const users: Array<{ id: string; email?: string; last_sign_in_at?: string | null; created_at?: string }> = (await ur.json())?.users ?? []
    const mems: Array<{ user_id: string; management_role: string; status: string; updated_at?: string }> = await mr.json()
    const byId = new Map(mems.map((m) => [m.user_id, m]))
    return users
      .filter((u) => byId.has(u.id))
      .map((u) => ({ id: u.id, email: u.email ?? '', role: byId.get(u.id)!.management_role, status: byId.get(u.id)!.status,
        criadoEm: u.created_at ?? null, ultimoAcesso: u.last_sign_in_at ?? null }))
      .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)))
  }

  const email = String(args.email ?? '').trim().toLowerCase()
  const senha = String(args.senha ?? '')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || senha.length < 6) throw failure(422, 'invalid_request')
  const created = await send(project + '/auth/v1/admin/users', {
    method: 'POST', headers: svc, redirect: 'error', signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ email, password: senha, email_confirm: true }),
  })
  if (!created.ok) {
    const txt = await created.text().catch(() => '')
    if (created.status === 422 || /exist|registrad|duplicate/i.test(txt)) throw failure(409, 'email_exists')
    throw failure(502, 'auth_error')
  }
  const user = await created.json()
  const ins = await send(project + '/rest/v1/tua_memberships', {
    method: 'POST', headers: { ...svc, Prefer: 'return=minimal' }, redirect: 'error', signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ organization: 'tua', user_id: user.id, management_role: 'admin', status: 'active', version: 1 }),
  })
  if (!ins.ok) {
    const txt = await ins.text().catch(() => '')
    if (/23505|duplicate/i.test(txt)) throw failure(409, 'email_exists')
    throw failure(503, 'membership_failed')
  }
  return { id: user.id, email }
}

export async function acessosHandler(
  request: Request,
  config: { url?: string; anonKey?: string; serviceKey?: string },
  send: typeof fetch = fetch,
) {
  const reply = (status: number, payload: object) => Response.json(payload, { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  const authorization = request.headers.get('authorization') ?? ''
  if (!/^Bearer [^\s,]+$/i.test(authorization) || authorization.slice(7) === config.anonKey) {
    return reply(401, { error: 'unauthenticated' })
  }
  if (config.url !== project || !config.anonKey) return reply(503, { error: 'unavailable' })
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return reply(415, { error: 'json_required' })
  }
  try {
    const input = await readBody(request, 256 * 1024)
    if (!input || !operations.has(input.op) || !input.args || typeof input.args !== 'object' || Array.isArray(input.args)) {
      throw failure(422, 'invalid_request')
    }
    const who = await verifyUser(authorization, config.anonKey, send)
    if (input.op === 'pessoas.listar' || input.op === 'pessoas.criar') {
      if (!config.serviceKey) throw failure(503, 'unavailable')
      const data = await pessoas(input.op, input.args as Record<string, unknown>, { authorization, anonKey: config.anonKey, serviceKey: config.serviceKey }, who.id, send)
      return reply(200, { data })
    }
    const result = await send(project + '/rest/v1/rpc/tua_acessos', {
      method: 'POST',
      headers: { authorization, apikey: config.anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ p_op: input.op, p_args: input.args }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    if (!result.ok) {
      const detail = await result.json().catch(() => ({}))
      throw failure(result.status === 401 ? 401 : rpcStatus(String(detail.code)), 'operation_failed')
    }
    return reply(200, { data: await result.json() })
  } catch (error) {
    const known = error as { status?: number; code?: string }
    return reply(known?.status ?? 503, { error: known?.code ?? 'unavailable' })
  }
}
