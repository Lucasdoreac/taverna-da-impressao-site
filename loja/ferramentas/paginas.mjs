// Monta as páginas a partir de uma moldura única. Uso: npm run paginas
import { writeFileSync } from 'node:fs'

const moldura = ({ titulo, script, classe = '', corpo }) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titulo} · Taverna da Impressão</title>
<meta name="color-scheme" content="light dark">
<link rel="icon" href="/marca.svg" type="image/svg+xml">
<link rel="preload" href="/fontes/medievalsharp.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/loja.css">
${script === "catalogo" ? '<link rel="stylesheet" href="/vitrine-3d.css">\n' : ''}${script ? `<script type="module" src="/js/${script}.js"></script>\n` : ''}${script === "catalogo" ? '<script type="module" src="/js/vitrine-3d.js"></script>\n' : ''}</head>
<body${classe && ` class="${classe}"`}>
<a class="pular" href="#conteudo">Ir para o conteúdo</a>
<aside class="aviso" id="aviso-teste" aria-label="Aviso"><strong>Loja em teste.</strong> Produtos, preços e estoque são de exemplo. Nada é cobrado nem entregue.</aside>
<header class="topo">
  <a class="marca" href="/"><img src="/marca.svg" alt="" width="34" height="34"><span>Taverna da Impressão</span></a>
  <search class="busca">
    <form action="/" method="get" id="form-busca">
      <label class="oculto" for="q">Buscar peças</label>
      <input id="q" name="q" type="search" maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" placeholder="Dragão, masmorra, dados">
      <button type="submit">Buscar</button>
    </form>
  </search>
  <nav class="atalhos" aria-label="Sua conta">
    <a href="/painel/" id="link-painel" hidden>Painel</a>
    <a href="/entrar/" id="link-conta">Entrar</a>
    <a href="/carrinho/" id="link-carrinho">Carrinho <span class="conta-itens" id="conta-itens" hidden></span></a>
  </nav>
</header>
<main id="conteudo" tabindex="-1">
<noscript><p class="recado erro">A loja precisa de JavaScript para consultar preço e estoque. Sem ele, veja o <a href="https://lucasdoreac.github.io/taverna-da-impressao-site/">site da Taverna</a> e fale com a equipe por lá.</p></noscript>
${corpo}
</main>
<footer class="rodape">
  <p>Taverna da Impressão. Peças impressas sob encomenda para mesas de jogo.</p>
  <p><a href="https://lucasdoreac.github.io/taverna-da-impressao-site/">Site e contato</a></p>
</footer>
</body>
</html>
`

const PAGINAS = {
  'index.html': { titulo: 'Loja', script: 'catalogo', classe: 'inicio', corpo: `<div class="abertura abertura-3d">
  <div class="intro3d">
    <span class="selo3d">Oficina digital · Filamento e resina</span>
    <h1>Da masmorra à sua mesa.</h1>
    <p>Explore o relevo, os detalhes e as proporções de modelos 3D reais. Miniaturas e cenários para quem vive a aventura.</p>
    <p class="aviso3d">Amostras digitais de terceiros com licença; não são peças impressas ou vendidas pela Taverna. Impressão local não testada.</p>
    <a class="botao leve ir-kids" href="#kids">Conhecer a área Kids ↓</a>
  </div>
  <section id="modelos3d" aria-labelledby="titulo3d">
    <h2 id="titulo3d">Galeria de modelos 3D</h2>
    <div id="palco3d" class="palco3d" data-carregado="">
      <canvas id="canvas3d" role="img" aria-label="Gárgula: visualização digital em três dimensões" width="640" height="420"></canvas>
      <div class="legenda3d"><span>MODELO DIGITAL • GLB</span><span>GEOMETRIA ORIGINAL</span></div>
    </div>
    <p id="estado3d" class="estado3d" role="status">Carregando a vitrine interativa. Se o 3D não abrir, consulte as fontes abaixo.</p>
    <div id="controles3d" class="controles3d" hidden>
      <button type="button" class="leve" data-angulo="-0.6" aria-label="Girar para a esquerda">← Girar</button>
      <button type="button" class="leve" id="reset3d">Repor vista</button>
      <button type="button" class="leve" data-angulo="0.6" aria-label="Girar para a direita">Girar →</button>
    </div>
    <div class="seletores3d" aria-label="Escolher modelo 3D">
      <button type="button" data-modelo3d="gargula" aria-pressed="true">Gárgula</button>
      <button type="button" data-modelo3d="escada-pedra" aria-pressed="false">Escada</button>
      <button type="button" data-modelo3d="base-pedra" aria-pressed="false">Base modular</button>
    </div>
    <div class="ficha3d">
      <h3 id="nome3d">Gárgula Sculptember</h3>
      <p><span id="triangulos3d">354.886 triângulos, sem decimação</span> · <span id="dimensoes3d">80,3 × 70,5 × 67,5 mm</span>.</p>
      <p id="processo3d">Modelo de referência para FDM e resina; impressão local não testada.</p>
      <p class="credito3d">Autor: <span id="autor3d">3D Printy</span> · <a id="origem3d" href="https://www.thingiverse.com/thing:6779576">Ver origem</a> · <a id="licenca3d" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
      <p class="credito3d"><a href="/modelos3d/manifesto.json">Créditos, licença, dimensões e integridade dos três modelos</a>. Escada e base: OpenVLex 2 / OpenForge 2.0, CC BY-SA 4.0. Conversão STL → GLB sem reduzir faces; aparência e escala de visualização ilustrativas.</p>
    </div>
  </section>
