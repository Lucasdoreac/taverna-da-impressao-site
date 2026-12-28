# Loja da Taverna da Impressão

Loja com catálogo, busca, carrinho, pedido, estoque e painel. **Ainda não vende:** os produtos, preços e estoques são de exemplo, o pagamento está desligado e nada foi publicado na nuvem.

O site em `../` continua no GitHub Pages, sem loja e sem dado de cliente. Esta pasta fica fora do que o Pages publica.

## Estado em 25/12/2026

| Parte | Estado |
|---|---|
| Catálogo, busca, filtros, ficha, carrinho, conta, pedido e painel | Funciona em ambiente isolado |
| Banco, permissões e estoque | Funciona em ambiente isolado |
| Publicação | Só ensaio (`--dry-run`) |
| Produtos, preços, estoque e fotos reais | Não existem em nenhum repositório; faltam |
| Pagamento, frete, termos e privacidade | Fora, à espera de decisão |
| Troca de senha por e-mail e confirmação de conta | Fora: dependem de um serviço de e-mail |

Critérios em [EVAL.md](EVAL.md), congelados antes do código.

## Como rodar no Mac, sem Docker

Precisa de Node 22.19 ou mais novo, `postgresql@16` do Homebrew e o binário do [PostgREST](https://github.com/PostgREST/postgrest/releases).

```sh
npm ci
POSTGREST_BIN=/caminho/postgrest npm run leve   # terminal 1: banco de teste, some ao fechar
npm run dev                                     # terminal 2: http://localhost:8788
npm run testar                                  # terminal 3: banco e API
NAVEGADOR=http://127.0.0.1:9222 npm run telas   # compra e painel no Chrome já aberto
```

No modo leve, Postgres, permissões e API REST são os de verdade; login e envio de arquivo são imitação. A prova com o Supabase inteiro roda no GitHub Actions (`.github/workflows/loja.yml`), sem segredo.

Primeiro admin, depois de criar a conta pela loja:

```sql
insert into private.papeis (user_id, papel) select id, 'admin' from auth.users where email = 'o e-mail da conta';
```

## Como funciona

- **Páginas** (`public/`): HTML, CSS e JavaScript sem framework. `npm run paginas` monta o HTML e `npm run pecas` desenha as ilustrações.
- **API** (`src/`): um Worker da Cloudflare. Guarda o login em cookie que script não lê, recusa pedido vindo de outro site e repassa ao banco com o login de quem pediu. Não usa chave de administrador.
- **Banco** (`supabase/`): decide preço, estoque e permissão. A compra é uma função só: trava as variações, confere, cria o pedido e baixa o estoque, ou não faz nada.

| Decisão | Por quê |
|---|---|
| O navegador manda só item, quantidade e o total que viu | Preço adulterado não vira preço; se mudou, a loja pede nova confirmação |
| Cada compra leva uma chave única | Clique duplo ou internet caída não cria dois pedidos |
| Estoque só muda por venda, cancelamento ou ajuste com motivo | Todo número tem de onde veio |
| Não pede endereço nem telefone | Entrega é combinada depois; menos dado pessoal guardado |
| `pagamento` só aceita `desativado` | Ligar cobrança exige nova migração, de propósito |

## O que veio de onde

- Cores, letra dos títulos, categorias e tom: site da Taverna, neste repositório.
- Ilustrações: desenhadas para esta loja por `ferramentas/ilustrar.mjs`. Não são fotos de produto, e a ficha avisa.
- Letras: MedievalSharp e Roboto, licença OFL (`public/fontes/LICENCA.txt`).
- Do sistema antigo em PHP, privado e arquivado, só a lista de funções serviu de referência. Nenhum código, preço ou dado foi copiado: os de lá eram exemplos de outro tipo de produto.

## Para ir à nuvem

Nada abaixo foi criado. Tudo cabe nos planos gratuitos no começo.

| Recurso | Uso | Limite gratuito que importa |
|---|---|---|
| Cloudflare Workers | Páginas e API | Páginas sem limite; API com 100 mil chamadas por dia e 10 ms de CPU por chamada |
| Supabase, projeto **novo** | Banco, login e imagens | Conferir na criação; o plano gratuito pausa projeto parado |
| OCI | Não é necessário | |

Permissões mínimas:

1. **Cloudflare:** token só com *Workers Scripts: Edit* em uma conta. Domínio próprio pede também a rota da zona.
2. **Supabase:** alguém da conta cria o projeto e aplica as migrações. Não reutilizar Academy nem outro banco existente. **Não rodar `seed.sql` em produção.**
3. No Worker entram só a URL do projeto e a chave publicável, que são públicas. A chave secreta não é usada.

Antes de aceitar pedido real:

- cadastrar produto, preço, estoque e foto próprios, e só então desligar o aviso de teste (`loja_config.demonstracao`);
- ligar a confirmação de e-mail e um serviço de envio, e criar a tela de troca de senha;
- ajustar os limites de login do Supabase: para ele, todos os clientes chegam com o endereço do Worker;
- escolher pagamento e frete, e publicar termos, trocas e privacidade;
- definir cópia de segurança do banco;
- tirar o `noindex` de `public/_headers` e de `src/index.js`.
