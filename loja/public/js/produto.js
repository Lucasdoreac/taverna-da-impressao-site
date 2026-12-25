import { $, h, api, reais, imagem, texto, tentarDeNovo, mudarCarrinho, itens } from './base.js'

const slug = new URLSearchParams(location.search).get('p') ?? ''
const disponivel = (v) => (v.estoque === 0 ? 'Sem estoque agora' : v.estoque === 1 ? 'Última unidade, pronta entrega' : `${v.estoque} em pronta entrega`)

function mostrar(p) {
  document.title = `${p.nome} · Taverna da Impressão`
  const fotos = p.imagens.length ? p.imagens : [{ caminho: null, alt: '', origem: 'Sem imagem' }]
  const foto = h('img', { class: 'imprime', src: imagem(fotos[0].caminho), alt: fotos[0].alt, width: '380', height: '312', fetchpriority: 'high' })
  const legenda = h('figcaption', {}, fotos[0].origem)
  const minis = fotos.length > 1 && h('div', { class: 'miniaturas' }, fotos.map((f, i) => h('button', { type: 'button', 'aria-pressed': String(!i), 'aria-label': `Ver imagem ${i + 1}: ${f.alt}`, onclick: (e) => {
    foto.src = imagem(f.caminho); foto.alt = f.alt; legenda.textContent = f.origem
    for (const b of minis.children) b.setAttribute('aria-pressed', String(b === e.currentTarget))
  } }, h('img', { src: imagem(f.caminho), alt: '', width: '72', height: '60' }))))

  const primeira = p.variacoes.find((v) => v.estoque) ?? p.variacoes[0]
  const quantos = h('input', { id: 'quantos', name: 'quantos', type: 'number', inputmode: 'numeric', min: '1', max: '20', value: '1', required: true })
  const por = h('button', { type: 'submit' }), retorno = h('p', { class: 'retorno', role: 'status' }), sku = h('dd')
  const form = h('form', { 'aria-label': 'Comprar', onsubmit: comprar },
    h('fieldset', { class: 'opcoes' }, h('legend', {}, p.variacoes.length > 1 ? 'Escolha a variação' : 'Variação'),
      p.variacoes.map((v) => h('label', { class: 'opcao' }, h('input', { type: 'radio', name: 'variacao', value: String(v.id), checked: v === primeira, onchange: escolher }),
        h('span', {}, v.nome), h('strong', {}, reais(v.preco_centavos)), h('small', { class: v.estoque ? 'pronta' : null }, disponivel(v))))),
    h('div', { class: 'comprar' }, h('label', { for: 'quantos' }, 'Quantidade'), quantos, por, retorno))
  const escolhida = () => p.variacoes.find((v) => String(v.id) === form.elements.variacao.value)
  function escolher() {
    const v = escolhida()
    sku.textContent = v.sku
    quantos.max = String(Math.min(20, Math.max(1, v.estoque)))
    por.disabled = quantos.disabled = !v.estoque
    por.textContent = v.estoque ? 'Pôr no carrinho' : 'Sem estoque agora'
    retorno.textContent = ''
  }
  async function comprar(e) {
    e.preventDefault()
    const v = escolhida(), n = quantos.valueAsNumber, ja = itens().find((i) => i.variacao_id === v.id)?.quantidade ?? 0, teto = Math.min(20, v.estoque)
    if (ja + n > teto) {
      retorno.textContent = ja ? `Você já tem ${ja} no carrinho, e o máximo agora é ${teto}.` : `O máximo agora é ${teto}.`
      return
    }
    por.disabled = true
    await mudarCarrinho((l) => (ja ? l.map((i) => (i.variacao_id === v.id ? { ...i, quantidade: ja + n } : i)) : [...l, { variacao_id: v.id, quantidade: n }]))
    por.disabled = false
    retorno.replaceChildren(`${p.nome}, ${v.nome}: ${ja + n} no carrinho. `, h('a', { href: '/carrinho/' }, 'Ver carrinho'))
  }
  $('ficha').className = ''
  $('ficha').replaceChildren(
    h('p', { class: 'trilha' }, h('a', { href: '/' }, 'Loja'), ' / ', h('a', { href: `/?categoria=${p.categoria.slug}` }, p.categoria.nome)),
    h('div', { class: 'ficha' }, h('figure', {}, h('div', { class: 'moldura' }, foto), minis, legenda),
      h('div', {}, h('h1', {}, p.nome), h('p', {}, p.resumo), form,
        h('dl', { class: 'dados' }, h('dt', {}, 'SKU'), sku, p.material && [h('dt', {}, 'Material'), h('dd', {}, p.material)], p.escala && [h('dt', {}, 'Escala'), h('dd', {}, p.escala)]),
        h('p', {}, p.descricao))))
  escolher()
}

async function abrir() {
  try { mostrar(await api('GET', `produtos/${encodeURIComponent(slug || '-')}`)) } catch (e) {
    const sumiu = e.codigo === 'PRODUTO_NAO_ENCONTRADO'
    $('ficha').className = ''
    $('ficha').replaceChildren(h('h1', {}, sumiu ? 'Peça não encontrada' : 'A ficha não abriu'), h('p', { role: 'alert' }, texto(e)),
      sumiu ? h('a', { class: 'botao', href: '/' }, 'Ver todas as peças') : tentarDeNovo(abrir))
  }
}
abrir()
