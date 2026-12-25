// Passa pela loja (Worker) como o navegador passaria.
import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import { LOJA, LEVE, BANCO, CHAVE, navegador, sql, uuid, variacao, estoque, SENHA, contaNoBanco } from './apoio.mjs'

const ana = navegador(), beto = navegador(), admin = navegador(), equipe = navegador(), visita = navegador()
let bau, emailAna
before(async () => {
  emailAna = await ana.conta('api-ana'); await beto.conta('api-beto')
  await admin.conta('api-admin', 'admin'); await equipe.conta('api-equipe', 'equipe')
  bau = await variacao('EX-BAU-1')
  await sql(`update public.variacoes set estoque = 30 where id = ${bau}`)
})
const pedido = (quem, corpo, chave = uuid()) => quem.ir('POST', '/api/pedidos', corpo, { 'idempotency-key': chave })

test('catálogo, ficha e página inexistente', async () => {
  const r = await visita.ir('GET', '/api/catalogo?q=drag%C3%A3o')
  assert.equal(r.d.produtos[0].slug, 'ovo-de-dragao')
  const f = await visita.ir('GET', '/api/produtos/ovo-de-dragao')
  assert.deepEqual(f.d.variacoes.map((v) => v.sku), ['EX-OVO-P', 'EX-OVO-G'])
  assert.equal((await visita.ir('GET', '/api/produtos/nada')).status, 404)
  assert.equal((await visita.ir('GET', '/api/nada')).status, 404)
  assert.equal((await visita.ir('DELETE', '/api/catalogo')).status, 405)
  assert.equal((await fetch(`${LOJA}/pagina-que-nao-existe`)).status, 404)
})

test('cookies de login são fechados para script e o corpo não traz token', async () => {
  const n = navegador()
  const r = await n.ir('POST', '/api/entrar', { email: emailAna, senha: SENHA })
  assert.equal(r.status, 200)
  for (const c of r.h.getSetCookie()) assert.match(c, /^__Host-.*Path=\/; Secure; HttpOnly; SameSite=Lax/)
  assert.doesNotMatch(JSON.stringify(r.d), /eyJ|token/)
  assert.equal((await n.ir('POST', '/api/sair', {})).status, 200)
  assert.equal((await n.ir('GET', '/api/pedidos')).status, 401)
})

test('senha errada e conta inexistente respondem igual', async () => {
  const a = await visita.ir('POST', '/api/entrar', { email: emailAna, senha: 'errada-errada' })
  const b = await visita.ir('POST', '/api/entrar', { email: 'ninguem@exemplo.test', senha: 'errada-errada' })
  assert.equal(a.status, 401); assert.deepEqual(a.d, b.d)
})

