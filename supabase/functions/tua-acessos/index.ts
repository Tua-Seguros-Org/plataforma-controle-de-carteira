import { acessosHandler } from './handler.ts'

Deno.serve((request) => acessosHandler(request, {
  url: Deno.env.get('SUPABASE_URL'),
  anonKey: Deno.env.get('SUPABASE_ANON_KEY'),
}))
