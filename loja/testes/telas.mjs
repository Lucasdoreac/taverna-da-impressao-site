// Usa a loja no navegador, do jeito que o cliente e a equipe usam.
// Partes: node testes/telas.mjs fluxos | visual; sem nada, as duas.
// NAVEGADOR=http://127.0.0.1:9222 usa um Chrome já aberto; sem isso, abre o Chrome instalado.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { LOJA, LEVE, SENHA, darPapel, estoque, novoEmail, sql } from './apoio.mjs'

const axe = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8')
const saida = process.env.SAIDA ?? new URL('../saida', import.meta.url).pathname
mkdirSync(saida, { recursive: true })
const nav = process.env.NAVEGADOR ? await chromium.connectOverCDP(process.env.NAVEGADOR) : await chromium.launch({ channel: 'chrome' })
const parte = process.argv[2]
const abertos = []
let certos = 0, falhas = 0

async function aparelho(op = {}) {
  const c = await nav.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR', reducedMotion: 'reduce', ...op })
  abertos.push(c)
  c.setDefaultTimeout(5000)
  const p = await c.newPage()
  p.erros = []; p.esperados = []
  p.on('pageerror', (e) => p.erros.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.erros.push(m.text()) })
  p.on('response', (r) => { if (r.status() >= 400 && !p.esperados.includes(r.status())) p.erros.push(`${r.status()} ${r.url()}`) })
  return p
}
async function passo(nome, fazer) {
  try { await fazer(); certos++; console.log(`ok     ${nome}`) } catch (e) { falhas++; console.log(`FALHA  ${nome}\n       ${String(e.message ?? e).split('\n').slice(0, 6).join('\n       ')}`) }
}
const pronto = (p) => p.waitForFunction(() => !document.querySelector('.espera, .carrega'))
async function conferir(p, nome) {
  await pronto(p)
  if (!(await p.evaluate(() => 'axe' in window))) await p.evaluate(axe)
  const r = await p.evaluate(() => axe.run(document, { resultTypes: ['violations'] }).then((x) => x.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).slice(0, 3).join(' | ')}`)))
  const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.deepEqual(r, [], `${nome}: axe`)
  assert.ok(sobra <= 0, `${nome}: passa ${sobra} px da tela`)
  assert.deepEqual(p.erros, [], `${nome}: erros`)
}
const foto = (p, nome) => p.screenshot({ path: `${saida}/${nome}.png`, fullPage: true })
async function criarConta(p, email, volta = '') {
  await p.goto(`${LOJA}/entrar/?criar=1${volta}`)
  await p.getByLabel('E-mail').fill(email)
  await p.getByLabel('Senha', { exact: true }).fill(SENHA)
  await p.getByRole('button', { name: 'Criar conta' }).click()
}

if (parte !== 'visual') {
const emailAna = novoEmail('tela-ana'), emailDona = novoEmail('tela-dona')
await sql(`update public.variacoes set preco_centavos = 4200, estoque = 4 where sku = 'EX-CUBO-VD'; update public.variacoes set estoque = 9 where sku = 'EX-MIMICO'`)
const ana = await aparelho()
await passo('busca com acento trocado, pelo cabeçalho, sem recarregar', async () => {
  await ana.goto(LOJA); await pronto(ana)
  await ana.getByLabel('Buscar peças').fill('dragao'); await ana.keyboard.press('Enter')
  await ana.getByText('1 peça para “dragao”').waitFor()
  assert.equal(await ana.locator('#lista .peca').count(), 1)
  assert.match(ana.url(), /q=dragao/)
})
await passo('categoria e filtros juntos, vazio explica, voltar desfaz', async () => {
  await ana.getByRole('link', { name: 'Limpar tudo' }).click(); await pronto(ana)
  await ana.getByRole('link', { name: /Cenário/ }).click(); await pronto(ana)
  await ana.getByLabel('Até').fill('25,00'); await ana.getByLabel('Só pronta entrega').check()
  await ana.getByRole('button', { name: 'Aplicar filtros' }).click()
  await ana.getByText('2 peças').waitFor()
  await ana.getByLabel('Até').fill('1'); await ana.getByRole('button', { name: 'Aplicar filtros' }).click()
  await ana.getByRole('heading', { name: /Nenhuma peça com esses filtros/ }).waitFor()
  await ana.goBack(); await ana.getByText('2 peças').waitFor()
  assert.equal(await ana.getByLabel('Até').inputValue(), '25,00')
  await ana.reload(); await ana.getByText('2 peças').waitFor()
})
await passo('ficha: variação sem estoque não vende, outra vende', async () => {
  await ana.goto(`${LOJA}/produto/?p=cubo-gelatinoso`)
  await ana.getByLabel(/Âmbar/).check()
  assert.ok(await ana.getByRole('button', { name: 'Sem estoque agora' }).isDisabled())
  await ana.getByLabel(/Verde/).check()
  await ana.getByText('EX-CUBO-VD').waitFor()
  await ana.getByLabel('Quantidade').fill('2'); await ana.getByRole('button', { name: 'Pôr no carrinho' }).click()
  await ana.getByText('2 no carrinho').waitFor()
})
await passo('carrinho de visitante sobrevive a fechar a página', async () => {
  const nova = await ana.context().newPage(); await nova.goto(`${LOJA}/carrinho/`)
  await nova.getByText('R$ 84,00').first().waitFor(); await nova.close()
  await ana.goto(`${LOJA}/carrinho/`); await pronto(ana)
  await ana.getByRole('button', { name: /Aumentar Cubo/ }).click(); await ana.locator('#subtotal', { hasText: '126,00' }).waitFor()
  await ana.getByRole('button', { name: /Diminuir Cubo/ }).click(); await ana.locator('#subtotal', { hasText: '84,00' }).waitFor()
})
await passo('cria conta no meio da compra e volta com o carrinho', async () => {
  await ana.getByRole('link', { name: 'Entrar para fechar' }).click(); await ana.waitForURL(/entrar/)
  // Clique antes de o script da página existir: o caminho de volta não pode se perder.
  await ana.goto(ana.url(), { waitUntil: 'commit' }); await ana.evaluate(() => { location.href = '?criar=1' })
  await ana.getByRole('heading', { name: 'Criar conta' }).waitFor()
  await ana.getByLabel('E-mail').fill(emailAna); await ana.getByLabel('Senha', { exact: true }).fill(SENHA)
  await ana.getByRole('button', { name: 'Criar conta' }).click()
  await ana.getByRole('button', { name: 'Confirmar pedido de R$ 84,00' }).waitFor()
  assert.equal(await ana.evaluate(() => document.cookie), '')
})
await passo('preço que muda no meio da compra pede nova confirmação', async () => {
  await sql(`update public.variacoes set preco_centavos = 5000 where sku = 'EX-CUBO-VD'`)
  ana.esperados = [409]
  await ana.getByRole('button', { name: /Confirmar pedido/ }).click()
  await ana.getByText('O preço mudou enquanto você comprava').waitFor()
  await ana.getByRole('button', { name: 'Confirmar pedido de R$ 100,00' }).waitFor()
  assert.equal(await sql(`select count(*) from public.pedidos p join auth.users u on u.id = user_id where email = '${emailAna}'`), '0')
  await sql(`update public.variacoes set preco_centavos = 4200 where sku = 'EX-CUBO-VD'`)
  await ana.reload()
})
await passo('resposta perdida: repetir cria um pedido só', async () => {
  const antes = await estoque('EX-CUBO-VD')
  // O pedido chega ao servidor, mas a resposta não volta.
  await ana.route('**/api/pedidos', async (r) => { await r.fetch(); await r.abort() }, { times: 1 })
  await ana.getByRole('button', { name: 'Confirmar pedido de R$ 84,00' }).click()
  await ana.getByText('Sem resposta da loja').waitFor()
  assert.equal(await estoque('EX-CUBO-VD'), antes - 2)
  await foto(ana, 'falha-1280')
  await ana.getByRole('button', { name: /Confirmar pedido/ }).click()
  await ana.getByRole('heading', { name: /registrado/ }).waitFor()
  assert.equal(await estoque('EX-CUBO-VD'), antes - 2)
})
let urlPedido
await passo('pedido continua lá ao reabrir em outro aparelho', async () => {
  urlPedido = ana.url().replace('&novo=1', '')
  const outro = await aparelho()
  outro.esperados = [401]
  await outro.goto(`${LOJA}/entrar/?volta=/conta/`)
  await outro.getByLabel('E-mail').fill(emailAna); await outro.getByLabel('Senha', { exact: true }).fill('senha-errada'); await outro.keyboard.press('Enter')
  await outro.getByText('E-mail ou senha não conferem').waitFor()
  await outro.getByLabel('Senha', { exact: true }).fill(SENHA); await outro.keyboard.press('Enter')
  await outro.getByRole('link', { name: /Pedido \d+/ }).click()
  await outro.getByText('2 × Cubo gelatinoso, Verde').waitFor()
})
const beto = await aparelho({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: !process.env.NAVEGADOR })
await passo('outra conta não abre o pedido nem o painel; volta falsa fica na loja', async () => {
  await criarConta(beto, novoEmail('tela-beto'), '&volta=//outro.exemplo/x'); await beto.waitForURL(`${LOJA}/conta/`)
  beto.esperados = [404]
  await beto.goto(urlPedido); await beto.getByText('Pedido não encontrado nesta conta').waitFor()
  await beto.goto(`${LOJA}/painel/`); await beto.getByText('só para quem trabalha na loja').waitFor()
})

const dona = await aparelho()
const nome = `Escudo de teste ${Date.now() % 1e6}`
await passo('painel: criar produto, variação e estoque muda a loja', async () => {
  await criarConta(dona, emailDona); await dona.waitForURL(`${LOJA}/conta/`); await darPapel(emailDona, 'admin')
  await dona.goto(`${LOJA}/painel/#produto?id=novo`)
  const dados = dona.getByRole('form', { name: 'Dados' })
  await dados.getByLabel('Nome').fill(nome); await dados.getByLabel('Nome').blur()
  await dados.getByLabel('Resumo').fill('<img src=x onerror=alert(1)> texto puro')
  await dados.getByLabel('Visível na loja').check(); await dados.getByRole('button', { name: 'Criar produto' }).click()
  await dona.getByText('Agora cadastre uma variação').waitFor()
  const v = dona.getByRole('form', { name: 'Nova variação' }), sku = `T-${Date.now()}`
  await v.getByLabel('SKU').fill(sku); await v.getByLabel('Nome').fill('Única'); await v.getByLabel('Preço').fill('abc')
  await v.getByRole('button', { name: 'Criar variação' }).click()
  assert.equal(await v.getByLabel('Preço').evaluate((c) => c.validity.customError), true)
  await v.getByLabel('Preço').fill('49,90'); await v.getByRole('button', { name: 'Criar variação' }).click()
  await dona.getByText('Variação criada').waitFor()
  const e = dona.getByRole('form', { name: `Estoque de ${sku}` })
  await e.getByLabel('Entrada ou saída').fill('4'); await e.getByLabel('Motivo').fill('primeiro lote'); await e.getByRole('button', { name: 'Registrar' }).dblclick()
  await dona.getByText(`Estoque de ${sku} atualizado`).waitFor()
  assert.equal(await estoque(sku), 4)
  await beto.goto(`${LOJA}/?q=${encodeURIComponent(nome)}`); await beto.getByText('R$ 49,90').waitFor()
  assert.equal(await beto.locator('#lista img[src="x"]').count(), 0)
})
await passo('painel: imagem enviada aparece na ficha', async () => {
  const f = dona.getByRole('form', { name: 'Enviar imagem' })
  await f.getByLabel('Arquivo').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await dona.screenshot({ clip: { x: 0, y: 0, width: 380, height: 312 } }) })
  await f.getByLabel('O que aparece').fill('Recorte da tela do painel'); await f.getByLabel('De onde veio').fill('Gerada no teste')
  await f.getByRole('button', { name: 'Enviar imagem' }).click(); await dona.getByText('Imagem enviada').waitFor()
  await beto.getByRole('link', { name: nome }).click()
  await beto.waitForFunction(() => document.querySelector('.ficha figure img')?.naturalWidth > 0)
  await beto.getByText('Gerada no teste').waitFor()
})
await passo('painel: pedido anda, cliente vê, cancelar devolve estoque', async () => {
  const antes = await estoque('EX-CUBO-VD')
  await dona.goto(`${LOJA}/painel/#pedidos`)
  const c = dona.getByRole('article').filter({ hasText: emailAna })
  await c.getByLabel('Recado').fill('Vai para a impressora amanhã.'); await c.getByRole('button', { name: /Pôr em produção/ }).click()
  await dona.getByText(/em produção\.$/).waitFor()
  await foto(dona, 'painel-pedidos-1280')
  await ana.goto(urlPedido); await ana.getByText('Vai para a impressora amanhã.').waitFor()
  await c.getByRole('button', { name: /Cancelar/ }).click(); await dona.keyboard.press('Escape')
  assert.equal(await estoque('EX-CUBO-VD'), antes)
  await c.getByRole('button', { name: /Cancelar/ }).click(); await dona.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click()
  await dona.getByText(/cancelado\.$/).waitFor(); assert.equal(await estoque('EX-CUBO-VD'), antes + 2)
})
await passo('painel: ocultar e excluir tira da loja', async () => {
  await dona.goto(`${LOJA}/painel/#produtos`); await dona.getByRole('link', { name: nome }).click()
  await dona.getByLabel('Visível na loja').uncheck(); await dona.getByRole('button', { name: 'Salvar dados' }).click(); await dona.getByText('Dados salvos').waitFor()
  beto.esperados = [404]; await beto.reload(); await beto.getByRole('heading', { name: 'Peça não encontrada' }).waitFor()
  await dona.getByRole('button', { name: 'Excluir produto' }).click(); await dona.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click()
  await dona.getByText('Produto excluído').waitFor(); assert.equal(await dona.getByRole('link', { name: nome }).count(), 0)
})
if (LEVE) await passo('banco fora do ar: avisa, guarda o carrinho e volta', async () => {
  const p = await aparelho(); p.esperados = [503]
  await p.goto(`${LOJA}/produto/?p=mimico`); await p.getByRole('button', { name: 'Pôr no carrinho' }).click(); await p.getByText('1 no carrinho').waitFor()
  await fetch('http://127.0.0.1:54389/fora?v=1')
  try { await p.goto(`${LOJA}/carrinho/`); await p.getByText('sem contato com o estoque').waitFor() } finally { await fetch('http://127.0.0.1:54389/fora?v=0') }
  await p.getByRole('button', { name: 'Tentar de novo' }).click(); await p.locator('#subtotal', { hasText: '28,00' }).waitFor()
})
await passo('compra só com teclado', async () => {
  const p = await aparelho(); await p.goto(`${LOJA}/produto/?p=mimico`); await pronto(p)
  for (let i = 0; i < 30; i++) { await p.keyboard.press('Tab'); if (await p.evaluate(() => document.activeElement.textContent === 'Pôr no carrinho')) break }
  assert.notEqual(await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none')
  await p.keyboard.press('Enter'); await p.getByText('1 no carrinho').waitFor()
})

}
if (parte !== 'fluxos') {
// Todas as páginas, nos dois tamanhos e nos dois temas, com carrinho e conta de verdade.
const vista = await aparelho(), emailVista = novoEmail('tela-vista')
await criarConta(vista, emailVista); await vista.waitForURL(`${LOJA}/conta/`); await darPapel(emailVista, 'admin')
await vista.goto(`${LOJA}/produto/?p=bau-de-tesouro`); await vista.getByRole('button', { name: 'Pôr no carrinho' }).click(); await vista.getByText('1 no carrinho').waitFor()
await vista.goto(`${LOJA}/carrinho/`); await vista.getByRole('button', { name: /Confirmar pedido/ }).click(); await vista.getByRole('heading', { name: /registrado/ }).waitFor()
const urlVista = vista.url()
const estadoDona = await vista.context().storageState()
await Promise.all([1280, 390].flatMap((w) => ['light', 'dark'].map(async (tema) => {
  const p = await aparelho({ viewport: { width: w, height: w < 600 ? 844 : 900 }, colorScheme: tema, storageState: estadoDona })
  await p.goto(`${LOJA}/produto/?p=ovo-de-dragao`); await p.getByRole('button', { name: 'Pôr no carrinho' }).click(); await p.getByText('no carrinho.').waitFor()
  for (const [n, url] of [['loja', '/'], ['vazio', '/?q=nadadisso'], ['ficha', '/produto/?p=ovo-de-dragao'], ['carrinho', '/carrinho/'], ['entrar', '/entrar/'], ['conta', '/conta/'],
    ['painel-pedidos', '/painel/#pedidos'], ['painel-produtos', '/painel/#produtos'], ['painel-produto', '/painel/#produto?id=1'], ['painel-categorias', '/painel/#categorias'], ['painel-loja', '/painel/#loja'], ['404', '/nada']])
    await passo(`${n} ${w} ${tema}: axe, largura e console`, async () => {
      if (n === '404') p.esperados = [404]
      await p.goto('about:blank'); await p.goto(LOJA + url); await p.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
      assert.equal(await p.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), tema === 'dark', 'tema não aplicado')
      await conferir(p, n)
      if (n === 'loja') { await p.evaluate(async () => { for (const i of document.images) i.loading = 'eager'; await Promise.all([...document.images].map((i) => i.decode())) }) }
      await foto(p, `${n}-${w}-${tema}`)
    })
})))
await passo('pedido nos dois tamanhos: axe, largura e console', async () => {
  for (const w of [1280, 390]) { await vista.setViewportSize({ width: w, height: 844 }); await vista.goto(urlVista); await conferir(vista, `pedido ${w}`); await foto(vista, `pedido-${w}`) }
})
}
for (const c of abertos) await c.close()
if (!process.env.NAVEGADOR) await nav.close()
console.log(`${certos} ok, ${falhas} falhas; imagens em ${saida}`)
process.exit(falhas ? 1 : 0)
