export const $ = (id) => document.getElementById(id)

// Cria elemento sempre com texto puro: nada vindo do banco vira HTML.
export function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k in e && typeof v !== 'string') e[k] = v
    else e.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v)
  }
  e.append(...filhos.flat().filter((f) => f != null && f !== false))
  return e
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const reais = (centavos) => moeda.format(centavos / 100)
export const data = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })
export function lerPreco(t) {
  t = t.trim().replace(/^R\$\s*/i, '')
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  return /^\d{1,6}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null
}
export const imagem = (caminho) => (caminho?.startsWith('envio/') ? `/api/imagens/${caminho.slice(6)}` : `/${caminho ?? 'marca.svg'}`)
export const SITUACAO = { recebido: 'Recebido', em_producao: 'Em produção', pronto: 'Pronto', entregue: 'Entregue', cancelado: 'Cancelado' }

export class Falha extends Error {}
export async function api(metodo, caminho, corpo, extra = {}) {
  let r, d
  const bruto = corpo instanceof Blob
  try {
    r = await fetch(`/api/${caminho}`, {
      method: metodo, body: corpo === undefined ? undefined : bruto ? corpo : JSON.stringify(corpo),
      headers: { ...(corpo !== undefined && !bruto && { 'content-type': 'application/json' }), ...extra }, signal: AbortSignal.timeout(25000),
    })
    d = await r.json()
  } catch {
    throw Object.assign(new Falha('Sem resposta da loja. Confira sua conexão e tente de novo; seu carrinho continua guardado.'), { codigo: 'SEM_REDE' })
  }
  if (d?.erro) throw Object.assign(new Falha(d.mensagem), { codigo: d.erro, detalhe: d.detalhe, status: r.status })
  return d
}
export const texto = (e) => (e instanceof Falha ? e.message : 'Algo falhou nesta página. Recarregue e tente de novo.')

export function avisar(e, ...extra) {
  if (e && !(e instanceof Falha)) console.error(e)
  $('recados').replaceChildren(...(e ? [h('p', { class: 'recado erro' }, texto(e), ...extra)] : []))
  if (e) $('recados').scrollIntoView({ block: 'nearest' })
}
export const tentarDeNovo = (fazer) => h('button', { type: 'button', class: 'leve', onclick: fazer }, 'Tentar de novo')

// ───────── guardado neste aparelho
const NOMES = { carrinho: 'taverna.carrinho', chave: 'taverna.compra', pendente: 'taverna.pendente' }
const memoria = {}
function ler(n) { try { return JSON.parse(localStorage.getItem(NOMES[n])) } catch { return memoria[n] ?? null } }
function gravar(n, v) {
  memoria[n] = v
  try { v == null ? localStorage.removeItem(NOMES[n]) : localStorage.setItem(NOMES[n], JSON.stringify(v)) } catch { /* navegação privada: vale só nesta página */ }
}
export function itens() {
  const v = ler('carrinho')
  return Array.isArray(v) ? v.filter((i) => Number.isInteger(i?.variacao_id) && i.quantidade >= 1 && i.quantidade <= 20) : []
}
function mostrarConta() {
  const n = itens().reduce((s, i) => s + i.quantidade, 0)
  $('conta-itens').hidden = !n
  $('conta-itens').replaceChildren(String(n), h('span', { class: 'oculto' }, n === 1 ? ' item' : ' itens'))
}
function guardar(lista) { gravar('carrinho', lista); mostrarConta() }

// A conta manda; o aparelho guarda uma cópia e o que ainda não conseguiu enviar.
export async function mudarCarrinho(fazer) {
  await sessao.catch(() => null)
  const lista = fazer(itens()).filter((i) => i.quantidade > 0).map((i) => ({ variacao_id: i.variacao_id, quantidade: Math.min(20, i.quantidade) }))
  guardar(lista)
  if ((await sessao.catch(() => null))?.conta) {
    gravar('pendente', true)
    await api('PUT', 'carrinho', { itens: lista }).then(() => gravar('pendente', null), () => {})
  }
}
export async function juntarCarrinho() { guardar(await api('PUT', 'carrinho', { itens: itens(), juntar: true })); gravar('pendente', null) }

// Uma chave por conteúdo de carrinho: repetir o envio depois de uma falha não cria outro pedido.
export function chaveDaCompra(lista) {
  const conteudo = JSON.stringify(lista), atual = ler('chave')
  if (atual?.conteudo === conteudo) return atual.chave
  const nova = { conteudo, chave: crypto.randomUUID() }
  gravar('chave', nova)
  return nova.chave
}
export function compraFeita() { gravar('chave', null); gravar('pendente', null); guardar([]) }
export function esquecerAparelho() { for (const n of Object.keys(NOMES)) gravar(n, null) }

export const sessao = api('GET', 'sessao').then(async (s) => {
  if (!s.loja.demonstracao) $('aviso-teste').hidden = true
  if (s.conta) {
    $('link-conta').textContent = 'Conta'
    $('link-conta').href = '/conta/'
    $('link-painel').hidden = !s.conta.papel
    if (ler('pendente')) await api('PUT', 'carrinho', { itens: itens() }).then(() => gravar('pendente', null), () => {})
    else await api('GET', 'carrinho').then(guardar, () => {})
  }
  return s
})
sessao.catch(() => {})
export async function exigirConta() {
  const s = await sessao
  if (!s.conta) location.replace(`/entrar/?volta=${encodeURIComponent(location.pathname + location.search + location.hash)}`)
  return s.conta
}

mostrarConta()
addEventListener('storage', (e) => { if (e.key === NOMES.carrinho) mostrarConta() })
