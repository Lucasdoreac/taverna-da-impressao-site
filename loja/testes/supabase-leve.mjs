// Substituto leve do Supabase para testar no Mac sem Docker.
// Banco, RLS e API REST são os de verdade (Postgres + PostgREST); login e arquivos são uma imitação mínima.
import { createHmac, randomUUID, scryptSync } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const raiz = new URL('..', import.meta.url).pathname
const PG = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@16/bin'
const POSTGREST = process.env.POSTGREST_BIN ?? 'postgrest'
const SEGREDO = 'segredo-descartavel-apenas-para-teste-local-0001'
const [portaPg, portaRest] = [54391, 54392]

const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
export function assinar(corpo, vida = 3600) {
  const agora = Math.floor(Date.now() / 1000)
  const t = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iat: agora, exp: agora + vida, ...corpo })}`
  return `${t}.${createHmac('sha256', SEGREDO).update(t).digest('base64url')}`
}

export async function subir(porta = 54390) {
  const dir = mkdtempSync(join(tmpdir(), 'loja-pg-'))
  const url = `postgresql://postgres@127.0.0.1:${portaPg}/postgres`
  execFileSync(`${PG}/initdb`, ['-D', `${dir}/d`, '-U', 'postgres', '-A', 'trust', '--locale=C', '-E', 'UTF8'], { stdio: 'ignore' })
  const pg = spawn(`${PG}/postgres`, ['-D', `${dir}/d`, '-p', portaPg, '-c', 'listen_addresses=127.0.0.1', '-k', '', '-c', 'shared_buffers=32MB', '-c', 'fsync=off'], { stdio: 'ignore' })
  const sql = (...a) => execFileSync(`${PG}/psql`, [url, '-v', 'ON_ERROR_STOP=1', '-qAt', ...a], { encoding: 'utf8' })
  for (let i = 0; ; i++) { try { sql('-c', 'select 1'); break } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 100)) } }
  sql('-f', `${raiz}testes/base-local.sql`)
  for (const m of readdirSync(`${raiz}supabase/migrations`).sort()) sql('-1', '-f', `${raiz}supabase/migrations/${m}`)
  sql('-1', '-f', `${raiz}supabase/seed.sql`)

  writeFileSync(`${dir}/rest.conf`, `db-uri = "postgresql://authenticator:local@127.0.0.1:${portaPg}/postgres"
db-schemas = "public,auth,storage"
db-anon-role = "anon"
db-pool = 20
jwt-secret = "${SEGREDO}"
server-host = "127.0.0.1"
server-port = ${portaRest}
`)
  const rest = spawn(POSTGREST, [`${dir}/rest.conf`], { stdio: 'ignore', env: { ...process.env, DYLD_LIBRARY_PATH: `${PG}/../lib` } })
  const base = `http://127.0.0.1:${portaRest}`
  for (let i = 0; ; i++) { try { if ((await fetch(`${base}/categorias?limit=1`)).ok) break } catch {} if (i > 100) throw Error('PostgREST não subiu'); await new Promise((r) => setTimeout(r, 100)) }

  const servico = { authorization: `Bearer ${assinar({ role: 'service_role' })}`, 'content-type': 'application/json', 'accept-profile': 'auth', 'content-profile': 'auth', prefer: 'return=representation' }
  const renovas = new Map(), arquivos = new Map()
  const estado = { fora: false, vida: 3600 }
  const senhaDe = (s) => scryptSync(s, 'teste', 32).toString('hex')
  const sessao = (u) => {
    const r = randomUUID(); renovas.set(r, u)
    return { access_token: assinar({ sub: u.id, email: u.email, role: 'authenticated' }, estado.vida), refresh_token: r, expires_in: estado.vida, token_type: 'bearer', user: { id: u.id, email: u.email } }
  }

  const srv = createServer(async (req, res) => {
    const corpo = Buffer.concat(await req.toArray())
    const { pathname: p, search } = new URL(req.url, 'http://x')
    const dar = (s, o, tipo = 'application/json') => { res.writeHead(s, { 'content-type': tipo }); res.end(Buffer.isBuffer(o) ? o : JSON.stringify(o)) }
    try {
      if (estado.fora) return dar(503, { message: 'fora do ar' })
      if (p.startsWith('/rest/v1/')) {
        const h = {}
        for (const k of ['authorization', 'content-type', 'accept', 'prefer', 'range']) if (req.headers[k]) h[k] = req.headers[k]
        // Como no Supabase: a chave publicável sozinha vale como visitante.
        if (h.authorization === `Bearer ${req.headers.apikey}`) delete h.authorization
        const r = await fetch(base + p.slice(8) + search, { method: req.method, headers: h, body: corpo.length ? corpo : undefined })
        res.writeHead(r.status, Object.fromEntries(['content-type', 'content-range'].filter((k) => r.headers.get(k)).map((k) => [k, r.headers.get(k)])))
        return res.end(Buffer.from(await r.arrayBuffer()))
      }
      if (p.startsWith('/auth/v1/')) {
        const d = corpo.length ? JSON.parse(corpo) : {}
        if (p === '/auth/v1/signup') {
          if ((d.password ?? '').length < 8) return dar(422, { error_code: 'weak_password' })
          const r = await fetch(`${base}/users`, { method: 'POST', headers: servico, body: JSON.stringify({ email: d.email.toLowerCase(), senha: senhaDe(d.password) }) })
          if (!r.ok) return dar(422, { error_code: 'user_already_exists' })
          return dar(200, sessao((await r.json())[0]))
        }
        if (p === '/auth/v1/token') {
          if (search.includes('refresh_token')) {
            const u = renovas.get(d.refresh_token)
            return u ? dar(200, sessao(u)) : dar(400, { error_code: 'refresh_token_not_found' })
          }
          const [u] = await (await fetch(`${base}/users?email=eq.${encodeURIComponent((d.email ?? '').toLowerCase())}`, { headers: servico })).json()
          return u && u.senha === senhaDe(d.password ?? '') ? dar(200, sessao(u)) : dar(400, { error_code: 'invalid_credentials' })
        }
        if (p === '/auth/v1/logout') return dar(204, {})
      }
      const pub = p.match(/^\/storage\/v1\/object\/public\/produtos\/(.+)$/)
      if (pub) { const a = arquivos.get(pub[1]); return a ? dar(200, a.corpo, a.tipo) : dar(404, { error: 'not_found' }) }
      const obj = p.match(/^\/storage\/v1\/object\/produtos\/(.+)$/)
      if (obj) {
        const h = { authorization: req.headers.authorization, 'content-type': 'application/json', 'content-profile': 'storage', 'accept-profile': 'storage', prefer: 'return=representation' }
        if (req.method === 'POST') {
          const tipo = req.headers['content-type']
          if (corpo.length > 2097152 || !/^image\/(jpeg|png|webp)$/.test(tipo)) return dar(400, { error: 'invalid' })
          const r = await fetch(`${base}/objects`, { method: 'POST', headers: { ...h, prefer: 'return=minimal' }, body: JSON.stringify({ bucket_id: 'produtos', name: obj[1] }) })
          if (!r.ok) return dar(403, { error: 'Unauthorized' })
          arquivos.set(obj[1], { corpo, tipo }); return dar(200, { Key: `produtos/${obj[1]}` })
        }
        const r = await fetch(`${base}/objects?bucket_id=eq.produtos&name=eq.${encodeURIComponent(obj[1])}`, { method: 'DELETE', headers: h })
        if (!r.ok || !(await r.json()).length) return dar(404, { error: 'not_found' })
        arquivos.delete(obj[1]); return dar(200, {})
      }
      dar(404, { message: 'rota inexistente' })
    } catch (e) { dar(500, { message: String(e) }) }
  }).listen(porta, '127.0.0.1')

  return {
    url: `http://127.0.0.1:${porta}`, chave: 'sb_publishable_local', estado, sql: (q) => sql('-c', q).trim(),
    async descer() {
      srv.closeAllConnections(); srv.close(); rest.kill()
      await new Promise((r) => { pg.once('exit', r); pg.kill('SIGINT') })
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = await subir()
  console.log(`Supabase leve em ${a.url}`)
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await a.descer(); process.exit(0) })
  // Atalhos só do ambiente de teste, para simular queda e virar admin.
  createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x')
    if (u.pathname === '/fora') a.estado.fora = u.searchParams.get('v') === '1'
    if (u.pathname === '/vida') a.estado.vida = Number(u.searchParams.get('v'))
    let t = 'ok'
    if (u.pathname === '/sql') { try { t = a.sql(Buffer.concat(await q.toArray()).toString()) } catch (e) { t = `ERRO ${e.stderr}` } }
    r.end(t)
  }).listen(54389, '127.0.0.1')
}
