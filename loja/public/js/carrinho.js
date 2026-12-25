import { $, h, api, reais, imagem, avisar, texto, tentarDeNovo, sessao, itens, mudarCarrinho, chaveDaCompra, compraFeita } from './base.js'

const FALTA = {
  indisponivel: () => 'Saiu da loja. Tire do carrinho para continuar.',
  sem_estoque: () => 'Acabou. Tire do carrinho para continuar.',
  parcial: (i) => `Só ${i.estoque} em estoque. Diminua a quantidade.`,
}
let ocupado = false
async function mudar(id, n) {
  if (ocupado) return
  ocupado = true
  avisar()
  await mudarCarrinho((l) => l.map((i) => (i.variacao_id === id ? { ...i, quantidade: n } : i)))
  ocupado = false
  await mostrar()
  const alvo = document.querySelector(`[data-v="${id}"] button:not(:disabled)`) ?? document.querySelector('main h1')
  if (alvo.matches('h1')) alvo.tabIndex = -1
  alvo.focus({ preventScroll: true })
}

function linha(i) {
  const nome = i.produto ? `${i.produto}, ${i.variacao}` : 'Peça que saiu da loja'
  return h('li', { class: 'linha', 'data-v': String(i.variacao_id) },
    h('div', { class: 'moldura' }, h('img', { src: imagem(i.imagem), alt: '', width: '380', height: '312' })),
    h('div', {}, h('p', {}, i.slug ? h('a', { href: `/produto/?p=${i.slug}` }, i.produto) : nome),
      i.produto && h('p', {}, `${i.variacao} · ${reais(i.preco_centavos)} cada`),
      FALTA[i.situacao] && h('p', { class: 'falta' }, FALTA[i.situacao](i)),
      h('div', { class: 'quantidade' },
        i.produto && [h('button', { type: 'button', class: 'leve', disabled: i.quantidade <= 1, 'aria-label': `Diminuir ${nome}`, onclick: () => mudar(i.variacao_id, i.situacao === 'parcial' ? i.estoque : i.quantidade - 1) }, '−'),
          h('output', { 'aria-label': 'Quantidade' }, String(i.quantidade)),
          h('button', { type: 'button', class: 'leve', disabled: i.quantidade >= Math.min(20, i.estoque), 'aria-label': `Aumentar ${nome}`, onclick: () => mudar(i.variacao_id, i.quantidade + 1) }, '+')],
        h('button', { type: 'button', class: 'tirar', 'aria-label': `Tirar ${nome}`, onclick: () => mudar(i.variacao_id, 0) }, 'Tirar'))),
    h('p', { class: 'total' }, i.produto ? reais(i.total_centavos) : ''))
}

async function fechar(e, cotado) {
  const botao = e.currentTarget, lista = itens()
  botao.disabled = true
  botao.textContent = 'Enviando…'
  avisar()
  try {
    const p = await api('POST', 'pedidos', { itens: lista, total_esperado: cotado.subtotal_centavos }, { 'idempotency-key': chaveDaCompra(lista) })
    compraFeita()
    location.assign(`/pedido/?id=${p.id}&novo=1`)
  } catch (x) {
    if (x.codigo === 'ENTRE_NA_CONTA') return location.assign('/entrar/?volta=/carrinho/')
    await mostrar()
    avisar(x)
  }
}

async function mostrar() {
  const alvo = $('carrinho')
  try {
    const s = await sessao
    const lista = itens()
    if (!lista.length) {
      alvo.className = ''
      return alvo.replaceChildren(h('p', {}, 'Seu carrinho está vazio.'), h('a', { class: 'botao', href: '/' }, 'Ver as peças'))
    }
    const c = await api('POST', 'cotar', { itens: lista })
    alvo.className = 'compra'
    const fecha = !s.loja.aceita_pedidos ? h('p', { class: 'recado' }, 'A loja não está recebendo pedidos agora. Seu carrinho fica guardado.')
      : !s.conta ? h('a', { class: 'botao', href: '/entrar/?volta=/carrinho/' }, 'Entrar para fechar o pedido')
        : c.pode_fechar ? h('button', { type: 'button', id: 'fechar', onclick: (e) => fechar(e, c) }, `Confirmar pedido de ${reais(c.subtotal_centavos)}`)
          : h('p', { class: 'recado' }, 'Ajuste os itens marcados para fechar o pedido.')
    alvo.replaceChildren(h('ul', { class: 'linhas', 'aria-label': 'Itens' }, c.itens.map(linha)),
      h('section', { class: 'resumo', 'aria-labelledby': 'titulo-resumo' }, h('h2', { id: 'titulo-resumo' }, 'Resumo'),
        h('dl', {}, h('dt', {}, 'Entrega'), h('dd', {}, 'A combinar'), h('dt', {}, 'Pagamento'), h('dd', {}, 'Desligado nesta fase'),
          h('dt', { class: 'soma' }, 'Subtotal'), h('dd', { class: 'soma', id: 'subtotal' }, reais(c.subtotal_centavos))),
        fecha, h('p', { class: 'dica' }, 'Preço e estoque são conferidos de novo quando você confirma.')))
  } catch (e) {
    alvo.className = ''
    alvo.replaceChildren(h('p', { class: 'recado erro', role: 'alert' }, texto(e)), tentarDeNovo(() => (e.codigo && $('recados').childElementCount === 0 ? location.reload() : mostrar())))
  }
}
mostrar()
