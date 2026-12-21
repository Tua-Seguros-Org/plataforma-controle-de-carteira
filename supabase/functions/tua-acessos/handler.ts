import { failure, headers, project, readBody, verifyUser } from '../_shared/user-request.ts'

// Acessos aos portais: encaminha o JWT do usuário à RPC public.tua_acessos, que revalida permissão.
const operations = new Set([
  'urls.listar', 'acessos.listar', 'acessos.historico', 'acessos.salvar', 'acessos.testar', 'eventos', 'acessos.enviar_galt',
])

function rpcStatus(code: string) {
  if (/^PT(400|401|403|404|409|422|429)$/.test(code)) return Number(code.slice(2))
  if (code === '42501') return 403
  if (['23505', '40001', '40P01'].includes(code)) return 409
  if (/^22/.test(code) || code === '23514') return 422
  return 503
}

export async function acessosHandler(
  request: Request,
  config: { url?: string; anonKey?: string },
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
    await verifyUser(authorization, config.anonKey, send)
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
