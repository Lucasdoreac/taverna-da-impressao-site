import { $, h, api, reais, data, imagem, avisar, exigirConta, lerPreco, SITUACAO } from './base.js'

const alvo = $('painel')
let papel, loja
const admin = () => papel === 'admin'
const feito = (t) => { $('feito').textContent = t }
const PROXIMO = { recebido: ['em_producao', 'cancelado'], em_producao: ['pronto', 'cancelado'], pronto: ['entregue', 'cancelado'], entregue: [], cancelado: [] }
const VERBO = { em_producao: 'Pôr em produção', pronto: 'Marcar como pronto', entregue: 'Marcar como entregue', cancelado: 'Cancelar e devolver estoque' }

function confirmar(pergunta) {
  const d = $('confirmar')
  $('confirmar-texto').textContent = pergunta
  d.returnValue = ''
  d.showModal()
  return new Promise((r) => d.addEventListener('close', () => r(d.returnValue === 'sim'), { once: true }))
}
// Trava o botão enquanto envia, mostra o erro ou o que foi feito e redesenha a tela.
const fazer = (acao, dito, depois = abrir) => async (e) => {
  e.preventDefault()
  const botao = e.submitter ?? e.currentTarget
  avisar(); feito('')
  botao.disabled = true
  try { const r = await acao(e.currentTarget ?? botao); if (r === false) return; await depois(r); feito(dito) } catch (x) { avisar(x) } finally { botao.disabled = false }
}
let serie = 0
function campo(rotulo, nome, valor = '', extra = {}) {
  const id = `c${++serie}`, { largo, opcoes, area, dica, ...resto } = extra
  const c = opcoes ? h('select', { id, name: nome, ...resto }, opcoes.map(([v, t]) => h('option', { value: String(v), selected: String(v) === String(valor) }, t)))
    : area ? h('textarea', { id, name: nome, ...resto }, valor) : h('input', { id, name: nome, value: String(valor), ...resto })
  return h('div', { class: largo ? 'largo' : null }, h('label', { for: id }, rotulo), dica && h('p', { class: 'dica' }, dica), c)
}
function marcar(rotulo, nome, ligado) {
  const id = `c${++serie}`
  return h('p', { class: 'marcar' }, h('input', { id, name: nome, type: 'checkbox', checked: ligado }), h('label', { for: id }, rotulo))
}
const lerForm = (f) => Object.fromEntries([...f.elements].filter((c) => c.name).map((c) => [c.name, c.type === 'checkbox' ? c.checked : c.value.trim()]))
const emSlug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const SLUG = { pattern: '[a-z0-9]+(-[a-z0-9]+)*', title: 'Letras minúsculas sem acento, números e hífen', autocapitalize: 'none', spellcheck: 'false' }

