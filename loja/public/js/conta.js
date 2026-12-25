import { $, h, api, reais, data, avisar, exigirConta, esquecerAparelho, texto, tentarDeNovo, SITUACAO } from './base.js'

async function mostrar() {
  try {
    const conta = await exigirConta()
    if (!conta) return
    const pedidos = await api('GET', 'pedidos')
    $('conta').className = ''
    $('conta').replaceChildren(
      h('p', {}, `Você entrou como ${conta.email}.`),
      h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'leve', onclick: sair }, 'Sair')),
      h('h2', {}, 'Pedidos'),
      pedidos.length ? h('table', { class: 'empilha' },
        h('thead', {}, h('tr', {}, ['Pedido', 'Data', 'Situação'].map((t) => h('th', { scope: 'col' }, t)), h('th', { scope: 'col', class: 'num' }, 'Subtotal'))),
        h('tbody', {}, pedidos.map((p) => h('tr', {}, h('td', {}, h('a', { href: `/pedido/?id=${p.id}` }, `Pedido ${p.numero}`)), h('td', {}, data(p.criado_em)),
          h('td', { class: 'situacao' }, SITUACAO[p.status]), h('td', { class: 'num' }, reais(p.subtotal_centavos))))))
        : [h('p', {}, 'Nenhum pedido ainda.'), h('a', { class: 'botao', href: '/' }, 'Ver as peças')])
  } catch (e) {
    $('conta').replaceChildren(h('p', { class: 'recado erro', role: 'alert' }, texto(e)), tentarDeNovo(() => location.reload()))
  }
}
async function sair() {
  try { await api('POST', 'sair', {}); esquecerAparelho(); location.assign('/') } catch (e) { avisar(e) }
}
mostrar()
