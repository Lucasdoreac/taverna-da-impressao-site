import { Erro, doSupabase } from './erros.js'

const ACESSO = '__Host-acesso', RENOVA = '__Host-renova'
const SO_LEEM = new Set(['buscar_produtos', 'cotar', 'meu_papel', 'ver_pedido', 'painel_pedidos'])
const cookie = (nome, valor, vida) => `${nome}=${valor}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${vida}`

function lerCookie(req, nome) {
  const c = (req.headers.get('cookie') ?? '').split(/;\s*/).find((x) => x.startsWith(`${nome}=`))
  return c?.slice(nome.length + 1) || null
}

// Só para saber quem é na tela; quem valida a assinatura é o banco, em cada chamada.
function abrir(token) {
  try {
    const p = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p), (x) => x.charCodeAt(0))))
    return /^[0-9a-f-]{36}$/.test(d.sub) ? { id: d.sub, email: d.email, exp: d.exp, token } : null
  } catch { return null }
}

export function supabase(c, comConta) {
  const chamar = async (caminho, { repetir, ...op } = {}, token) => {
    const h = new Headers(op.headers)
    h.set('apikey', c.env.SUPABASE_PUBLISHABLE_KEY)
    if (token) h.set('authorization', `Bearer ${token}`)
    // Leitura tenta duas vezes; escrita, uma só. Quem repete escrita é o cliente, com a mesma chave.
    for (let volta = !op.method || repetir ? 0 : 1; ; volta++) {
      try {
        const r = await fetch(`${c.env.SUPABASE_URL}/${caminho}`, { ...op, headers: h, signal: AbortSignal.timeout(8000) })
        if (r.status < 500 || volta) return r
      } catch { if (volta) throw new Erro(503, 'BANCO_FORA') }
    }
  }
  c.bruto = chamar
  c.pedir = async (caminho, op, conta = comConta) => {
    let r = await chamar(caminho, op, conta ? (await lerSessao(c))?.token : null)
    if (r.status === 401 && conta && (await renovar(c))) r = await chamar(caminho, op, c.atual.token)
    const texto = await r.text()
    let d = null
    try { d = texto ? JSON.parse(texto) : null } catch { if (r.ok) throw new Erro(503, 'BANCO_FORA') }
    if (!r.ok) {
      if (r.status === 401 && conta) esquecer(c)
      throw doSupabase(r.status, d)
    }
    return d
  }
  const montar = (conta) => ({
    db: (caminho, op) => c.pedir(caminho, op, conta),
    rpc: (nome, args) => c.pedir(`rest/v1/rpc/${nome}`, { method: 'POST', repetir: SO_LEEM.has(nome), headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) }, conta),
    gravar: (method, alvo, corpo) => c.pedir(`rest/v1/${alvo}`, {
      method, headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: corpo && JSON.stringify(corpo),
    }, conta),
    // Com RLS, mudar o que não pode dá "zero linhas" em vez de erro.
    async um(method, alvo, corpo) {
      if (corpo && !Object.keys(corpo).length) throw new Erro(400, 'CAMPO_INVALIDO')
      const [x] = await this.gravar(method, alvo, corpo)
      if (x) return x
      throw (await this.rpc('meu_papel', {})) === 'admin' ? new Erro(404, 'NAO_ENCONTRADO') : new Erro(403, 'SEM_PERMISSAO')
    },
  })
  Object.assign(c, montar(comConta), { comConta: () => montar(true), sessao: () => lerSessao(c) })
}

export async function lerSessao(c) {
  if (c.atual !== undefined) return c.atual
  const s = abrir(lerCookie(c.req, ACESSO) ?? '')
  if (s && s.exp * 1000 > Date.now() + 5000) return (c.atual = s)
  c.atual = null
  await renovar(c)
  return c.atual
}

async function renovar(c) {
  const refresh_token = lerCookie(c.req, RENOVA)
  if (!refresh_token || c.renovou) return false
  c.renovou = true
  const r = await c.bruto('auth/v1/token?grant_type=refresh_token', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token }),
  })
  if (r.status >= 500) throw new Erro(503, 'BANCO_FORA')
  if (r.status === 429) throw new Erro(429, 'MUITAS_TENTATIVAS')
  if (!r.ok) { esquecer(c); return false }
  guardar(c, await r.json())
  return true
}

function guardar(c, s) {
  c.atual = abrir(s.access_token)
  c.cookies = [cookie(ACESSO, s.access_token, s.expires_in), cookie(RENOVA, s.refresh_token, 30 * 86400)]
}

function esquecer(c) {
  c.atual = null
  c.cookies = [cookie(ACESSO, '', 0), cookie(RENOVA, '', 0)]
}

export async function entrar(c, rota, corpo) {
  const r = await c.bruto(`auth/v1/${rota}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  if (r.status >= 500) throw new Erro(503, 'BANCO_FORA')
  if (r.status === 429) throw new Erro(429, 'MUITAS_TENTATIVAS')
  const novo = rota === 'signup'
  if (!r.ok) throw novo ? new Erro(400, 'CONTA_NAO_CRIADA') : new Erro(401, 'LOGIN_INVALIDO')
  const d = await r.json()
  // Com confirmação por e-mail ligada, o cadastro volta sem sessão.
  if (!d.access_token) throw new Erro(202, 'CONFIRME_EMAIL')
  guardar(c, d)
  return { email: c.atual.email, papel: await c.comConta().rpc('meu_papel', {}) }
}

export async function encerrar(c) {
  const s = await lerSessao(c)
  if (s) await c.bruto('auth/v1/logout?scope=local', { method: 'POST' }, s.token).catch(() => {})
  esquecer(c)
}