async function pedidos(b) {
  const status = b.get('status') ?? '', pagina = Number(b.get('pagina')) || 1
  const d = await api('GET', `painel/pedidos?status=${status}&pagina=${pagina}`), ultima = Math.max(1, Math.ceil(d.total / 20))
  const url = (s, p) => `#pedidos?${new URLSearchParams({ ...(s && { status: s }), ...(p > 1 && { pagina: p }) })}`
  return [h('h2', {}, 'Pedidos'),
    h('nav', { class: 'categorias', 'aria-label': 'Situação' }, [['', 'Todos'], ...Object.entries(SITUACAO)].map(([s, t]) => h('a', { href: url(s), 'aria-current': s === status ? 'true' : null }, t))),
    ...(d.pedidos.length ? d.pedidos.map((p) => {
      const nota = campo('Recado para o cliente (opcional)', 'nota', '', { maxlength: '300' })
      return h('article', { class: 'cartao pedido-painel' },
        h('header', {}, h('h3', {}, `Pedido ${p.numero}`), h('p', { class: 'situacao' }, SITUACAO[p.status]), h('p', {}, reais(p.subtotal_centavos))),
        h('p', {}, `${p.email} · ${data(p.criado_em)}`),
        h('ul', {}, p.itens.map((i) => h('li', {}, `${i.quantidade} × ${i.produto}, ${i.variacao} (${i.sku})`))),
        PROXIMO[p.status].length > 0 && [nota, h('div', { class: 'acoes' }, PROXIMO[p.status].map((s) => h('button', { type: 'button', class: s === 'cancelado' ? 'leve' : null, 'aria-label': `${VERBO[s]}: pedido ${p.numero}`, onclick: fazer(async () => {
          if (s === 'cancelado' && !(await confirmar(`Cancelar o pedido ${p.numero}? As peças voltam ao estoque e não dá para desfazer.`))) return false
          await api('POST', `painel/pedidos/${p.id}/status`, { status: s, nota: nota.querySelector('input').value })
        }, `Pedido ${p.numero}: ${SITUACAO[s].toLowerCase()}.`) }, VERBO[s])))])
    }) : [h('p', {}, status ? 'Nenhum pedido nessa situação.' : 'Nenhum pedido ainda.')]),
    ultima > 1 && h('nav', { class: 'paginas', 'aria-label': 'Páginas de pedidos' }, pagina > 1 && h('a', { href: url(status, pagina - 1) }, 'Anterior'), `Página ${pagina} de ${ultima}`, pagina < ultima && h('a', { href: url(status, pagina + 1) }, 'Próxima'))]
}

async function produtos() {
  const lista = await api('GET', 'painel/produtos')
  return [h('h2', {}, 'Produtos'), admin() && h('div', { class: 'acoes' }, h('a', { class: 'botao', href: '#produto?id=novo' }, 'Novo produto')),
    h('table', { class: 'empilha' }, h('thead', {}, h('tr', {}, ['Produto', 'Categoria', 'Na loja'].map((t) => h('th', { scope: 'col' }, t)), h('th', { scope: 'col', class: 'num' }, 'Estoque'))),
      h('tbody', {}, lista.map((p) => h('tr', {}, h('td', {}, h('a', { href: `#produto?id=${p.id}` }, p.nome)), h('td', {}, p.categoria.nome),
        h('td', {}, !p.ativo ? 'Oculto' : p.variacoes.some((v) => v.ativa) ? 'Visível' : 'Falta variação'), h('td', { class: 'num' }, String(p.variacoes.reduce((s, v) => s + v.estoque, 0)))))))]
}

