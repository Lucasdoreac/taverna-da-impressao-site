// Desenha as peças da loja como a impressora faz: uma camada em cima da outra, sobre a mesa.
// Uso: npm run pecas  → public/pecas/*.svg
import { writeFileSync } from 'node:fs'

const C = Math.cos(Math.PI / 6), S = 0.5
const MADEIRA = '#8a6440', ESCURO = '#4d3825', PEDRA = '#7d8f8c', VINHO = '#8f1f1c', PERGAMINHO = '#d8c99a', VERDE = '#5f9a63', OURO = '#c99a3b', ARDOSIA = '#2f4f4f'
const n = (v) => +v.toFixed(1)
const tom = (hex, f) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f))).toString(16).padStart(2, '0')).join('')
const ponto = ([x, y], z) => `${n(200 + (x - y) * C)} ${n(232 + (x + y) * S - z)}`

// Empilha camadas de um contorno (em planta) entre z0 e z1.
function pilha(z0, z1, contorno, cor, { passo = 3, op } = {}) {
  let s = ''
  const total = Math.max(1, Math.round((z1 - z0) / passo)), h = (z1 - z0) / total
  for (let i = 0; i < total; i++) {
    const z = z0 + i * h, p = contorno((i + 0.5) / total), lados = {}
    p.forEach((a, k) => {
      const b = p[(k + 1) % p.length], nx = b[1] - a[1], ny = a[0] - b[0]
      if (nx + ny <= 1e-6) return
      const luz = Math.round((0.6 + 0.32 * (nx / Math.hypot(nx, ny))) * 12) / 12
      ;(lados[luz] ??= []).push(`M${ponto(a, z)}L${ponto(b, z)} ${ponto(b, z + h)} ${ponto(a, z + h)}z`)
    })
    for (const [luz, d] of Object.entries(lados)) s += `<path fill="${tom(cor, luz * (i % 2 ? 1 : 0.93))}" d="${d.join('')}"/>`
    s += `<path fill="${tom(cor, i === total - 1 ? 1.12 : 1)}" d="M${p.map((q) => ponto(q, z + h)).join('L')}z"/>`
  }
  return op ? `<g opacity="${op}">${s}</g>` : s
}
const ret = (x, y, w, d) => () => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]]
const caixa = (x, y, z, w, d, h, cor, o) => pilha(z, z + h, ret(x, y, w, d), cor, o)
const disco = (cx, cy, r, lados = 28) => (t) => Array.from({ length: lados }, (_, k) => {
  const a = (k / lados) * 2 * Math.PI, q = typeof r === 'function' ? r(t, a) : r
  return [cx + q * Math.cos(a), cy + q * Math.sin(a)]
})
const cilindro = (cx, cy, z, r, h, cor, o) => pilha(z, z + h, disco(cx, cy, r), cor, o)
const girado = (cx, cy, l, a) => () => [0, 1, 2, 3].map((k) => [cx + l * Math.cos(a + (k * Math.PI) / 2), cy + l * Math.sin(a + (k * Math.PI) / 2)])
const plano = (z, pts, cor) => `<path fill="${cor}" d="M${pts.map((q) => ponto(q, z)).join('L')}z"/>`
// Desenho na face da direita (x fixo) e na da esquerda (y fixo).
const naDireita = (x, pts, cor) => `<path fill="${cor}" d="M${pts.map(([y, z]) => ponto([x, y], z)).join('L')}z"/>`
const naEsquerda = (y, pts, cor) => `<path fill="${cor}" d="M${pts.map(([x, z]) => ponto([x, y], z)).join('L')}z"/>`
const juntas = (x, y, w, d, z, h, linhas) => { // fiadas de bloco nas duas faces visíveis
  let s = ''
  const a = h / linhas
  for (let i = 0; i < linhas; i++) {
    const b = z + i * a
    if (i) s += `M${ponto([x, y + d], b)}L${ponto([x + w, y + d], b)} ${ponto([x + w, y], b)}`
    for (let k = (i % 2 ? 0.5 : 1) * 20; k < w; k += 20) s += `M${ponto([x + k, y + d], b)}L${ponto([x + k, y + d], b + a)}`
    for (let k = (i % 2 ? 0.5 : 1) * 20; k < d; k += 20) s += `M${ponto([x + w, y + k], b)}L${ponto([x + w, y + k], b + a)}`
  }
  return `<path fill="none" stroke="#1a2524" stroke-opacity=".45" stroke-width="1.6" d="${s}"/>`
}
const dado = (cx, cy, z, l, cor, a = 0.5) => pilha(z, z + l * 1.4, girado(cx, cy, l, a), cor) +
  [[0, 0], [0.38, 0], [-0.38, 0]].map(([u, v]) => `<ellipse cx="${ponto([cx + u * l, cy + v * l], 0).split(' ')[0]}" cy="${ponto([cx + u * l, cy + v * l], z + l * 1.4).split(' ')[1]}" rx="2.4" ry="1.5" fill="#fff"/>`).join('')

