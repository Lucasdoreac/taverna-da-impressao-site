import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'

export const LOJA = process.env.LOJA_URL ?? 'http://localhost:8788'
export const BANCO = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54390'
export const CHAVE = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_local'
export const LEVE = !process.env.DB_URL
export const uuid = randomUUID

// Acesso de dono do banco, só para preparar e conferir o teste.
export async function sql(q) {
  if (!LEVE) return execFileSync('psql', [process.env.DB_URL, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', q], { encoding: 'utf8' }).trim()
  const t = await (await fetch('http://127.0.0.1:54389/sql', { method: 'POST', body: q })).text()
  if (t.startsWith('ERRO')) throw Error(t)
  return t.trim()
}

let n = 0
export const novoEmail = (quem) => `${quem}-${Date.now()}-${++n}@exemplo.test`
export const SENHA = 'senha-de-teste-1'
export const darPapel = (email, papel) =>
  sql(`insert into private.papeis (user_id, papel) select id, '${papel}' from auth.users where email = '${email}'`)
export const variacao = async (sku) => Number(await sql(`select id from public.variacoes where sku = '${sku}'`))
export const estoque = async (sku) => Number(await sql(`select estoque from public.variacoes where sku = '${sku}'`))

// Conta que fala direto com a API do banco, como faria alguém que ignora a loja.
export async function contaNoBanco(quem, papel) {
  const email = novoEmail(quem)
  const r = await fetch(`${BANCO}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: CHAVE, 'content-type': 'application/json' }, body: JSON.stringify({ email, password: SENHA }),
  })
  const s = await r.json()
  if (!s.access_token) throw Error(`cadastro falhou: ${r.status} ${JSON.stringify(s)}`)
  if (papel) await darPapel(email, papel)
  return { email, id: s.user.id, token: s.access_token, ...api(s.access_token) }
}

export function api(token) {
  const pedir = async (metodo, caminho, corpo) => {
    const r = await fetch(`${BANCO}/rest/v1/${caminho}`, {
      method: metodo, body: corpo && JSON.stringify(corpo),
      headers: { apikey: CHAVE, 'content-type': 'application/json', prefer: 'return=representation', ...(token && { authorization: `Bearer ${token}` }) },
    })
    const t = await r.text()
    return { status: r.status, d: t ? JSON.parse(t) : null }
  }
  return { pedir, rpc: (nome, a) => pedir('POST', `rpc/${nome}`, a) }
}

// Navegador de mentira: guarda cookies e manda a origem certa.
export function navegador(origem = LOJA) {
  const potes = new Map()
  const ir = async (metodo, caminho, corpo, extra = {}) => {
    const bruto = corpo instanceof Uint8Array
    const r = await fetch(LOJA + caminho, {
      method: metodo, body: corpo === undefined ? undefined : bruto ? corpo : JSON.stringify(corpo),
      headers: { ...(metodo !== 'GET' && { origin: origem }), ...(corpo !== undefined && !bruto && { 'content-type': 'application/json' }),
        cookie: [...potes].map(([k, v]) => `${k}=${v}`).join('; '), ...extra },
    })
    for (const c of r.headers.getSetCookie()) {
      const [, k, v] = c.match(/^([^=]+)=([^;]*)/)
      if (/Max-Age=0/.test(c)) potes.delete(k); else potes.set(k, v)
    }
    const t = await r.text()
    let d; try { d = JSON.parse(t) } catch { d = t }
    return { status: r.status, d, h: r.headers }
  }
  return { ir, potes, async conta(quem, papel) {
    const email = novoEmail(quem)
    const r = await ir('POST', '/api/criar-conta', { email, senha: SENHA })
    if (r.status !== 200) throw Error(`conta: ${r.status} ${JSON.stringify(r.d)}`)
    if (papel) await darPapel(email, papel)
    return email
  } }
}