async function produto(b) {
  const novo = b.get('id') === 'novo'
  const [lista, categorias] = await Promise.all([novo ? [] : api('GET', 'painel/produtos'), api('GET', 'painel/categorias')])
  const p = novo ? { nome: '', slug: '', resumo: '', descricao: '', material: '', escala: '', etiquetas: [], ativo: false, variacoes: [], imagens: [] } : lista.find((x) => String(x.id) === b.get('id'))
  if (!p) return [h('h2', {}, 'Produto não encontrado'), h('a', { href: '#produtos' }, 'Voltar aos produtos')]
  const form = h('form', { class: 'cartao', 'aria-labelledby': 'dados', onsubmit: fazer(async (f) => {
    const d = lerForm(f)
    d.categoria_id = Number(d.categoria_id)
    d.etiquetas = d.etiquetas.split(',').map((t) => t.trim()).filter(Boolean)
    return api(novo ? 'POST' : 'PATCH', `painel/produtos${novo ? '' : `/${p.id}`}`, d)
  }, novo ? 'Produto criado. Agora cadastre uma variação com preço.' : 'Dados salvos.', (r) => { if (!novo) return abrir(); history.replaceState(null, '', `#produto?id=${r.id}`); return abrir() }) },
  h('h3', { id: 'dados' }, 'Dados'),
  h('fieldset', { disabled: !admin() }, h('legend', { class: 'oculto' }, 'Dados do produto'), h('div', { class: 'campos' },
    campo('Nome', 'nome', p.nome, { required: true, minlength: '2', maxlength: '90' }), campo('Endereço na loja', 'slug', p.slug, { required: true, maxlength: '80', ...SLUG }),
    campo('Categoria', 'categoria_id', p.categoria_id, { opcoes: categorias.map((c) => [c.id, c.nome]) }), campo('Material', 'material', p.material, { maxlength: '40' }), campo('Escala', 'escala', p.escala, { maxlength: '40' }),
    campo('Palavras de busca', 'etiquetas', p.etiquetas.join(', '), { dica: 'Separe com vírgula, até 12.' }),
    campo('Resumo', 'resumo', p.resumo, { largo: true, maxlength: '180' }), campo('Descrição', 'descricao', p.descricao, { largo: true, area: true, maxlength: '4000' }),
    marcar('Visível na loja', 'ativo', p.ativo)), admin() && h('div', { class: 'acoes' }, h('button', { type: 'submit' }, novo ? 'Criar produto' : 'Salvar dados'),
    !novo && h('button', { type: 'button', class: 'leve', onclick: fazer(async () => {
      if (!(await confirmar(`Excluir “${p.nome}” e suas variações? Não dá para desfazer.`))) return false
      await api('DELETE', `painel/produtos/${p.id}`)
    }, 'Produto excluído.', () => { history.replaceState(null, '', '#produtos'); return abrir() }) }, 'Excluir produto'))))
  if (novo) form.elements.nome.addEventListener('change', (e) => { form.elements.slug.value ||= emSlug(e.target.value) })

  const variacao = (v) => {
    const nv = !v
    v ??= { sku: '', nome: '', preco_centavos: null, ativa: true, estoque: 0 }
    return h('div', { class: 'cartao' }, h('form', { 'aria-label': nv ? 'Nova variação' : `Variação ${v.sku}`, onsubmit: fazer(async (f) => {
      const d = lerForm(f), preco_centavos = lerPreco(d.preco)
      f.elements.preco.setCustomValidity(preco_centavos ? '' : 'Digite um preço como 25 ou 25,50.')
      if (!f.reportValidity()) return false
      await api(nv ? 'POST' : 'PATCH', nv ? `painel/produtos/${p.id}/variacoes` : `painel/variacoes/${v.id}`, { sku: d.sku.toUpperCase(), nome: d.nome, preco_centavos, ativa: d.ativa })
    }, nv ? 'Variação criada. Registre a entrada de estoque.' : 'Variação salva.'), oninput: (e) => e.target.setCustomValidity('') },
    h('h3', {}, nv ? 'Nova variação' : v.nome),
    h('fieldset', { disabled: !admin() }, h('legend', { class: 'oculto' }, 'Dados da variação'), h('div', { class: 'campos' }, campo('SKU', 'sku', v.sku, { required: true, maxlength: '40', pattern: '[A-Za-z0-9]+(-[A-Za-z0-9]+)*', title: 'Letras, números e hífen', spellcheck: 'false' }), campo('Nome', 'nome', v.nome, { required: true, maxlength: '60' }),
      campo('Preço em reais', 'preco', v.preco_centavos ? (v.preco_centavos / 100).toFixed(2).replace('.', ',') : '', { required: true, inputmode: 'decimal', maxlength: '12' }), marcar('À venda', 'ativa', v.ativa)),
    admin() && h('div', { class: 'acoes' }, h('button', { type: 'submit' }, nv ? 'Criar variação' : 'Salvar variação'),
      !nv && h('button', { type: 'button', class: 'leve', onclick: fazer(async () => { if (!(await confirmar(`Excluir a variação ${v.sku}?`))) return false; await api('DELETE', `painel/variacoes/${v.id}`) }, 'Variação excluída.') }, 'Excluir variação')))),
    !nv && estoque(v))
  }
  const estoque = (v) => {
    // A chave nasce com o formulário: clicar duas vezes registra um ajuste só.
    const chave = crypto.randomUUID()
    return h('form', { 'aria-label': `Estoque de ${v.sku}`, onsubmit: fazer(async (f) => {
      const d = lerForm(f)
      await api('POST', `painel/variacoes/${v.id}/estoque`, { delta: Number(d.delta), motivo: d.motivo }, { 'idempotency-key': chave })
    }, `Estoque de ${v.sku} atualizado.`) }, h('p', {}, 'Em estoque: ', h('strong', {}, String(v.estoque))),
    h('div', { class: 'campos' }, campo('Entrada ou saída', 'delta', '', { type: 'number', step: '1', required: true, dica: 'Use −2 para tirar duas.' }), campo('Motivo', 'motivo', '', { required: true, minlength: '3', maxlength: '200' }),
      h('button', { type: 'submit', class: 'leve' }, 'Registrar no estoque')))
  }
  const fotos = () => [h('h2', {}, 'Imagens'), h('ul', { class: 'fotos' }, p.imagens.map((i) => h('li', {}, h('div', { class: 'moldura' }, h('img', { src: imagem(i.caminho), alt: i.alt, width: '380', height: '312' })), i.origem,
    admin() && h('button', { type: 'button', class: 'leve', 'aria-label': `Excluir imagem: ${i.alt}`, onclick: fazer(async () => { if (!(await confirmar('Excluir esta imagem?'))) return false; await api('DELETE', `painel/imagens/${i.id}`) }, 'Imagem excluída.') }, 'Excluir')))),
  admin() && h('form', { class: 'cartao', 'aria-labelledby': 'nova-imagem', onsubmit: fazer(async (f) => {
    const a = f.elements.arquivo.files[0], d = lerForm(f)
    await api('POST', `painel/produtos/${p.id}/imagens?${new URLSearchParams({ alt: d.alt, origem: d.origem })}`, a.slice(0, a.size, 'application/octet-stream'))
  }, 'Imagem enviada.') }, h('h3', { id: 'nova-imagem' }, 'Enviar imagem'), h('div', { class: 'campos' },
    campo('Arquivo', 'arquivo', '', { type: 'file', accept: 'image/jpeg,image/png,image/webp', required: true, dica: 'JPG, PNG ou WebP, até 2 MB.' }),
    campo('O que aparece na imagem', 'alt', '', { required: true, minlength: '3', maxlength: '200' }), campo('De onde veio e quem autorizou', 'origem', '', { required: true, minlength: '3', maxlength: '200', dica: 'Aparece como legenda.' })),
  h('div', { class: 'acoes' }, h('button', { type: 'submit' }, 'Enviar imagem')))]
  return [h('p', { class: 'trilha' }, h('a', { href: '#produtos' }, 'Produtos')), h('h2', {}, novo ? 'Novo produto' : p.nome),
    !admin() && h('p', { class: 'recado' }, 'Sua conta é da equipe: você registra estoque. Mudar dados e preço é com o admin.'),
    form, !novo && [h('h2', {}, 'Variações e estoque'), ...p.variacoes.map(variacao), admin() && variacao(), ...fotos()]].flat()
}

