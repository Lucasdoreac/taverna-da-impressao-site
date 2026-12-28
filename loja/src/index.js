// API da loja. Os arquivos de public/ são servidos pela Cloudflare sem passar por aqui.
// Não existe chave de administrador neste código: tudo vai ao banco com o login de quem pediu.
import { Erro, traduzir } from './erros.js'
import { supabase, entrar, encerrar, lerSessao } from './supabase.js'

const LIMITE_JSON = 32 * 1024
const LIMITE_IMAGEM = 2 * 1024 * 1024
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i

async function lerCorpo(req, limite) {
  if (Number(req.headers.get('content-length')) > limite) throw new Erro(413, 'GRANDE_DEMAIS')
  const partes = []
  let total = 0
  for await (const p of req.body ?? []) {
    total += p.byteLength
    if (total > limite) throw new Erro(413, 'GRANDE_DEMAIS')
    partes.push(p)
  }
  return new Uint8Array(await new Blob(partes).arrayBuffer())
}

async function lerJson(req) {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) throw new Erro(415, 'FORMATO_INVALIDO')
  try {
    const d = JSON.parse(new TextDecoder().decode(await lerCorpo(req, LIMITE_JSON)))
    if (d && typeof d === 'object' && !Array.isArray(d)) return d
  } catch (e) { if (e instanceof Erro) throw e }
  throw new Erro(400, 'FORMATO_INVALIDO')
}

// Só passa adiante os campos conhecidos.
const escolher = (d, campos) => Object.fromEntries(campos.filter((c) => d[c] !== undefined).map((c) => [c, d[c]]))
const CAMPOS = {
  produtos: ['categoria_id', 'slug', 'nome', 'resumo', 'descricao', 'material', 'escala', 'etiquetas', 'ativo', 'sintetico'],
  variacoes: ['sku', 'nome', 'preco_centavos', 'ativa', 'ordem'],
  categorias: ['slug', 'nome', 'ordem', 'ativa'],
}

const inteiro = (v) => (/^\d{1,9}$/.test(v ?? '') ? Number(v) : null)
const uuid = (v) => { if (!UUID.test(v ?? '')) throw new Erro(400, 'CHAVE_AUSENTE'); return v }

async function limitar(limite, chave) {
  if (limite && !(await limite.limit({ key: chave })).success) throw new Erro(429, 'MUITAS_TENTATIVAS')
}

// O tipo vem dos primeiros bytes, não do nome nem do cabeçalho.
function tipoDaImagem(b) {
  const t = (i, n) => String.fromCharCode(...b.slice(i, i + n))
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['jpg', 'image/jpeg']
  if (t(0, 8) === '\x89PNG\r\n\x1a\n') return ['png', 'image/png']
  if (t(0, 4) === 'RIFF' && t(8, 4) === 'WEBP') return ['webp', 'image/webp']
  throw new Erro(415, 'IMAGEM_INVALIDA')
}

const FICHA = 'slug,nome,resumo,descricao,material,escala,etiquetas,sintetico,categoria:categorias(slug,nome),variacoes(id,sku,nome,preco_centavos,estoque,ativa,ordem),imagens:imagens_produto(id,caminho,alt,origem,ordem)'
const ORDENS = '&variacoes.order=ordem,id&imagens_produto.order=ordem,id'