function bau(aberto) {
  let s = caixa(-48, -30, 0, 96, 60, 42, MADEIRA)
  const faixa = (x) => naEsquerda(30, [[x, 0], [x + 9, 0], [x + 9, 42], [x, 42]], tom(ESCURO, 0.8))
  s += faixa(-40) + faixa(31) + naDireita(48, [[-24, 0], [-15, 0], [-15, 42], [-24, 42]], ESCURO) + naDireita(48, [[15, 0], [24, 0], [24, 42], [15, 42]], ESCURO)
  if (aberto) {
    s += plano(42, [[-43, -25], [43, -25], [43, 25], [-43, 25]], '#2a0808')
    s += pilha(42, 92, (t) => ret(-48, -30 - 14 * t, 96, 12)(), MADEIRA)
    for (let x = -42; x < 40; x += 14) s += `<path fill="${PERGAMINHO}" d="M${ponto([x, -20], 80)}L${ponto([x + 12, -20], 80)} ${ponto([x + 6, -14], 58)}z"/>`
    s += pilha(42, 47, () => [[-10, 5], [16, 5], [22, 40], [-2, 40]], '#a8322d')
    for (let x = -42; x < 40; x += 14) if (x < -14 || x > 14) s += `<path fill="${PERGAMINHO}" d="M${ponto([x, 28], 42)}L${ponto([x + 12, 28], 42)} ${ponto([x + 6, 28], 60)}z"/>`
    return s
  }
  s += pilha(42, 74, (t) => { const f = Math.sqrt(1 - t * t * 0.92); return ret(-48, -30 * f, 96, 60 * f)() }, tom(MADEIRA, 1.1))
  return s + naEsquerda(31, [[-8, 30], [8, 30], [8, 50], [-8, 50]], OURO) + naEsquerda(31.5, [[-2, 34], [2, 34], [2, 42], [-2, 42]], '#2a1c0c')
}