async function categorias() {
  const lista = await api('GET', 'painel/categorias')
  const uma = (c) => h('form', { class: 'cartao', 'aria-label': c ? `Categoria ${c.nome}` : 'Nova categoria', onsubmit: fazer(async (f) => {
    const d = lerForm(f)
    await api(c ? 'PATCH' : 'POST', `painel/categorias${c ? `/${c.id}` : ''}`, { ...d, slug: d.slug || emSlug(d.nome), ordem: Number(d.ordem) || 0 })
  }, c ? 'Categoria salva.' : 'Categoria criada.') }, h('h3', {}, c?.nome ?? 'Nova categoria'),
  h('fieldset', { disabled: !admin() }, h('legend', { class: 'oculto' }, 'Dados da categoria'), h('div', { class: 'campos' }, campo('Nome', 'nome', c?.nome, { required: true, minlength: '2', maxlength: '60' }), campo('Endereço na loja', 'slug', c?.slug, { maxlength: '60', ...SLUG }),
    campo('Ordem', 'ordem', c?.ordem ?? lista.length + 1, { type: 'number', min: '0', max: '999' }), marcar('Visível na loja', 'ativa', c?.ativa ?? true)),
  h('div', { class: 'acoes' }, h('button', { type: 'submit' }, c ? 'Salvar categoria' : 'Criar categoria'),
    c && h('button', { type: 'button', class: 'leve', onclick: fazer(async () => { if (!(await confirmar(`Excluir a categoria “${c.nome}”?`))) return false; await api('DELETE', `painel/categorias/${c.id}`) }, 'Categoria excluída.') }, 'Excluir categoria'))))
  return [h('h2', {}, 'Categorias'), !admin() && h('p', { class: 'recado' }, 'Só o admin muda categorias.'), ...lista.map(uma), admin() && uma()]
}

