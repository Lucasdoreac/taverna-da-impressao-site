# EVAL da loja (congelada em 25/12/2026, antes do código)

**GOAL:** loja que funciona de ponta a ponta em ambiente isolado, com dados sintéticos e pagamento desativado.

| # | Critério | Passa se |
|---|---|---|
| 1 | Busca | "dragao" acha "Dragão"; categoria, material, escala, preço e pronta entrega filtram juntos; vazio explica |
| 2 | Ficha | SKU, variações, preço e estoque de cada uma; variação inativa ou produto oculto não aparece |
| 3 | Carrinho | sobrevive a fechar a página; junta com o da conta ao entrar; subtotal e disponibilidade vêm do servidor |
| 4 | Preço adulterado | valor mandado pelo navegador nunca vira preço do pedido; preço que mudou pede nova confirmação |
| 5 | Pedido idempotente | mesma chave repetida ou em paralelo gera 1 pedido e baixa o estoque 1 vez; mesma chave com outros itens é recusada |
| 6 | Estoque | N compras simultâneas de um estoque menor que N: vendem exatamente o estoque, nunca negativo; pedido com 1 item em falta não baixa nada |
| 7 | Duas contas | uma não lê, cancela nem altera pedido ou carrinho da outra, pela loja nem direto na API do banco |
| 8 | Papéis | visitante, cliente, equipe e admin fazem só o que lhes cabe; ninguém se promove |
| 9 | Painel | criar, editar, ocultar e excluir muda o catálogo público; estoque ajustado uma vez por chave; situação segue a ordem e cancelar devolve estoque |
| 10 | Imagens | só admin envia; tipo real e tamanho conferidos; origem obrigatória |
| 11 | Falhas | banco fora do ar vira mensagem clara, sem perder carrinho; repetir depois funciona |
| 12 | Telas | 390 e 1280 sem estouro, axe 0 violações, teclado, sem erro no console |
| 13 | Entrega | migração do zero, `wrangler deploy --dry-run`, CI sem segredo, testes contra o Supabase de verdade em contêiner |

**Fora do alcance até o Hako decidir:** preço, estoque e fotos reais; frete; pagamento; termos e política de privacidade da loja; projeto Supabase e conta Cloudflare de produção.