test('pedido vindo de outro site é recusado', async () => {
  const r = await fetch(`${LOJA}/api/pedidos`, { method: 'POST', headers: { origin: 'https://outro.exemplo', 'content-type': 'application/json', cookie: [...ana.potes].map(([k, v]) => `${k}=${v}`).join('; ') }, body: '{}' })
  assert.equal(r.status, 403); assert.equal((await r.json()).erro, 'ORIGEM_INVALIDA')
  assert.equal((await fetch(`${LOJA}/api/sair`, { method: 'POST' })).status, 403)
  assert.equal((await ana.ir('POST', '/api/cotar', undefined, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await ana.ir('POST', '/api/cotar', { itens: 'x'.repeat(40000) })).status, 413)
})

test('carrinho da conta: troca, junta sem somar duas vezes e volta em outro aparelho', async () => {
  const itens = [{ variacao_id: bau, quantidade: 2 }]
  await ana.ir('PUT', '/api/carrinho', { itens })
  for (let i = 0; i < 2; i++) await ana.ir('PUT', '/api/carrinho', { itens: [{ variacao_id: bau, quantidade: 5 }], juntar: true })
  const outro = navegador(); await outro.ir('POST', '/api/entrar', { email: emailAna, senha: SENHA })
  assert.deepEqual((await outro.ir('GET', '/api/carrinho')).d, [{ variacao_id: bau, quantidade: 5 }])
  assert.deepEqual((await beto.ir('GET', '/api/carrinho')).d, [])
})

test('compra pela loja: preço adulterado, repetição e isolamento', async () => {
  const antes = await estoque('EX-BAU-1'), chave = uuid()
  const falso = await pedido(ana, { itens: [{ variacao_id: bau, quantidade: 1, preco_centavos: 1 }], total_esperado: 1 })
  assert.equal(falso.d.erro, 'PRECO_MUDOU'); assert.equal(falso.d.detalhe.subtotal_centavos, 900)
  const corpo = { itens: [{ variacao_id: bau, quantidade: 1 }], total_esperado: 900 }
  const r = await Promise.all([1, 2, 3].map(() => pedido(ana, corpo, chave)))
  assert.equal(new Set(r.map((x) => x.d.id)).size, 1)
  assert.equal(await estoque('EX-BAU-1'), antes - 1)
  assert.equal((await pedido(ana, corpo, 'x')).status, 400)
  assert.equal((await pedido(visita, corpo)).status, 401)
  const id = r[0].d.id
  assert.equal(r[0].d.pagamento, 'desativado')
  assert.equal((await ana.ir('GET', `/api/pedidos/${id}`)).status, 200)
  assert.equal((await beto.ir('GET', `/api/pedidos/${id}`)).status, 404)
  assert.equal((await beto.ir('POST', `/api/pedidos/${id}/cancelar`, {})).status, 404)
  assert.ok(!(await beto.ir('GET', '/api/pedidos')).d.some((p) => p.id === id))
  // A lista da conta mostra só os próprios pedidos, mesmo para quem é da equipe.
  assert.deepEqual((await equipe.ir('GET', '/api/pedidos')).d, [])
})

test('painel: cliente barrado, equipe opera, admin muda o catálogo', async () => {
  for (const [m, c] of [['GET', '/api/painel/produtos'], ['GET', '/api/painel/pedidos'], ['POST', '/api/painel/produtos'], ['POST', '/api/painel/papeis']]) {
    assert.equal((await visita.ir(m, c, m === 'GET' ? undefined : {})).status, 401)
    assert.equal((await ana.ir(m, c, m === 'GET' ? undefined : {})).status, 403)
  }
  const cat = (await admin.ir('GET', '/api/painel/categorias')).d[2].id, slug = `teste-${uuid().slice(0, 8)}`
  const novo = { categoria_id: cat, slug, nome: 'Escudo do mestre', ativo: true }
  assert.equal((await equipe.ir('POST', '/api/painel/produtos', novo)).status, 403)
  const p = (await admin.ir('POST', '/api/painel/produtos', novo)).d
  assert.equal((await visita.ir('GET', `/api/produtos/${slug}`)).status, 404, 'sem variação não aparece')
  const v = (await admin.ir('POST', `/api/painel/produtos/${p.id}/variacoes`, { sku: slug.toUpperCase(), nome: 'Única', preco_centavos: 5000, estoque: 99 })).d
  assert.equal(v.estoque, 0, 'estoque não entra pelo cadastro')
  const chave = uuid()
  for (let i = 0; i < 2; i++) assert.equal((await equipe.ir('POST', `/api/painel/variacoes/${v.id}/estoque`, { delta: 3, motivo: 'primeiro lote' }, { 'idempotency-key': chave })).d.estoque, 3)
  assert.equal((await visita.ir('GET', `/api/catalogo?q=${slug}`)).d.total, 1)
  assert.equal((await equipe.ir('PATCH', `/api/painel/variacoes/${v.id}`, { preco_centavos: 1 })).status, 403)
  await admin.ir('PATCH', `/api/painel/variacoes/${v.id}`, { preco_centavos: 4500 })
  assert.equal((await visita.ir('GET', `/api/produtos/${slug}`)).d.variacoes[0].preco_centavos, 4500)
  assert.equal((await admin.ir('POST', '/api/painel/produtos', novo)).d.erro, 'JA_EXISTE')
  await admin.ir('PATCH', `/api/painel/produtos/${p.id}`, { ativo: false })
  assert.equal((await visita.ir('GET', `/api/produtos/${slug}`)).status, 404)
  assert.equal((await admin.ir('DELETE', `/api/painel/produtos/${p.id}`)).status, 200)
  assert.equal((await admin.ir('DELETE', `/api/painel/produtos/${p.id}`)).status, 404)
})

test('imagem: só admin, tipo real, tamanho e origem', async () => {
  const id = (await admin.ir('GET', '/api/painel/produtos')).d.find((p) => p.slug === 'golem-de-pedra').id
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const alvo = `/api/painel/produtos/${id}/imagens?alt=Foto+de+teste&origem=Gerada+no+teste`
  assert.equal((await equipe.ir('POST', alvo, png)).status, 403)
  assert.equal((await admin.ir('POST', `/api/painel/produtos/${id}/imagens?alt=Foto`, png)).d.erro, 'IMAGEM_SEM_ORIGEM')
  assert.equal((await admin.ir('POST', alvo, Buffer.from('<svg onload=alert(1)>'), { 'content-type': 'image/png' })).d.erro, 'IMAGEM_INVALIDA')
  assert.equal((await admin.ir('POST', alvo, Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)]))).status, 413)
  const i = await admin.ir('POST', alvo, png)
  assert.equal(i.status, 200, JSON.stringify(i.d))
  const url = `/api/imagens/${i.d.caminho.slice(6)}`
  const r = await fetch(LOJA + url)
  assert.equal(r.headers.get('content-type'), 'image/png'); assert.deepEqual(Buffer.from(await r.arrayBuffer()), png)
  assert.equal((await visita.ir('GET', '/api/produtos/golem-de-pedra')).d.imagens[0].id, i.d.id)
  assert.equal((await admin.ir('DELETE', `/api/painel/imagens/${i.d.id}`)).status, 200)
  // Direto no Storage, sem a loja: cliente não envia.
  const c = await contaNoBanco('arquivo')
  const direto = await fetch(`${BANCO}/storage/v1/object/produtos/envio/${uuid()}.png`, { method: 'POST', headers: { apikey: CHAVE, authorization: `Bearer ${c.token}`, 'content-type': 'image/png' }, body: png })
  assert.ok(direto.status >= 400)
})