const PECAS = {
  'ovo-de-dragao': () => cilindro(0, 0, 0, 50, 9, ARDOSIA) +
    pilha(9, 128, disco(0, 0, (t, a) => 41 * Math.pow(Math.sin(Math.PI * Math.pow(0.1 + t * 0.9, 0.8)), 0.6) * (1 + 0.075 * Math.abs(Math.sin(a * 6 + (Math.floor(t * 11) % 2) * 1.57)) * (1 - ((t * 11) % 1))), 48), VINHO, { passo: 2.6 }),
  'golem-de-pedra': () => cilindro(0, 0, 0, 62, 8, ARDOSIA) + caixa(-8, -36, 8, 26, 24, 40, PEDRA) + caixa(-8, 12, 8, 26, 24, 40, PEDRA) +
    caixa(-14, -62, 40, 28, 22, 62, tom(PEDRA, 0.95)) + caixa(-18, -38, 48, 40, 76, 54, PEDRA) + juntas(-18, -38, 40, 76, 48, 54, 3) +
    caixa(-10, -16, 102, 30, 32, 26, tom(PEDRA, 1.06)) + naDireita(20.5, [[-10, 112], [-3, 112], [-3, 117], [-10, 117]], OURO) + naDireita(20.5, [[3, 112], [10, 112], [10, 117], [3, 117]], OURO) +
    caixa(-14, 40, 34, 30, 24, 68, tom(PEDRA, 0.95)),
  'cubo-gelatinoso': () => plano(1, [[-46, -46], [46, -46], [46, 46], [-46, 46]], tom(VERDE, 0.6)) +
    `<g transform="translate(200 188) rotate(-28)" fill="${PERGAMINHO}"><rect x="-30" y="-5" width="60" height="10" rx="4"/><circle cx="-31" cy="-6" r="8"/><circle cx="-31" cy="6" r="8"/><circle cx="31" cy="-6" r="8"/><circle cx="31" cy="6" r="8"/></g>` +
    caixa(-46, -46, 0, 92, 92, 92, VERDE, { op: 0.62 }),
  mimico: () => bau(true),
  'bau-de-tesouro': () => bau(false),
  'piso-de-masmorra': () => { let s = caixa(-70, -70, 0, 140, 140, 8, tom(PEDRA, 0.62)); for (const x of [-66, 3]) for (const y of [-66, 3]) s += caixa(x, y, 8, 63, 63, x + y === 6 ? 9 : 6, x === y ? PEDRA : tom(PEDRA, 1.1)); return s },
  'parede-com-porta': () => caixa(-14, -74, 0, 28, 148, 104, PEDRA) + juntas(-14, -74, 28, 148, 0, 104, 6) +
    naDireita(14.2, [[-26, 0], [26, 0], [26, 52], [18, 70], [0, 78], [-18, 70], [-26, 52]], tom(PEDRA, 0.45)) +
    naDireita(14.4, [[-20, 0], [20, 0], [20, 50], [13, 64], [0, 70], [-13, 64], [-20, 50]], MADEIRA) +
    [-10, 0, 10].map((y) => naDireita(14.5, [[y - 0.8, 0], [y + 0.8, 0], [y + 0.8, 66], [y - 0.8, 66]], ESCURO)).join('') +
    naDireita(14.6, [[-20, 16], [20, 16], [20, 22], [-20, 22]], ESCURO) + naDireita(14.6, [[-20, 44], [20, 44], [20, 50], [-20, 50]], ESCURO),
  'ponte-de-madeira': () => {
    let s = '', arco = (x) => 34 - (x * x) / 190
    for (const x of [-72, 60]) s += caixa(x, -34, 0, 10, 8, 70, ESCURO)
    s += pilha(62, 67, ret(-72, -33, 142, 5), MADEIRA)
    for (let i = 0; i < 11; i++) { const x = -72 + i * 13; s += caixa(x, -32 + ((i * 7) % 5) - 2, arco(x + 6) - 6, 11.5, 64, 6, i % 3 ? MADEIRA : tom(MADEIRA, 1.14)) }
    for (const x of [-72, -6, 60]) s += caixa(x, 28, x === -6 ? 30 : 0, 10, 8, x === -6 ? 40 : 70, ESCURO)
    return s + pilha(62, 67, ret(-72, 29, 142, 5), MADEIRA)
  },
  'torre-de-dados': () => {
    let s = caixa(-52, -34, 0, 62, 68, 128, MADEIRA) + juntas(-52, -34, 62, 68, 0, 128, 7)
    s += plano(128, [[-44, -26], [2, -26], [2, 26], [-44, 26]], '#2a1c10')
    for (const [x, y] of [[-52, -34], [-28, -34], [-4, -34], [-52, -7], [-4, -7], [-52, 20], [-28, 20], [-4, 20]]) s += caixa(x, y, 128, 14, 14, 14, tom(MADEIRA, 1.08))
    s += naDireita(10.3, [[-20, 6], [20, 6], [20, 34], [0, 46], [-20, 34]], '#20140a')
    s += caixa(10, -34, 0, 62, 68, 6, MADEIRA) + caixa(10, -34, 6, 62, 6, 14, MADEIRA) + dado(40, 0, 6, 11, VINHO)
    return s + caixa(66, -34, 6, 6, 68, 14, MADEIRA) + caixa(10, 28, 6, 62, 6, 14, MADEIRA)
  },
  'bandeja-de-dados': () => caixa(-66, -66, 0, 132, 132, 6, ESCURO) + plano(6.2, [[-58, -58], [58, -58], [58, 58], [-58, 58]], '#5e1414') +
    caixa(-66, -66, 6, 132, 8, 22, MADEIRA) + caixa(-66, -58, 6, 8, 116, 22, MADEIRA) + dado(-14, -18, 6, 15, PERGAMINHO, 0.3) + dado(22, 16, 6, 15, ARDOSIA, 0.9) +
    caixa(58, -58, 6, 8, 116, 22, MADEIRA) + caixa(-66, 58, 6, 132, 8, 22, MADEIRA),
  'porta-cartas': () => {
    let s = caixa(-40, -68, 0, 80, 136, 8, MADEIRA) + caixa(-40, -68, 8, 10, 136, 66, MADEIRA)
    for (const [y, cor] of [[-60, VINHO], [5, ARDOSIA]]) for (let i = 0; i < 6; i++) s += caixa(-26 + i * 5, y, 8, 3.6, 55, 76 - i * 1.5, i === 5 ? cor : PERGAMINHO, { passo: 80 })
    for (const y of [-68, -4, 60]) s += caixa(-30, y, 8, 62, 8, 34, tom(MADEIRA, 1.05))
    for (const [y, sinal] of [[-32, 'M0-13 9 0 0 13-9 0z'], [33, 'M0-12a12 12 0 1 0 .1 0z']]) { const [a, b] = ponto([3.5, y], 58).split(' '); s += `<path fill="${PERGAMINHO}" transform="translate(${a} ${b}) skewY(-30)" d="${sinal}"/>` }
    return s + caixa(32, -68, 8, 8, 136, 12, MADEIRA)
  },
  'caixa-de-fichas': () => {
    let s = caixa(-68, -52, 0, 136, 104, 6, ESCURO) + caixa(-68, -52, 6, 136, 6, 28, MADEIRA) + caixa(-68, -46, 6, 6, 92, 28, MADEIRA)
    const monte = (cx, cy, cor, q) => { let m = ''; for (let i = 0; i < q; i++) m += cilindro(cx + ((i * 5) % 7) - 3, cy + ((i * 3) % 5) - 2, 6 + i * 6, 13, 5, cor, { passo: 5 }); return m }
    s += monte(-42, -24, VINHO, 5) + monte(-16, -26, VINHO, 3) + caixa(-3, -46, 6, 6, 42, 28, MADEIRA) + monte(24, -26, OURO, 4) + monte(48, -22, OURO, 2)
    s += caixa(-62, -4, 6, 124, 6, 28, MADEIRA) + monte(-42, 24, ARDOSIA, 3) + monte(-18, 26, ARDOSIA, 5) + caixa(-3, 2, 6, 6, 44, 28, MADEIRA)
    for (const [x, y, z] of [[14, 12, 6], [34, 10, 6], [22, 28, 6], [42, 28, 6], [26, 18, 20]]) s += caixa(x, y, z, 13, 13, 13, VERDE)
    return s + caixa(62, -46, 6, 6, 92, 28, MADEIRA) + caixa(-68, 46, 6, 136, 6, 28, MADEIRA)
  },
}