// ───────── rotas: [método, caminho, quem pode, função]
// quem: 'todos' vai como visitante; 'conta' e 'equipe' exigem login. O papel é conferido de novo no banco.
const rotas = [
  ['GET', '/api/saude', 'todos', async (c) => { await c.db('rest/v1/loja_config?select=id'); return { ok: true } }],

  ['GET', '/api/catalogo', 'todos', (c) => {
    const b = c.url.searchParams
    return c.rpc('buscar_produtos', {
      p_q: b.get('q') ?? '', p_categoria: b.get('categoria') || null, p_material: b.get('material') || null,
      p_escala: b.get('escala') || null, p_min: inteiro(b.get('min')), p_max: inteiro(b.get('max')),
      p_pronta: b.get('pronta') === '1', p_ordem: b.get('ordem') || 'relevancia',
      p_pagina: Math.min(inteiro(b.get('pagina')) || 1, 1000),
    })
  }],
  ['GET', '/api/produtos/:slug', 'todos', async (c, { slug }) => {
    const [p] = await c.db(`rest/v1/produtos?slug=eq.${encodeURIComponent(slug)}&select=${FICHA}${ORDENS}`)
    if (!p || !p.variacoes.length) throw new Erro(404, 'PRODUTO_NAO_ENCONTRADO')
    return p
  }],
  ['POST', '/api/cotar', 'todos', async (c) => c.rpc('cotar', { p_itens: (await c.json()).itens ?? null })],
  ['GET', '/api/imagens/:nome', 'todos', async (c, { nome }) => {
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(nome)) throw new Erro(404, 'NAO_ENCONTRADO')
    const r = await c.bruto(`storage/v1/object/public/produtos/envio/${nome}`)
    if (!r.ok) throw new Erro(404, 'NAO_ENCONTRADO')
    return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type'), 'cache-control': 'public, max-age=31536000, immutable' } })
  }],

  ['GET', '/api/sessao', 'todos', async (c) => {
    const [loja] = await c.db('rest/v1/loja_config?select=aceita_pedidos,demonstracao')
    const s = await c.sessao()
    if (!s) return { loja, conta: null }
    try {
      return { loja, conta: { email: s.email, papel: await c.comConta().rpc('meu_papel', {}) } }
    } catch (e) {
      if (e.status !== 401) throw e
      return { loja, conta: null }
    }
  }],
  ['POST', '/api/criar-conta', 'todos', (c) => entrarOuCriar(c, 'signup')],
  ['POST', '/api/entrar', 'todos', (c) => entrarOuCriar(c, 'token?grant_type=password')],
  ['POST', '/api/sair', 'todos', async (c) => { await encerrar(c); return { ok: true } }],

  ['GET', '/api/carrinho', 'conta', (c) => c.db('rest/v1/carrinho_itens?select=variacao_id,quantidade&order=variacao_id')],
  ['PUT', '/api/carrinho', 'conta', async (c) => {
    const d = await c.json()
    await c.rpc('guardar_carrinho', { p_itens: d.itens ?? null, p_juntar: d.juntar === true })
    return c.db('rest/v1/carrinho_itens?select=variacao_id,quantidade&order=variacao_id')
  }],

  ['GET', '/api/pedidos', 'conta', async (c) => {
    const { id } = await c.sessao()
    return c.db(`rest/v1/pedidos?user_id=eq.${id}&select=id,numero,status,subtotal_centavos,criado_em&order=numero.desc&limit=50`)
  }],
  ['GET', '/api/pedidos/:id', 'conta', async (c, { id }) => {
    const p = await c.rpc('ver_pedido', { p_id: uuid(id) })
    if (!p) throw new Erro(404, 'PEDIDO_NAO_ENCONTRADO')
    return p
  }],
  ['POST', '/api/pedidos', 'conta', async (c) => {
    const d = await c.json()
    await limitar(c.env.LIMITE_PEDIDO, (await c.sessao()).id)
    return c.rpc('criar_pedido', {
      p_chave: uuid(c.req.headers.get('idempotency-key')), p_itens: d.itens ?? null,
      p_total_esperado: Number.isSafeInteger(d.total_esperado) ? d.total_esperado : null,
    })
  }],
  ['POST', '/api/pedidos/:id/cancelar', 'conta', (c, { id }) => c.rpc('mudar_status', { p_id: uuid(id), p_status: 'cancelado', p_nota: '' })],

  ['GET', '/api/painel/produtos', 'equipe', (c) => c.db(`rest/v1/produtos?select=id,ativo,categoria_id,${FICHA}&order=nome${ORDENS}`)],
  ['POST', '/api/painel/produtos', 'equipe', async (c) => (await c.gravar('POST', 'produtos', escolher(await c.json(), CAMPOS.produtos)))[0]],
  ['PATCH', '/api/painel/produtos/:id', 'equipe', async (c, { id }) => c.um('PATCH', `produtos?id=eq.${inteiro(id)}`, escolher(await c.json(), CAMPOS.produtos))],
  ['DELETE', '/api/painel/produtos/:id', 'equipe', async (c, { id }) => {
    const fotos = await c.db(`rest/v1/imagens_produto?produto_id=eq.${inteiro(id)}&select=caminho`)
    await c.um('DELETE', `produtos?id=eq.${inteiro(id)}`)
    await Promise.all(fotos.map((f) => apagarArquivo(c, f.caminho)))
    return { ok: true }
  }],
  ['POST', '/api/painel/produtos/:id/variacoes', 'equipe', async (c, { id }) =>
    (await c.gravar('POST', 'variacoes', { ...escolher(await c.json(), CAMPOS.variacoes), produto_id: inteiro(id) }))[0]],
  ['PATCH', '/api/painel/variacoes/:id', 'equipe', async (c, { id }) => c.um('PATCH', `variacoes?id=eq.${inteiro(id)}`, escolher(await c.json(), CAMPOS.variacoes))],
  ['DELETE', '/api/painel/variacoes/:id', 'equipe', async (c, { id }) => { await c.um('DELETE', `variacoes?id=eq.${inteiro(id)}`); return { ok: true } }],
  ['POST', '/api/painel/variacoes/:id/estoque', 'equipe', async (c, { id }) => {
    const d = await c.json()
    return { estoque: await c.rpc('ajustar_estoque', { p_variacao: inteiro(id), p_delta: Number.isSafeInteger(d.delta) ? d.delta : null, p_motivo: String(d.motivo ?? ''), p_chave: uuid(c.req.headers.get('idempotency-key')) }) }
  }],
  ['GET', '/api/painel/variacoes/:id/estoque', 'equipe', (c, { id }) =>
    c.db(`rest/v1/movimentos_estoque?variacao_id=eq.${inteiro(id)}&select=delta,saldo,motivo,criado_em&order=id.desc&limit=20`)],
  ['POST', '/api/painel/produtos/:id/imagens', 'equipe', async (c, { id }) => {
    if ((await c.rpc('meu_papel', {})) !== 'admin') throw new Erro(403, 'SEM_PERMISSAO')
    const alt = c.url.searchParams.get('alt')?.trim() ?? '', origem = c.url.searchParams.get('origem')?.trim() ?? ''
    if (alt.length < 3 || origem.length < 3) throw new Erro(400, 'IMAGEM_SEM_ORIGEM')
    const corpo = await lerCorpo(c.req, LIMITE_IMAGEM)
    const [ext, tipo] = tipoDaImagem(corpo)
    const caminho = `envio/${crypto.randomUUID()}.${ext}`
    await c.db(`storage/v1/object/produtos/${caminho}`, { method: 'POST', headers: { 'content-type': tipo }, body: corpo })
    try {
      // Foto enviada vem antes da ilustração que já existia.
      return (await c.gravar('POST', 'imagens_produto', { produto_id: inteiro(id), caminho, alt, origem, ordem: -1 }))[0]
    } catch (e) { await apagarArquivo(c, caminho); throw e }
  }],
  ['DELETE', '/api/painel/imagens/:id', 'equipe', async (c, { id }) => {
    const { caminho } = await c.um('DELETE', `imagens_produto?id=eq.${inteiro(id)}`)
    await apagarArquivo(c, caminho)
    return { ok: true }
  }],
  ['GET', '/api/painel/categorias', 'equipe', (c) => c.db('rest/v1/categorias?select=id,slug,nome,ordem,ativa&order=ordem,id')],
  ['POST', '/api/painel/categorias', 'equipe', async (c) => (await c.gravar('POST', 'categorias', escolher(await c.json(), CAMPOS.categorias)))[0]],
  ['PATCH', '/api/painel/categorias/:id', 'equipe', async (c, { id }) => c.um('PATCH', `categorias?id=eq.${inteiro(id)}`, escolher(await c.json(), CAMPOS.categorias))],
  ['DELETE', '/api/painel/categorias/:id', 'equipe', async (c, { id }) => { await c.um('DELETE', `categorias?id=eq.${inteiro(id)}`); return { ok: true } }],
  ['GET', '/api/painel/pedidos', 'equipe', (c) =>
    c.rpc('painel_pedidos', { p_status: c.url.searchParams.get('status') || null, p_pagina: inteiro(c.url.searchParams.get('pagina')) || 1 })],
  ['POST', '/api/painel/pedidos/:id/status', 'equipe', async (c, { id }) => {
    const d = await c.json()
    return c.rpc('mudar_status', { p_id: uuid(id), p_status: String(d.status ?? ''), p_nota: String(d.nota ?? '') })
  }],
  ['PATCH', '/api/painel/loja', 'equipe', async (c) => c.um('PATCH', 'loja_config?id=is.true', escolher(await c.json(), ['aceita_pedidos']))],
  ['POST', '/api/painel/papeis', 'equipe', async (c) => {
    const d = await c.json()
    await c.rpc('definir_papel', { p_email: String(d.email ?? ''), p_papel: String(d.papel ?? '') })
    return { ok: true }
  }],
].map(([metodo, caminho, quem, fazer]) => ({
  metodo, quem, fazer, padrao: new RegExp(`^${caminho.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
}))

async function apagarArquivo(c, caminho) {
  if (!caminho.startsWith('envio/')) return
  // Arquivo sobrando não quebra a loja; o registro no banco já saiu.
  await c.db(`storage/v1/object/produtos/${caminho}`, { method: 'DELETE' }).catch((e) => console.warn('arquivo sobrou', caminho, e.codigo))
}

async function entrarOuCriar(c, rota) {
  const d = await c.json()
  const email = String(d.email ?? '').trim().toLowerCase(), senha = String(d.senha ?? '')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new Erro(400, 'EMAIL_INVALIDO')
  if (senha.length < 8 || senha.length > 72) throw new Erro(400, 'SENHA_CURTA')
  const ip = c.req.headers.get('cf-connecting-ip') ?? 'local'
  // Por conta, contra adivinhar senha; por endereço, contra criar contas em massa.
  await limitar(c.env.LIMITE_IP, ip)
  await limitar(c.env.LIMITE_ENTRADA, `${ip}|${email}`)
  return entrar(c, rota, { email, password: senha })
}

function responder(dado, status, c) {
  const r = dado instanceof Response ? dado : Response.json(dado, { status, headers: { 'cache-control': 'no-store' } })
  r.headers.set('x-content-type-options', 'nosniff')
  r.headers.set('x-robots-tag', 'noindex')
  for (const k of c?.cookies ?? []) r.headers.append('set-cookie', k)
  return r
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    const c = { req, env, url, cookies: [], json: () => lerJson(req) }
    try {
      const achadas = rotas.map((r) => [r, url.pathname.match(r.padrao)]).filter(([, m]) => m)
      if (!achadas.length) throw new Erro(404, 'NAO_ENCONTRADO')
      const achada = achadas.find(([r]) => r.metodo === req.method)
      if (!achada) throw new Erro(405, 'METODO_INVALIDO')
      // Pedido que muda algo só vale se partiu da própria loja.
      if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) throw new Erro(403, 'ORIGEM_INVALIDA')
      const [rota, m] = achada
      supabase(c, rota.quem !== 'todos')
      if (rota.quem !== 'todos' && !(await lerSessao(c))) throw new Erro(401, 'ENTRE_NA_CONTA')
      if (rota.quem === 'equipe' && !(await c.rpc('meu_papel', {}))) throw new Erro(403, 'SEM_PERMISSAO')
      return responder(await rota.fazer(c, m.groups ?? {}), 200, c)
    } catch (e) {
      const erro = traduzir(e)
      if (erro.status >= 500) console.error(erro.codigo, e?.message)
      return responder({ erro: erro.codigo, mensagem: erro.message, detalhe: erro.detalhe }, erro.status, c)
    }
  },
}