async function ajustes() {
  return [h('h2', {}, 'Loja'), !admin() && h('p', { class: 'recado' }, 'Só o admin muda a loja.'),
    admin() && h('form', { class: 'cartao', 'aria-labelledby': 'aberta', onsubmit: fazer(async (f) => { loja = await api('PATCH', 'painel/loja', lerForm(f)) }, 'Loja atualizada.') },
      h('h3', { id: 'aberta' }, 'Receber pedidos'), marcar('A loja aceita pedidos novos', 'aceita_pedidos', loja.aceita_pedidos), h('p', { class: 'dica' }, 'O pagamento está desligado e não pode ser ligado por aqui.'),
      h('div', { class: 'acoes' }, h('button', { type: 'submit' }, 'Salvar'))),
    admin() && h('form', { class: 'cartao', 'aria-labelledby': 'papeis', onsubmit: fazer(async (f) => api('POST', 'painel/papeis', lerForm(f)), 'Permissão atualizada.') },
      h('h3', { id: 'papeis' }, 'Quem trabalha na loja'), h('div', { class: 'campos' }, campo('E-mail da conta', 'email', '', { type: 'email', required: true, autocomplete: 'off', dica: 'A pessoa precisa ter criado a conta antes.' }),
        campo('Permissão', 'papel', 'equipe', { opcoes: [['equipe', 'Equipe: pedidos e estoque'], ['admin', 'Admin: tudo'], ['cliente', 'Tirar permissão']] })),
      h('div', { class: 'acoes' }, h('button', { type: 'submit' }, 'Salvar permissão')))]
}

const TELAS = { pedidos: ['Pedidos', pedidos], produtos: ['Produtos', produtos], categorias: ['Categorias', categorias], loja: ['Loja', ajustes], produto: [null, produto] }
let vez = 0
async function abrir() {
  const minha = ++vez, [nome, busca] = location.hash.slice(1).split('?'), tela = TELAS[nome] ? nome : 'pedidos'
  $('abas').replaceChildren(...Object.entries(TELAS).filter(([, [t]]) => t).map(([k, [t]]) => h('a', { href: `#${k}`, 'aria-current': k === tela || (tela === 'produto' && k === 'produtos') ? 'page' : null }, t)))
  const conteudo = await TELAS[tela][1](new URLSearchParams(busca))
  if (minha !== vez) return
  alvo.className = ''
  alvo.replaceChildren(...conteudo.flat().filter(Boolean))
}
const abrirOuAvisar = () => abrir().catch((e) => { avisar(e); alvo.replaceChildren(h('button', { type: 'button', class: 'leve', onclick: () => location.reload() }, 'Tentar de novo')) })
addEventListener('hashchange', async () => {
  avisar(); feito('')
  await abrirOuAvisar()
  const t = alvo.querySelector('h2')
  if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); scrollTo(0, 0) }
})
try {
  const conta = await exigirConta()
  if (conta) {
    papel = conta.papel
    if (papel) { loja = (await api('GET', 'sessao')).loja; await abrirOuAvisar() } else { alvo.className = ''; alvo.replaceChildren(h('p', { class: 'recado' }, 'Esta parte é só para quem trabalha na loja.')) }
  }
} catch (e) { avisar(e); alvo.replaceChildren() }
