import { $, h, api, reais, imagem, texto, tentarDeNovo, lerPreco } from './base.js'

const CAMPOS = ['q', 'categoria', 'material', 'escala', 'min', 'max', 'pronta', 'ordem', 'pagina']
const filtros = $('form-filtros'), largo = matchMedia('(min-width: 60rem)')
const abrir = () => { $('filtros').open = largo.matches }
abrir(); largo.addEventListener('change', abrir)

const atual = () => new URLSearchParams([...new URLSearchParams(location.search)].filter(([k, v]) => CAMPOS.includes(k) && v))
const endereco = (b) => (b.size ? `/?${b}` : '/')
function com(mudancas) {
  const b = atual()
  b.delete('pagina')
  for (const [k, v] of Object.entries(mudancas)) v ? b.set(k, v) : b.delete(k)
  return endereco(b)
}
function ir(url, foco) { history.pushState(null, '', url); mostrar(foco) }
const link = (url, props, ...f) => h('a', { ...props, href: url, onclick: (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
  e.preventDefault(); ir(url, true)
} }, ...f)

function cartao(p, i) {
  return h('li', {}, h('article', { class: 'peca' },
    h('div', { class: 'moldura' }, h('img', { src: imagem(p.imagem?.caminho), alt: p.imagem?.alt ?? '', width: '380', height: '312', loading: i > 3 ? 'lazy' : null })),
    h('div', {}, h('h3', {}, h('a', { href: `/produto/?p=${p.slug}` }, p.nome)),
      h('p', { class: 'resumo-peca' }, p.resumo),
      h('p', { class: 'preco' }, p.varia_preco ? `A partir de ${reais(p.preco_centavos)}` : reais(p.preco_centavos)),
      p.pronta ? h('p', { class: 'pronta' }, 'Pronta entrega') : h('p', {}, 'Sem estoque agora'))))
}

function opcoes(sel, lista, valor) {
  const todas = valor && !lista.includes(valor) ? [...lista, valor] : lista
  sel.replaceChildren(sel.options[0], ...todas.map((v) => h('option', { value: v }, v)))
  sel.value = valor
}

let vez = 0
async function mostrar(foco) {
  const minha = ++vez, b = atual(), v = (k) => b.get(k) ?? ''
  $('q').value = v('q')
  document.body.classList.toggle('procurando', b.size > 0)
  for (const k of ['ordem', 'min', 'max']) filtros.elements[k].value = v(k)
  filtros.elements.pronta.checked = v('pronta') === '1'
  $('lista').classList.add('carrega')
  $('lista').ariaBusy = 'true'
  try {
    const p = new URLSearchParams(b)
    for (const k of ['min', 'max']) { const c = lerPreco(v(k)); c == null ? p.delete(k) : p.set(k, c) }
    const d = await api('GET', `catalogo?${p}`)
    if (minha !== vez) return
    opcoes(filtros.elements.material, d.filtros.materiais, v('material'))
    opcoes(filtros.elements.escala, d.filtros.escalas, v('escala'))
    const total = d.filtros.categorias.reduce((s, c) => s + c.n, 0)
    $('categorias').replaceChildren(
      link(com({ categoria: '' }), { 'aria-current': v('categoria') ? null : 'page' }, 'Tudo ', h('span', {}, String(total))),
      ...d.filtros.categorias.map((c) => link(com({ categoria: c.slug }), { 'aria-current': v('categoria') === c.slug ? 'page' : null }, `${c.nome} `, h('span', {}, String(c.n)))))
    const busca = v('q') ? ` para “${v('q')}”` : ''
    $('achados').textContent = d.total ? `${d.total} ${d.total === 1 ? 'peça' : 'peças'}${busca}` : ''
    $('lista').replaceChildren(...(d.produtos.length ? d.produtos.map(cartao) : [h('li', { class: 'vazio' },
      h('h3', {}, `Nenhuma peça${busca}${[...b.keys()].some((k) => !['q', 'pagina', 'ordem'].includes(k)) ? ' com esses filtros' : ''}`),
      h('p', {}, 'Tente uma palavra mais curta, como “baú” ou “dado”, ou tire um filtro.'),
      link('/', { class: 'botao' }, 'Ver todas as peças'))]))
    if (!d.total) $('achados').textContent = 'Nenhuma peça encontrada'
    const pag = Number(v('pagina')) || 1, ultima = Math.ceil(d.total / d.por_pagina), passo = (n) => { const x = atual(); n > 1 ? x.set('pagina', n) : x.delete('pagina'); return endereco(x) }
    $('paginas').hidden = ultima < 2
    $('paginas').replaceChildren(...[pag > 1 && link(passo(pag - 1), { rel: 'prev' }, 'Anterior'), `Página ${pag} de ${ultima}`, pag < ultima && link(passo(pag + 1), { rel: 'next' }, 'Próxima')].filter(Boolean))
    document.title = `${v('q') ? `Busca: ${v('q')}` : d.filtros.categorias.find((c) => c.slug === v('categoria'))?.nome ?? 'Loja'} · Taverna da Impressão`
    if (foco) { $('achados').tabIndex = -1; $('achados').focus({ preventScroll: true }); $('categorias').scrollIntoView({ block: 'nearest' }) }
  } catch (e) {
    if (minha !== vez) return
    $('achados').textContent = ''
    $('lista').replaceChildren(h('li', { class: 'vazio' }, h('p', { class: 'recado erro', role: 'alert' }, texto(e)), tentarDeNovo(() => mostrar())))
  } finally {
    if (minha === vez) { $('lista').classList.remove('carrega'); $('lista').ariaBusy = 'false' }
  }
}

$('form-busca').addEventListener('submit', (e) => { e.preventDefault(); ir(com({ q: $('q').value.trim() }), true) })
filtros.addEventListener('submit', (e) => {
  e.preventDefault()
  for (const k of ['min', 'max']) {
    const c = filtros.elements[k], ruim = c.value.trim() && lerPreco(c.value) == null
    c.setCustomValidity(ruim ? 'Digite um valor como 25 ou 25,50.' : '')
    if (ruim) return c.reportValidity()
  }
  const d = new FormData(filtros)
  if (!largo.matches) $('filtros').open = false
  ir(com(Object.fromEntries(['ordem', 'material', 'escala', 'min', 'max', 'pronta'].map((k) => [k, (d.get(k) ?? '').trim()]))), true)
})
filtros.addEventListener('input', (e) => e.target.setCustomValidity?.(''))
$('limpar').addEventListener('click', (e) => { e.preventDefault(); ir('/', true) })
addEventListener('popstate', () => mostrar())
mostrar()
