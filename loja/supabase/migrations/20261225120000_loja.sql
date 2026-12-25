-- Loja da Taverna: catálogo, carrinho, pedidos, estoque e painel.
-- Regra geral: quem decide preço, estoque e permissão é o banco. O Worker só repassa o login de quem pediu.

create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create schema if not exists private;

-- ───────────── apoio ─────────────

-- Texto sem acento, sem maiúscula e no singular simples, para a busca.
create function private.normal(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select regexp_replace(regexp_replace(
    lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))),
    'oes\M', 'ao', 'g'), '(\w{3,})s\M', '\1', 'g')
$$;

create function private.juntar(t text[]) returns text
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(array_to_string(t, ' '), '')
$$;

-- ───────────── tabelas ─────────────

create table private.papeis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  papel text not null check (papel in ('admin', 'equipe')),
  criado_em timestamptz not null default now()
);

create table public.loja_config (
  id boolean primary key default true check (id),
  aceita_pedidos boolean not null default false,
  demonstracao boolean not null default true
);
insert into public.loja_config default values;

create table public.categorias (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  nome text not null check (length(btrim(nome)) between 2 and 60),
  ordem int not null default 0,
  ativa boolean not null default true
);

create table public.produtos (
  id bigint generated always as identity primary key,
  categoria_id bigint not null references public.categorias (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  nome text not null check (length(btrim(nome)) between 2 and 90),
  resumo text not null default '' check (length(resumo) <= 180),
  descricao text not null default '' check (length(descricao) <= 4000),
  material text not null default '' check (length(material) <= 40),
  escala text not null default '' check (length(escala) <= 40),
  etiquetas text[] not null default '{}' check (cardinality(etiquetas) <= 12),
  ativo boolean not null default false,
  sintetico boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  busca text generated always as (private.normal(
    nome || ' ' || resumo || ' ' || descricao || ' ' || material || ' ' || escala || ' ' || private.juntar(etiquetas)
  )) stored
);
create index on public.produtos (categoria_id);

create table public.variacoes (
  id bigint generated always as identity primary key,
  produto_id bigint not null references public.produtos (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' and length(sku) <= 40),
  nome text not null check (length(btrim(nome)) between 1 and 60),
  preco_centavos int not null check (preco_centavos between 1 and 10000000),
  estoque int not null default 0 check (estoque >= 0),
  ativa boolean not null default true,
  ordem int not null default 0
);
create index on public.variacoes (produto_id);

create table public.imagens_produto (
  id bigint generated always as identity primary key,
  produto_id bigint not null references public.produtos (id) on delete cascade,
  -- 'pecas/x.svg' vem com o site; 'envio/<uuid>.<tipo>' está no Storage.
  caminho text not null check (caminho ~ '^(pecas/[a-z0-9-]+\.svg|envio/[0-9a-f-]{36}\.(jpg|png|webp))$'),
  alt text not null check (length(btrim(alt)) between 3 and 200),
  origem text not null check (length(btrim(origem)) between 3 and 200),
  ordem int not null default 0
);
create index on public.imagens_produto (produto_id);

create table public.carrinho_itens (
  user_id uuid not null references auth.users (id) on delete cascade,
  variacao_id bigint not null references public.variacoes (id) on delete cascade,
  quantidade int not null check (quantidade between 1 and 20),
  primary key (user_id, variacao_id)
);
create index on public.carrinho_itens (variacao_id);

create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity (start with 1001) unique,
  user_id uuid not null references auth.users (id) on delete restrict,
  chave uuid not null,
  itens_pedidos text not null,
  status text not null default 'recebido'
    check (status in ('recebido', 'em_producao', 'pronto', 'entregue', 'cancelado')),
  subtotal_centavos bigint not null check (subtotal_centavos > 0),
  -- Sem provedor de pagamento ligado. Ligar um exige nova migração, de propósito.
  pagamento text not null default 'desativado' check (pagamento = 'desativado'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, chave)
);
create index on public.pedidos (status, criado_em desc);

create table public.pedido_itens (
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  variacao_id bigint not null references public.variacoes (id) on delete restrict,
  sku text not null,
  produto text not null,
  variacao text not null,
  preco_centavos int not null check (preco_centavos > 0),
  quantidade int not null check (quantidade > 0),
  primary key (pedido_id, variacao_id)
);
create index on public.pedido_itens (variacao_id);

create table public.pedido_eventos (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  status text not null,
  nota text not null default '' check (length(nota) <= 300),
  criado_em timestamptz not null default now()
);
create index on public.pedido_eventos (pedido_id);

create table public.movimentos_estoque (
  id bigint generated always as identity primary key,
  variacao_id bigint not null references public.variacoes (id) on delete cascade,
  delta int not null check (delta <> 0),
  saldo int not null check (saldo >= 0),
  motivo text not null check (length(btrim(motivo)) between 3 and 200),
  pedido_id uuid references public.pedidos (id) on delete set null,
  por uuid references auth.users (id) on delete set null,
  chave uuid unique,
  criado_em timestamptz not null default now()
);
create index on public.movimentos_estoque (variacao_id, id desc);
create index on public.movimentos_estoque (pedido_id);
create index on public.movimentos_estoque (por);

create function private.marcar_atualizacao() returns trigger
language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end $$;
create trigger atualizado before update on public.produtos
  for each row execute function private.marcar_atualizacao();
create trigger atualizado before update on public.pedidos
  for each row execute function private.marcar_atualizacao();

-- ───────────── papéis ─────────────

create function private.papel() returns text
language sql stable security definer set search_path = '' as $$
  select papel from private.papeis where user_id = (select auth.uid())
$$;

create function public.meu_papel() returns text
language sql stable set search_path = '' as $$ select private.papel() $$;

create function private.definir_papel(p_email text, p_papel text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_alvo uuid;
begin
  if private.papel() is distinct from 'admin' then
    raise exception 'SEM_PERMISSAO' using errcode = 'PT403';
  end if;
  if p_papel is null or p_papel not in ('admin', 'equipe', 'cliente') then
    raise exception 'PAPEL_INVALIDO' using errcode = 'PT400';
  end if;
  lock table private.papeis in share row exclusive mode;
  select id into v_alvo from auth.users where lower(email) = lower(btrim(p_email));
  if v_alvo is null then raise exception 'CONTA_NAO_ENCONTRADA' using errcode = 'PT404'; end if;
  if p_papel <> 'admin' and not exists (
    select 1 from private.papeis where papel = 'admin' and user_id <> v_alvo
  ) then
    raise exception 'ULTIMO_ADMIN' using errcode = 'PT409';
  end if;
  if p_papel = 'cliente' then
    delete from private.papeis where user_id = v_alvo;
  else
    insert into private.papeis (user_id, papel) values (v_alvo, p_papel)
    on conflict (user_id) do update set papel = excluded.papel;
  end if;
end $$;

create function public.definir_papel(p_email text, p_papel text) returns void
language sql set search_path = '' as $$ select private.definir_papel(p_email, p_papel) $$;

-- ───────────── carrinho e cotação ─────────────

-- Confere a lista vinda de fora e soma linhas repetidas. Só id e quantidade contam; preço enviado é ignorado.
create function private.ler_itens(p_itens jsonb)
returns table (variacao_id bigint, quantidade int)
language plpgsql immutable set search_path = '' as $$
declare e jsonb;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 50 then
    raise exception 'ITENS_INVALIDOS' using errcode = 'PT400';
  end if;
  for e in select * from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(e) <> 'object'
      or coalesce(e ->> 'variacao_id', '') !~ '^[1-9][0-9]{0,14}$'
      or coalesce(e ->> 'quantidade', '') !~ '^([1-9]|1[0-9]|20)$' then
      raise exception 'ITENS_INVALIDOS' using errcode = 'PT400';
    end if;
  end loop;
  return query
    select (x ->> 'variacao_id')::bigint, least(sum((x ->> 'quantidade')::int), 20)::int
    from jsonb_array_elements(p_itens) x group by 1 order by 1;
end $$;

create function public.cotar(p_itens jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with linhas as (
    select i.variacao_id, i.quantidade, v.sku, v.nome as variacao, v.preco_centavos,
      p.nome as produto, p.slug, coalesce(v.estoque, 0) as estoque,
      (select m.caminho from public.imagens_produto m where m.produto_id = p.id order by m.ordem, m.id limit 1) as imagem,
      case when c.id is null then 'indisponivel'
           when v.estoque = 0 then 'sem_estoque'
           when v.estoque < i.quantidade then 'parcial'
           else 'ok' end as situacao
    from private.ler_itens(p_itens) i
    left join public.variacoes v on v.id = i.variacao_id and v.ativa
    left join public.produtos p on p.id = v.produto_id and p.ativo
    left join public.categorias c on c.id = p.categoria_id and c.ativa
  )
  select jsonb_build_object(
    'itens', coalesce(jsonb_agg(case when situacao = 'indisponivel'
      then jsonb_build_object('variacao_id', variacao_id, 'quantidade', quantidade, 'situacao', situacao)
      else to_jsonb(linhas) || jsonb_build_object('total_centavos', preco_centavos::bigint * quantidade) end
      order by variacao_id), '[]'),
    'subtotal_centavos', coalesce(sum(preco_centavos::bigint * quantidade) filter (where situacao = 'ok'), 0),
    'pode_fechar', count(*) > 0 and bool_and(situacao = 'ok')
  ) from linhas
$$;

create function public.guardar_carrinho(p_itens jsonb, p_juntar boolean default false) returns void
language plpgsql set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'ENTRE_NA_CONTA' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtextextended('carrinho' || v_uid::text, 0));
  if not p_juntar then
    delete from public.carrinho_itens where user_id = v_uid;
  end if;
  -- Ao juntar vale a maior quantidade: repetir a chamada não soma duas vezes.
  insert into public.carrinho_itens as c (user_id, variacao_id, quantidade)
    select v_uid, i.variacao_id, i.quantidade
    from private.ler_itens(p_itens) i join public.variacoes v on v.id = i.variacao_id
  on conflict (user_id, variacao_id) do update set quantidade = greatest(c.quantidade, excluded.quantidade);
end $$;

-- ───────────── pedidos ─────────────

create function public.ver_pedido(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'numero', p.numero, 'status', p.status, 'pagamento', p.pagamento,
    'subtotal_centavos', p.subtotal_centavos, 'criado_em', p.criado_em,
    'itens', (select jsonb_agg(jsonb_build_object('sku', i.sku, 'produto', i.produto, 'variacao', i.variacao,
        'preco_centavos', i.preco_centavos, 'quantidade', i.quantidade) order by i.sku)
      from public.pedido_itens i where i.pedido_id = p.id),
    'eventos', (select jsonb_agg(jsonb_build_object('status', e.status, 'nota', e.nota, 'criado_em', e.criado_em) order by e.id)
      from public.pedido_eventos e where e.pedido_id = p.id))
  from public.pedidos p where p.id = p_id
$$;

create function private.criar_pedido(p_chave uuid, p_itens jsonb, p_total_esperado bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_lista text; v_antigo public.pedidos; v_id uuid; v_total bigint; v_faltas jsonb;
begin
  if v_uid is null then raise exception 'ENTRE_NA_CONTA' using errcode = 'PT401'; end if;
  if p_chave is null then raise exception 'CHAVE_AUSENTE' using errcode = 'PT400'; end if;
  select string_agg(variacao_id || 'x' || quantidade, ',' order by variacao_id) into v_lista
    from private.ler_itens(p_itens);
  if v_lista is null then raise exception 'CARRINHO_VAZIO' using errcode = 'PT400'; end if;

  -- Uma compra por vez para cada conta: o segundo clique espera e encontra o pedido já feito.
  perform pg_advisory_xact_lock(hashtextextended('pedido' || v_uid::text, 0));
  select * into v_antigo from public.pedidos where user_id = v_uid and chave = p_chave;
  if found then
    if v_antigo.itens_pedidos <> v_lista then
      raise exception 'CHAVE_COM_OUTROS_ITENS' using errcode = 'PT409';
    end if;
    return v_antigo.id;
  end if;

  if not (select aceita_pedidos from public.loja_config) then
    raise exception 'PEDIDOS_FECHADOS' using errcode = 'PT403';
  end if;
  if (select count(*) from public.pedidos where user_id = v_uid and status = 'recebido') >= 10 then
    raise exception 'MUITOS_PEDIDOS_ABERTOS' using errcode = 'PT429';
  end if;

  -- Trava as variações sempre na mesma ordem, para compras cruzadas não travarem uma à outra.
  perform 1 from public.variacoes v
    where v.id in (select variacao_id from private.ler_itens(p_itens)) order by v.id for update;

  select jsonb_agg(jsonb_build_object('variacao_id', i.variacao_id, 'pedido', i.quantidade,
           'disponivel', case when c.id is null then 0 else v.estoque end))
           filter (where c.id is null or v.estoque < i.quantidade),
         sum(v.preco_centavos::bigint * i.quantidade)
    into v_faltas, v_total
    from private.ler_itens(p_itens) i
    left join public.variacoes v on v.id = i.variacao_id and v.ativa
    left join public.produtos p on p.id = v.produto_id and p.ativo
    left join public.categorias c on c.id = p.categoria_id and c.ativa;
  if v_faltas is not null then
    raise exception 'ESTOQUE_INSUFICIENTE' using errcode = 'PT409', detail = v_faltas::text;
  end if;
  if p_total_esperado is distinct from v_total then
    raise exception 'PRECO_MUDOU' using errcode = 'PT409', detail = jsonb_build_object('subtotal_centavos', v_total)::text;
  end if;

  insert into public.pedidos (user_id, chave, itens_pedidos, subtotal_centavos)
    values (v_uid, p_chave, v_lista, v_total) returning id into v_id;
  insert into public.pedido_itens (pedido_id, variacao_id, sku, produto, variacao, preco_centavos, quantidade)
    select v_id, v.id, v.sku, p.nome, v.nome, v.preco_centavos, i.quantidade
    from private.ler_itens(p_itens) i
    join public.variacoes v on v.id = i.variacao_id join public.produtos p on p.id = v.produto_id;
  with baixa as (
    update public.variacoes v set estoque = v.estoque - i.quantidade
    from private.ler_itens(p_itens) i where v.id = i.variacao_id
    returning v.id, i.quantidade, v.estoque
  )
  insert into public.movimentos_estoque (variacao_id, delta, saldo, motivo, pedido_id, por)
    select id, -quantidade, estoque, 'venda', v_id, v_uid from baixa;
  insert into public.pedido_eventos (pedido_id, status) values (v_id, 'recebido');
  delete from public.carrinho_itens
    where user_id = v_uid and variacao_id in (select variacao_id from private.ler_itens(p_itens));
  return v_id;
end $$;

create function public.criar_pedido(p_chave uuid, p_itens jsonb, p_total_esperado bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  v_id := private.criar_pedido(p_chave, p_itens, p_total_esperado);
  return public.ver_pedido(v_id);
end $$;

create function private.mudar_status(p_id uuid, p_status text, p_nota text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid()); v_equipe boolean := private.papel() is not null; v_p public.pedidos;
begin
  if v_uid is null then raise exception 'ENTRE_NA_CONTA' using errcode = 'PT401'; end if;
  select * into v_p from public.pedidos where id = p_id for update;
  -- Pedido de outra pessoa responde igual a pedido que não existe.
  if not found or not (v_equipe or v_p.user_id = v_uid) then
    raise exception 'PEDIDO_NAO_ENCONTRADO' using errcode = 'PT404';
  end if;
  if not v_equipe and p_status is distinct from 'cancelado' then
    raise exception 'SEM_PERMISSAO' using errcode = 'PT403';
  end if;
  if v_p.status = p_status then return; end if;
  if not coalesce(case v_p.status
      when 'recebido' then p_status in ('em_producao', 'cancelado')
      when 'em_producao' then p_status in ('pronto', 'cancelado') and v_equipe
      when 'pronto' then p_status in ('entregue', 'cancelado') and v_equipe
      else false end, false) then
    raise exception 'MUDANCA_INVALIDA' using errcode = 'PT409', detail = v_p.status;
  end if;
  update public.pedidos set status = p_status where id = p_id;
  insert into public.pedido_eventos (pedido_id, status, nota) values (p_id, p_status, left(coalesce(p_nota, ''), 300));
  if p_status = 'cancelado' then
    perform 1 from public.variacoes v
      where v.id in (select variacao_id from public.pedido_itens where pedido_id = p_id) order by v.id for update;
    with volta as (
      update public.variacoes v set estoque = v.estoque + i.quantidade
      from public.pedido_itens i where i.pedido_id = p_id and v.id = i.variacao_id
      returning v.id, i.quantidade, v.estoque
    )
    insert into public.movimentos_estoque (variacao_id, delta, saldo, motivo, pedido_id, por)
      select id, quantidade, estoque, 'pedido cancelado', p_id, v_uid from volta;
  end if;
end $$;

create function public.mudar_status(p_id uuid, p_status text, p_nota text default '') returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform private.mudar_status(p_id, p_status, p_nota);
  return public.ver_pedido(p_id);
end $$;

-- ───────────── painel ─────────────

create function private.ajustar_estoque(p_variacao bigint, p_delta int, p_motivo text, p_chave uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_saldo int; v_m public.movimentos_estoque;
begin
  if private.papel() is null then raise exception 'SEM_PERMISSAO' using errcode = 'PT403'; end if;
  if p_chave is null or p_delta is null or p_delta = 0 or abs(p_delta) > 100000
     or length(btrim(coalesce(p_motivo, ''))) not between 3 and 200 then
    raise exception 'AJUSTE_INVALIDO' using errcode = 'PT400';
  end if;
  select estoque into v_saldo from public.variacoes where id = p_variacao for update;
  if not found then raise exception 'VARIACAO_NAO_ENCONTRADA' using errcode = 'PT404'; end if;
  select * into v_m from public.movimentos_estoque where chave = p_chave;
  if found then
    if v_m.variacao_id <> p_variacao or v_m.delta <> p_delta then
      raise exception 'CHAVE_COM_OUTRO_AJUSTE' using errcode = 'PT409';
    end if;
    return v_saldo;
  end if;
  if v_saldo + p_delta < 0 then
    raise exception 'ESTOQUE_FICARIA_NEGATIVO' using errcode = 'PT409', detail = v_saldo::text;
  end if;
  update public.variacoes set estoque = estoque + p_delta where id = p_variacao returning estoque into v_saldo;
  insert into public.movimentos_estoque (variacao_id, delta, saldo, motivo, por, chave)
    values (p_variacao, p_delta, v_saldo, btrim(p_motivo), (select auth.uid()), p_chave);
  return v_saldo;
end $$;

create function public.ajustar_estoque(p_variacao bigint, p_delta int, p_motivo text, p_chave uuid) returns int
language sql set search_path = '' as $$ select private.ajustar_estoque(p_variacao, p_delta, p_motivo, p_chave) $$;

create function private.painel_pedidos(p_status text, p_pagina int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.papel() is null then raise exception 'SEM_PERMISSAO' using errcode = 'PT403'; end if;
  return (select jsonb_build_object(
    'total', (select count(*) from public.pedidos where p_status is null or status = p_status),
    'pedidos', coalesce(jsonb_agg(public.ver_pedido(x.id) || jsonb_build_object('email', x.email) order by x.numero desc), '[]'))
    from (select p.id, p.numero, u.email from public.pedidos p join auth.users u on u.id = p.user_id
      where p_status is null or p.status = p_status
      order by p.numero desc limit 20 offset 20 * (greatest(coalesce(p_pagina, 1), 1) - 1)) x);
end $$;

create function public.painel_pedidos(p_status text default null, p_pagina int default 1) returns jsonb
language sql stable set search_path = '' as $$ select private.painel_pedidos(p_status, p_pagina) $$;

-- ───────────── busca do catálogo ─────────────

create function public.buscar_produtos(
  p_q text default '', p_categoria text default null, p_material text default null, p_escala text default null,
  p_min int default null, p_max int default null, p_pronta boolean default false,
  p_ordem text default 'relevancia', p_pagina int default 1
) returns jsonb
language sql stable set search_path = '' as $$
  with palavras as (
    select replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') as w
    from regexp_split_to_table(btrim(private.normal(left(p_q, 80))), '\s+') w where w <> ''
  ), base as (
    select p.id, p.slug, p.nome, p.resumo, p.material, p.escala, p.criado_em, c.slug as cat, c.nome as cat_nome, c.ordem as cat_ordem,
      private.normal(p.nome) as nome_n
    from public.produtos p join public.categorias c on c.id = p.categoria_id and c.ativa
    where p.ativo
      and exists (select 1 from public.variacoes v where v.produto_id = p.id and v.ativa)
      and not exists (
        select 1 from palavras where not (
          p.busca || ' ' || private.normal(c.nome) || ' ' || coalesce((
            select string_agg(private.normal(v.sku || ' ' || v.nome), ' ') from public.variacoes v
            where v.produto_id = p.id and v.ativa), '')
        ) like '%' || w || '%')
  ), achados as (
    select b.*, x.preco, x.preco_maior, x.variacoes, x.estoque,
      (select count(*) from palavras where b.nome_n like '%' || w || '%') as pontos
    from base b cross join lateral (
      -- Preço e pronta entrega têm de valer para a mesma variação.
      select min(v.preco_centavos) as preco, max(v.preco_centavos) as preco_maior, count(*) as variacoes, sum(v.estoque) as estoque
      from public.variacoes v where v.produto_id = b.id and v.ativa
        and (p_min is null or v.preco_centavos >= p_min) and (p_max is null or v.preco_centavos <= p_max)
        and (not coalesce(p_pronta, false) or v.estoque > 0)
    ) x
    where x.variacoes > 0 and (p_categoria is null or b.cat = p_categoria)
      and (p_material is null or b.material = p_material) and (p_escala is null or b.escala = p_escala)
  ), pagina as (
    select a.*, row_number() over (order by
        case when p_ordem = 'menor' then preco end, case when p_ordem = 'maior' then -preco end,
        case when p_ordem = 'novos' then criado_em end desc,
        case when p_ordem = 'relevancia' then pontos end desc, cat_ordem, nome, id) as n
    from achados a order by n limit 12 offset 12 * (greatest(coalesce(p_pagina, 1), 1) - 1)
  )
  select jsonb_build_object(
    'total', (select count(*) from achados),
    'por_pagina', 12,
    'produtos', coalesce((select jsonb_agg(jsonb_build_object('slug', g.slug, 'nome', g.nome, 'resumo', g.resumo,
        'categoria', g.cat_nome, 'material', g.material, 'escala', g.escala, 'preco_centavos', g.preco,
        'varia_preco', g.preco_maior > g.preco, 'pronta', g.estoque > 0,
        'imagem', (select jsonb_build_object('caminho', m.caminho, 'alt', m.alt) from public.imagens_produto m
          where m.produto_id = g.id order by m.ordem, m.id limit 1)) order by g.n) from pagina g), '[]'),
    'filtros', jsonb_build_object(
      'categorias', coalesce((select jsonb_agg(jsonb_build_object('slug', cat, 'nome', cat_nome, 'n', n) order by o, cat)
        from (select cat, cat_nome, min(cat_ordem) as o, count(*) as n from base group by cat, cat_nome) t), '[]'),
      'materiais', coalesce((select jsonb_agg(distinct material) from base where material <> ''), '[]'),
      'escalas', coalesce((select jsonb_agg(distinct escala) from base where escala <> ''), '[]')))
$$;

-- ───────────── permissões ─────────────
-- Primeiro tira tudo (o Supabase libera por padrão), depois concede só o necessário.

revoke all on all tables in schema public, private from public, anon, authenticated;
revoke all on all sequences in schema public, private from public, anon, authenticated;
revoke all on all functions in schema public, private from public, anon, authenticated;
revoke all on schema private from public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

grant usage on schema private to anon, authenticated;
grant execute on function private.normal(text), private.juntar(text[]), private.papel(), private.ler_itens(jsonb),
  public.meu_papel(), public.cotar(jsonb),
  public.buscar_produtos(text, text, text, text, int, int, boolean, text, int) to anon, authenticated;
grant execute on function
  private.criar_pedido(uuid, jsonb, bigint), public.criar_pedido(uuid, jsonb, bigint), public.ver_pedido(uuid),
  private.mudar_status(uuid, text, text), public.mudar_status(uuid, text, text),
  private.ajustar_estoque(bigint, int, text, uuid), public.ajustar_estoque(bigint, int, text, uuid),
  private.painel_pedidos(text, int), public.painel_pedidos(text, int),
  private.definir_papel(text, text), public.definir_papel(text, text),
  public.guardar_carrinho(jsonb, boolean) to authenticated;

grant select on public.loja_config, public.categorias, public.produtos, public.variacoes, public.imagens_produto to anon, authenticated;
grant select, insert, delete on public.carrinho_itens to authenticated;
grant update (quantidade) on public.carrinho_itens to authenticated;
grant select on public.pedidos, public.pedido_itens, public.pedido_eventos, public.movimentos_estoque to authenticated;
grant insert, update, delete on public.categorias, public.produtos, public.imagens_produto to authenticated;
-- Estoque fica de fora: só muda por venda, cancelamento ou ajuste registrado.
grant insert (produto_id, sku, nome, preco_centavos, ativa, ordem), update (sku, nome, preco_centavos, ativa, ordem), delete
  on public.variacoes to authenticated;
grant update (aceita_pedidos, demonstracao) on public.loja_config to authenticated;

alter table private.papeis enable row level security;
alter table public.loja_config enable row level security;
alter table public.categorias enable row level security;
alter table public.produtos enable row level security;
alter table public.variacoes enable row level security;
alter table public.imagens_produto enable row level security;
alter table public.carrinho_itens enable row level security;
alter table public.pedidos enable row level security;
alter table public.pedido_itens enable row level security;
alter table public.pedido_eventos enable row level security;
alter table public.movimentos_estoque enable row level security;

create policy ler on public.loja_config for select to anon, authenticated using (true);
create policy admin_altera on public.loja_config for update to authenticated
  using ((select private.papel()) = 'admin') with check ((select private.papel()) = 'admin');

create policy ler on public.categorias for select to anon, authenticated
  using (ativa or (select private.papel()) is not null);
create policy ler on public.produtos for select to anon, authenticated
  using ((ativo and exists (select 1 from public.categorias c where c.id = categoria_id and c.ativa))
    or (select private.papel()) is not null);
create policy ler on public.variacoes for select to anon, authenticated
  using ((ativa and exists (select 1 from public.produtos p where p.id = produto_id and p.ativo))
    or (select private.papel()) is not null);
create policy ler on public.imagens_produto for select to anon, authenticated
  using (exists (select 1 from public.produtos p where p.id = produto_id));

do $$
declare t text;
begin
  foreach t in array array['categorias', 'produtos', 'variacoes', 'imagens_produto'] loop
    execute format('create policy admin_cria on public.%I for insert to authenticated with check ((select private.papel()) = ''admin'')', t);
    execute format('create policy admin_altera on public.%I for update to authenticated using ((select private.papel()) = ''admin'') with check ((select private.papel()) = ''admin'')', t);
    execute format('create policy admin_exclui on public.%I for delete to authenticated using ((select private.papel()) = ''admin'')', t);
  end loop;
end $$;

create policy dono on public.carrinho_itens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ler on public.pedidos for select to authenticated
  using (user_id = (select auth.uid()) or (select private.papel()) is not null);
create policy ler on public.pedido_itens for select to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id));
create policy ler on public.pedido_eventos for select to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id));
create policy ler on public.movimentos_estoque for select to authenticated
  using ((select private.papel()) is not null);

-- ───────────── imagens enviadas pelo painel ─────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produtos', 'produtos', true, 2097152, '{image/jpeg,image/png,image/webp}');

create policy loja_admin_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'produtos' and name ~ '^envio/[0-9a-f-]{36}\.(jpg|png|webp)$' and (select private.papel()) = 'admin');
create policy loja_admin_ve on storage.objects for select to authenticated
  using (bucket_id = 'produtos' and (select private.papel()) = 'admin');
create policy loja_admin_exclui on storage.objects for delete to authenticated
  using (bucket_id = 'produtos' and (select private.papel()) = 'admin');