</div>
<section id="kids" class="entrada-kids" aria-labelledby="titulo-kids">
  <span class="selo-kids">Para pequenos aventureiros</span>
  <h2 id="titulo-kids">Taverna Kids</h2>
  <p>Modelos ilustrativos low poly e catálogo de demonstração. Os preços, estoque e pedidos abaixo continuam fictícios.</p>
</section>
<nav class="categorias" id="categorias" aria-label="Categorias"></nav>
<div class="vitrine">
  <details class="filtros" id="filtros">
    <summary>Filtrar e ordenar</summary>
    <form id="form-filtros" action="/" method="get" aria-label="Filtros">
      <label for="f-ordem">Ordenar por</label>
      <select id="f-ordem" name="ordem"><option value="">Mais relevantes</option><option value="menor">Menor preço</option><option value="maior">Maior preço</option><option value="novos">Novidades</option></select>
      <label for="f-material">Material</label>
      <select id="f-material" name="material"><option value="">Todos</option></select>
      <label for="f-escala">Escala</label>
      <select id="f-escala" name="escala"><option value="">Todas</option></select>
      <fieldset><legend>Preço em reais</legend>
        <div class="par"><div><label for="f-min">De</label><input id="f-min" name="min" inputmode="decimal" maxlength="9"></div>
        <div><label for="f-max">Até</label><input id="f-max" name="max" inputmode="decimal" maxlength="9"></div></div>
      </fieldset>
      <p class="marcar"><input id="f-pronta" name="pronta" type="checkbox" value="1"><label for="f-pronta">Só pronta entrega</label></p>
      <button type="submit">Aplicar filtros</button>
      <a class="limpar" href="/" id="limpar">Limpar tudo</a>
    </form>
  </details>
  <section aria-labelledby="titulo-lista">
    <h2 id="titulo-lista" class="oculto">Peças</h2>
    <p class="achados" id="achados" role="status"></p>
    <ul class="grade" id="lista"></ul>
    <nav class="paginas" id="paginas" aria-label="Páginas do catálogo" hidden></nav>
  </section>
</div>` },
  'produto/index.html': { titulo: 'Peça', script: 'produto', corpo: `<div id="ficha" class="espera"><p role="status">Abrindo a ficha…</p></div>` },
  'carrinho/index.html': { titulo: 'Carrinho', script: 'carrinho', corpo: `<h1>Carrinho</h1>
<div id="recados" role="alert"></div>
<div id="carrinho" class="espera"><p role="status">Conferindo preço e estoque…</p></div>` },
  'entrar/index.html': { titulo: 'Entrar', script: 'entrar', classe: 'estreita', corpo: `<h1 id="titulo-entrar">Entrar</h1>
<div id="recados" role="alert"></div>
<form id="form-entrar" method="post" action="/entrar/" aria-labelledby="titulo-entrar">
  <label for="email">E-mail</label>
  <input id="email" name="email" type="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength="200" required>
  <label for="senha">Senha</label>
  <p class="dica" id="dica-senha">De 8 a 72 caracteres.</p>
  <input id="senha" name="senha" type="password" autocomplete="current-password" minlength="8" maxlength="72" enterkeyhint="done" aria-describedby="dica-senha" required>
  <button type="button" class="leve" id="ver-senha" aria-pressed="false">Mostrar senha</button>
  <button type="submit" id="enviar">Entrar</button>
</form>
<p id="troca">Ainda não tem conta? <a href="?criar=1" id="trocar">Criar conta</a></p>` },
  'conta/index.html': { titulo: 'Minha conta', script: 'conta', corpo: `<h1>Minha conta</h1>
<div id="recados" role="alert"></div>
<div id="conta" class="espera"><p role="status">Buscando seus pedidos…</p></div>` },
  'pedido/index.html': { titulo: 'Pedido', script: 'pedido', corpo: `<div id="recados" role="alert"></div>
<div id="pedido" class="espera"><p role="status">Abrindo o pedido…</p></div>` },
  'painel/index.html': { titulo: 'Painel', script: 'painel', classe: 'painel', corpo: `<h1>Painel</h1>
<nav class="categorias" id="abas" aria-label="Partes do painel"></nav>
<div id="recados" role="alert"></div>
<p id="feito" role="status" class="feito"></p>
<div id="painel" class="espera"><p>Abrindo o painel…</p></div>
<dialog id="confirmar" aria-labelledby="confirmar-texto"><form method="dialog"><p id="confirmar-texto"></p><div class="acoes"><button value="sim" class="perigo">Confirmar</button><button value="" class="leve" autofocus>Voltar</button></div></form></dialog>` },
  '404.html': { titulo: 'Página não encontrada', corpo: `<h1>Esta sala da masmorra está vazia</h1>
<p>O endereço não existe ou a peça saiu da loja.</p>
<p><a class="botao" href="/">Ver todas as peças</a></p>`, script: 'base' },
}
for (const [arq, p] of Object.entries(PAGINAS)) writeFileSync(new URL(`../public/${arq}`, import.meta.url), moldura(p))
console.log(Object.keys(PAGINAS).length, 'páginas')
