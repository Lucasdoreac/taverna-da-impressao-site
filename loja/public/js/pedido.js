import { $, h, api, reais, data, avisar, exigirConta, texto, tentarDeNovo, SITUACAO } from './base.js'

const b = new URLSearchParams(location.search), id = b.get('id') ?? ''
function mostrar(p) {
  document.title = `Pedido ${p.numero} · Taverna da Impressão`
  const cancelar = h('button', { type: 'button', class: 'leve', onclick: async () => {
    if (cancelar.dataset.certeza !== '1') { cancelar.dataset.certeza = '1'; cancelar.textContent = 'Confirmar cancelamento'; cancelar.className = 'perigo'; return }
    cancelar.disabled = true
    avisar()
    try { mostrar(await api('POST', `pedidos/${p.id}/cancelar`, {})) } catch (e) { avisar(e); cancelar.disabled = false }
  } }, 'Cancelar pedido')
  $('pedido').className = ''
  $('pedido').replaceChildren(
    h('p', { class: 'trilha' }, h('a', { href: '/conta/' }, 'Minha conta')),
    h('h1', {}, b.get('novo') && p.status === 'recebido' ? `Pedido ${p.numero} registrado` : `Pedido ${p.numero}`),
    h('p', { role: 'status' }, 'Situação: ', h('strong', {}, SITUACAO[p.status]), '. O pagamento está desligado nesta fase: nada foi cobrado.'),
    h('h2', {}, 'Itens'),
    h('table', { class: 'empilha' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Peça'), h('th', { scope: 'col', class: 'num' }, 'Total'))),
      h('tbody', {}, p.itens.map((i) => h('tr', {}, h('td', {}, `${i.quantidade} × ${i.produto}, ${i.variacao}`, h('br'), h('span', { class: 'dica' }, `${i.sku} · ${reais(i.preco_centavos)} cada`)),
        h('td', { class: 'num' }, reais(i.preco_centavos * i.quantidade)))),
      h('tr', {}, h('th', { scope: 'row' }, 'Subtotal, sem entrega'), h('td', { class: 'num' }, h('strong', {}, reais(p.subtotal_centavos)))))),
    h('h2', {}, 'Andamento'),
    h('ol', { class: 'andamento' }, p.eventos.map((e) => h('li', {}, h('strong', {}, SITUACAO[e.status]), h('time', { datetime: e.criado_em }, data(e.criado_em)), e.nota && h('span', {}, e.nota)))),
    p.status === 'recebido' && cancelar || '')
}
async function abrir() {
  try { if (await exigirConta()) mostrar(await api('GET', `pedidos/${encodeURIComponent(id || '-')}`)) } catch (e) {
    $('pedido').className = ''
    $('pedido').replaceChildren(h('h1', {}, 'Pedido'), h('p', { class: 'recado erro', role: 'alert' }, texto(e)), e.status < 500 ? h('a', { class: 'botao', href: '/conta/' }, 'Ver meus pedidos') : tentarDeNovo(() => location.reload()))
  }
}
abrir()