// Mesa de impressão: placa com grade, igual em todas as peças.
let mesa = `<path fill="#3a3f3d" d="M${[[-104, -104], [104, -104], [104, 104], [-104, 104]].map((q) => ponto(q, 0)).join('L')}z"/><path fill="#262a29" d="M${ponto([-104, 104], 0)}L${ponto([104, 104], 0)} ${ponto([104, 104], -7)} ${ponto([-104, 104], -7)}z"/><path fill="#1b1e1d" d="M${ponto([104, 104], 0)}L${ponto([104, -104], 0)} ${ponto([104, -104], -7)} ${ponto([104, 104], -7)}z"/>`
let grade = ''
for (let k = -78; k <= 78; k += 26) grade += `M${ponto([k, -104], 0)}L${ponto([k, 104], 0)}M${ponto([-104, k], 0)}L${ponto([104, k], 0)}`
mesa += `<path fill="none" stroke="#c2b280" stroke-opacity=".22" d="${grade}"/>`

for (const [nome, desenhar] of Object.entries(PECAS)) {
  // Sombra curta embaixo da peça para assentar na mesa.
  const sombra = `<ellipse cx="200" cy="${n(236)}" rx="92" ry="50" fill="#000" opacity=".22"/>`
  writeFileSync(new URL(`../public/pecas/${nome}.svg`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 38 380 312" width="380" height="312">${mesa}${sombra}${desenhar()}</svg>\n`)
}
console.log(Object.keys(PECAS).length, 'peças')