test('login vencido se renova sozinho; login falso não entra', async () => {
  ana.potes.delete('__Host-acesso')
  assert.equal((await ana.ir('GET', '/api/pedidos')).status, 200)
  assert.ok(ana.potes.get('__Host-acesso'))
  const falso = navegador()
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  falso.potes.set('__Host-acesso', `${b({ alg: 'HS256' })}.${b({ sub: uuid(), role: 'service_role', exp: 9999999999 })}.x`)
  assert.equal((await falso.ir('GET', '/api/painel/pedidos')).status, 401)
  assert.equal((await falso.ir('GET', '/api/sessao')).d.conta, null)
})

test('muitas senhas erradas seguidas são freadas', async () => {
  const n = navegador(), s = []
  for (let i = 0; i < 14; i++) s.push((await n.ir('POST', '/api/entrar', { email: 'freio@exemplo.test', senha: 'errada-errada' })).status)
  assert.ok(s.includes(429), s.join())
})

test('banco fora do ar: aviso claro, e repetir com a mesma chave conclui', { skip: !LEVE && 'queda simulada só no ambiente leve' }, async () => {
  const cair = (v) => fetch(`http://127.0.0.1:54389/fora?v=${v}`)
  const chave = uuid(), corpo = { itens: [{ variacao_id: bau, quantidade: 1 }], total_esperado: 900 }, antes = await estoque('EX-BAU-1')
  await cair(1)
  try {
    const r = await pedido(ana, corpo, chave)
    assert.equal(r.status, 503); assert.match(r.d.mensagem, /carrinho continua guardado/)
    assert.equal((await visita.ir('GET', '/api/catalogo')).d.erro, 'BANCO_FORA')
  } finally { await cair(0) }
  assert.equal((await pedido(ana, corpo, chave)).status, 200)
  assert.equal((await pedido(ana, corpo, chave)).status, 200)
  assert.equal(await estoque('EX-BAU-1'), antes - 1)
})
