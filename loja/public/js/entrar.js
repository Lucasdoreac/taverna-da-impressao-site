import { $, api, avisar, juntarCarrinho } from './base.js'

const b = new URLSearchParams(location.search), criar = b.get('criar') === '1', form = $('form-entrar')
// Quem troca de "Entrar" para "Criar conta" antes de o script carregar perde o ?volta; a página anterior ainda sabe.
let pedida = b.get('volta')
try { const r = new URL(document.referrer); if (!pedida && r.origin === location.origin && r.pathname === location.pathname) pedida = r.searchParams.get('volta') } catch { /* sem página anterior */ }
// Só volta para página da própria loja.
let volta = '/conta/'
try { const u = new URL(pedida ?? volta, location.origin); if (u.origin === location.origin) volta = u.pathname + u.search + u.hash } catch { /* fica em Minha conta */ }

const outra = new URLSearchParams({ ...(pedida && { volta }), ...(!criar && { criar: '1' }) })
$('trocar').href = `/entrar/${outra.size ? `?${outra}` : ''}`
if (criar) {
  $('titulo-entrar').textContent = $('enviar').textContent = 'Criar conta'
  document.title = 'Criar conta · Taverna da Impressão'
  $('senha').autocomplete = 'new-password'
  $('troca').firstChild.data = 'Já tem conta? '
  $('trocar').textContent = 'Entrar'
}
$('ver-senha').addEventListener('click', (e) => {
  const ver = $('senha').type === 'password'
  $('senha').type = ver ? 'text' : 'password'
  e.currentTarget.setAttribute('aria-pressed', String(ver))
})
form.addEventListener('submit', async (e) => {
  e.preventDefault()
  avisar()
  $('enviar').disabled = true
  try {
    await api('POST', criar ? 'criar-conta' : 'entrar', { email: $('email').value, senha: $('senha').value })
    await juntarCarrinho().catch(() => {}) // se falhar, a próxima página tenta de novo
    location.replace(volta)
  } catch (x) {
    avisar(x)
    $('enviar').disabled = false
    if (x.codigo === 'LOGIN_INVALIDO') $('senha').focus()
  }
})
