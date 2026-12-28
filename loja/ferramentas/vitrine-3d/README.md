# Galeria 3D Taverna (demo)
Modelos GLB preservados do acervo licenciado de 27/12, sem decimar. Credenciais, STL originais e dados da loja não são publicados. Atribuição detalhada em public/modelos3d/manifesto.json. A conversão é adaptação sob as mesmas licenças CC BY 4.0 / CC BY-SA 4.0 de origem. Não afirma impressão local nem venda.
Three.js r187 MIT, subset necessário do vendor canônico do Rigador (build, GLTFLoader, OrbitControls, BufferGeometryUtils, SkeletonUtils; fonte upstream github.com/mrdoob/three.js, licença incluída). Rebuild no diretório loja:
```sh
./node_modules/.bin/esbuild ferramentas/vitrine-3d/visualizador.js --bundle --minify --format=esm --target=es2022 --alias:three="$(pwd)/ferramentas/vitrine-3d/vendor/three/build/three.module.js" --outfile=public/js/vitrine-3d.js
```
Uma cena reutilizada; carrega somente o modelo selecionado; render sob demanda, sem CDN/auto-rotação, preserva CSP. Kids mantém o catálogo sintético existente.
