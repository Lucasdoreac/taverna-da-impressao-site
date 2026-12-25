-- Dados sintéticos, só para teste e demonstração. Nenhum preço, prazo ou estoque aqui é da Taverna.
update public.loja_config set aceita_pedidos = true, demonstracao = true;

insert into public.categorias (slug, nome, ordem) values
  ('miniaturas', 'Miniaturas de personagem', 1),
  ('cenario', 'Cenário e terreno', 2),
  ('acessorios', 'Acessórios de mesa', 3),
  ('organizadores', 'Organizadores para board games', 4);

with p (cat, slug, nome, resumo, descricao, material, escala, etiquetas, alt) as (values
  ('miniaturas', 'ovo-de-dragao', 'Ovo de dragão', 'Ovo escamado em base redonda, para guardar como tesouro ou missão.',
   'Escamas em relevo por todo o ovo e base lisa, pronta para receber primer. Vem sem pintura.', 'Resina', '28 mm', array['dragão','fantasia','tesouro'], 'Ovo de escamas vermelhas sobre uma base redonda'),
  ('miniaturas', 'golem-de-pedra', 'Golem de pedra', 'Criatura de blocos, pesada e larga, para fechar um corredor inteiro.',
   'Corpo em blocos com juntas marcadas. A base acompanha a medida de criatura grande.', 'Resina', '28 mm', array['criatura','masmorra'], 'Golem feito de blocos de pedra cinza-esverdeada'),
  ('miniaturas', 'cubo-gelatinoso', 'Cubo gelatinoso', 'Cubo translúcido com um osso esquecido lá dentro.',
   'Impresso em resina translúcida. O interior é oco e o osso é uma peça à parte.', 'Resina', '28 mm', array['criatura','masmorra','translúcido'], 'Cubo verde translúcido com um osso dentro'),
  ('miniaturas', 'mimico', 'Mímico', 'Parece um baú. Não é.',
   'Baú com dentes, em tampa aberta. Combina com o baú de tesouro da mesma escala.', 'Resina', '28 mm', array['criatura','baú','masmorra'], 'Baú de madeira aberto com fileira de dentes'),
  ('cenario', 'piso-de-masmorra', 'Piso de masmorra modular', 'Placas de pedra que encaixam em qualquer direção.',
   'Cada placa ocupa quatro casas de grade. As bordas são retas, para girar e combinar.', 'PLA', '28 mm', array['masmorra','modular','rpg'], 'Placa de piso com quatro lajes de pedra'),
  ('cenario', 'parede-com-porta', 'Parede com porta', 'Trecho de muralha com porta de madeira.',
   'Encaixa no piso modular. A porta é impressa junto e não abre.', 'PLA', '28 mm', array['masmorra','modular'], 'Parede de blocos de pedra com porta de madeira ao centro'),
  ('cenario', 'ponte-de-madeira', 'Ponte de madeira', 'Tábuas tortas o bastante para o mestre pedir um teste.',
   'Vão livre no meio e guarda-corpo dos dois lados.', 'PLA', '28 mm', array['terreno','rpg'], 'Ponte de tábuas com guarda-corpo'),
  ('cenario', 'bau-de-tesouro', 'Baú de tesouro', 'Marcador de recompensa para espalhar pelo mapa.',
   'Tampa fechada, com cantoneiras em relevo.', 'PLA', '28 mm', array['tesouro','baú'], 'Baú de madeira fechado com faixas escuras'),
  ('acessorios', 'torre-de-dados', 'Torre de dados', 'O dado cai, bate nas rampas e sai na bandeja.',
   'Três rampas internas e bandeja na frente. Desmonta em duas partes para guardar.', 'PETG', '', array['dados','rpg'], 'Torre de castelo com ameias e bandeja na frente'),
  ('acessorios', 'bandeja-de-dados', 'Bandeja de dados', 'Borda alta para o dado não fugir da mesa.',
   'Fundo liso, para colar feltro se quiser.', 'PETG', '', array['dados','rpg'], 'Bandeja quadrada com dois dados dentro'),
  ('organizadores', 'porta-cartas', 'Porta-cartas inclinado', 'Dois baralhos lado a lado, com a face virada para você.',
   'Cabe carta com protetor. A frente é aberta para puxar com o dedo.', 'PLA', '', array['cartas','baralho'], 'Porta-cartas com dois vãos e cartas dentro'),
  ('organizadores', 'caixa-de-fichas', 'Caixa de fichas', 'Quatro vãos para separar fichas, cubos e moedas.',
   'Os cantos internos são arredondados para a ficha subir com o dedo.', 'PLA', '', array['fichas','moedas','board game'], 'Caixa com quatro divisões e fichas coloridas')
), novos as (
  insert into public.produtos (categoria_id, slug, nome, resumo, descricao, material, escala, etiquetas, ativo, sintetico)
  select c.id, p.slug, p.nome, p.resumo, p.descricao, p.material, p.escala, p.etiquetas, true, true
  from p join public.categorias c on c.slug = p.cat returning id, slug
)
insert into public.imagens_produto (produto_id, caminho, alt, origem)
select n.id, 'pecas/' || n.slug || '.svg', p.alt, 'Ilustração original da loja; não é foto do produto'
from novos n join p on p.slug = n.slug;

insert into public.variacoes (produto_id, sku, nome, preco_centavos, estoque, ordem)
select p.id, v.sku, v.nome, v.preco, v.estoque, v.ordem from (values
  ('ovo-de-dragao', 'EX-OVO-P', 'Base de 25 mm', 1900, 6, 1), ('ovo-de-dragao', 'EX-OVO-G', 'Base de 40 mm', 3200, 2, 2),
  ('golem-de-pedra', 'EX-GOLEM', 'Base de 50 mm', 5900, 3, 1),
  ('cubo-gelatinoso', 'EX-CUBO-VD', 'Verde', 4200, 4, 1), ('cubo-gelatinoso', 'EX-CUBO-AM', 'Âmbar', 4200, 0, 2),
  ('mimico', 'EX-MIMICO', 'Base de 25 mm', 2800, 5, 1),
  ('piso-de-masmorra', 'EX-PISO-4', 'Conjunto com 4 placas', 3600, 8, 1), ('piso-de-masmorra', 'EX-PISO-12', 'Conjunto com 12 placas', 9600, 3, 2),
  ('parede-com-porta', 'EX-PAREDE', 'Peça única', 2400, 7, 1),
  ('ponte-de-madeira', 'EX-PONTE', 'Peça única', 3900, 0, 1),
  ('bau-de-tesouro', 'EX-BAU-1', 'Unidade', 900, 20, 1), ('bau-de-tesouro', 'EX-BAU-5', 'Conjunto com 5', 3900, 4, 2),
  ('torre-de-dados', 'EX-TORRE-MD', 'Cor madeira', 11900, 2, 1), ('torre-de-dados', 'EX-TORRE-PD', 'Cor pedra', 11900, 1, 2),
  ('bandeja-de-dados', 'EX-BANDEJA', '18 × 18 cm', 5400, 6, 1),
  ('porta-cartas', 'EX-CARTAS', 'Dois vãos', 3400, 9, 1),
  ('caixa-de-fichas', 'EX-FICHAS', 'Quatro vãos', 4600, 5, 1)
) v (slug, sku, nome, preco, estoque, ordem) join public.produtos p on p.slug = v.slug;
