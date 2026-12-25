-- Sacolé Lobisomem: estrutura normalizada multi-PDV, vendas e estoque.
-- Aplicada no projeto Supabase ucybpkbdiykuzqteuihh.
-- Mantém products e pdv_users como cadastros centrais já existentes.
-- Os registros legados permanecem temporariamente para compatibilidade durante a troca do app.

create extension if not exists pgcrypto;
create table if not exists public.pdvs (
 id uuid primary key default gen_random_uuid(), nome text not null unique,
 slug text not null unique, ativo boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.estoques (
 id uuid primary key default gen_random_uuid(), nome text not null unique,
 codigo text not null unique, ativo boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.pdv_estoques (
 pdv_id uuid not null references public.pdvs(id),
 estoque_id uuid not null references public.estoques(id),
 estoque_padrao boolean not null default false, primary key(pdv_id,estoque_id)
);
create table if not exists public.pdv_produtos (
 id uuid primary key default gen_random_uuid(),
 pdv_id uuid not null references public.pdvs(id),
 produto_id uuid not null references public.products(id),
 preco_venda numeric(12,2) not null default 0 check(preco_venda>=0),
 ativo boolean not null default true,
 estoque_minimo integer not null default 0 check(estoque_minimo>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(pdv_id,produto_id)
);
create table if not exists public.formas_pagamento (
 id uuid primary key default gen_random_uuid(), codigo text not null unique,
 nome text not null unique, conta_como_recebimento boolean not null default true,
 ativo boolean not null default true
);
create table if not exists public.pdv_formas_pagamento (
 pdv_id uuid not null references public.pdvs(id),
 forma_pagamento_id uuid not null references public.formas_pagamento(id),
 ativo boolean not null default true, primary key(pdv_id,forma_pagamento_id)
);
create table if not exists public.pdv_usuarios (
 pdv_id uuid not null references public.pdvs(id),
 usuario_id uuid not null references public.pdv_users(id),
 primary key(pdv_id,usuario_id)
);
create table if not exists public.tipos_descontos (
 id uuid primary key default gen_random_uuid(), codigo text not null unique,
 nome text not null unique, ativo boolean not null default true,
 exige_pagamento_cortesia boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists public.sequencias_documentos (
 tipo_documento text primary key, prefixo text not null,
 proximo_numero bigint not null default 1 check(proximo_numero>0)
);
create table if not exists public.documentos_movimentacao (
 id uuid primary key default gen_random_uuid(), numero text not null unique,
 tipo_documento text not null, pdv_id uuid references public.pdvs(id),
 usuario_id uuid references public.pdv_users(id), criado_em timestamptz not null default now(),
 observacao text
);
create table if not exists public.vendas (
 id uuid primary key default gen_random_uuid(),
 documento_id uuid not null unique references public.documentos_movimentacao(id),
 pdv_id uuid not null references public.pdvs(id),
 usuario_id uuid not null references public.pdv_users(id),
 data_hora timestamptz not null default now(),
 valor_bruto numeric(12,2) not null check(valor_bruto>=0),
 valor_desconto numeric(12,2) not null default 0 check(valor_desconto>=0),
 valor_total numeric(12,2) not null check(valor_total>=0),
 status text not null default 'confirmada' check(status in ('rascunho','confirmada','cancelada')),
 observacao text
);
create table if not exists public.venda_itens (
 id uuid primary key default gen_random_uuid(), venda_id uuid not null references public.vendas(id),
 produto_id uuid not null references public.products(id), descricao_produto text not null,
 quantidade integer not null check(quantidade>0), preco_unitario numeric(12,2) not null check(preco_unitario>=0),
 valor_desconto numeric(12,2) not null default 0 check(valor_desconto>=0),
 subtotal numeric(12,2) not null check(subtotal>=0)
);
create table if not exists public.venda_descontos (
 id uuid primary key default gen_random_uuid(), venda_id uuid not null references public.vendas(id),
 tipo_desconto_id uuid not null references public.tipos_descontos(id),
 valor numeric(12,2) not null check(valor>0), observacao text
);
create table if not exists public.venda_pagamentos (
 id uuid primary key default gen_random_uuid(), venda_id uuid not null references public.vendas(id),
 forma_pagamento_id uuid not null references public.formas_pagamento(id),
 valor numeric(12,2) not null check(valor>0), created_at timestamptz not null default now()
);
create table if not exists public.tipos_operacao_estoque (
 id uuid primary key default gen_random_uuid(), codigo text not null unique, nome text not null,
 natureza text not null check(natureza in ('entrada','saida','transferencia')), ativo boolean not null default true
);
create table if not exists public.movimentacoes_estoque (
 id uuid primary key default gen_random_uuid(),
 documento_id uuid not null references public.documentos_movimentacao(id),
 produto_id uuid not null references public.products(id),
 tipo_operacao_id uuid not null references public.tipos_operacao_estoque(id),
 estoque_origem_id uuid references public.estoques(id),
 estoque_destino_id uuid references public.estoques(id),
 pdv_id uuid references public.pdvs(id), venda_id uuid references public.vendas(id),
 usuario_id uuid references public.pdv_users(id), quantidade integer not null check(quantidade>0),
 data_hora timestamptz not null default now(), observacao text
);

insert into public.pdvs(nome,slug) values('Loja','loja'),('Cooler','cooler') on conflict(slug) do nothing;
insert into public.estoques(nome,codigo) values('Estoque principal','principal'),('Estoque Cooler','cooler') on conflict(codigo) do nothing;
insert into public.pdv_estoques(pdv_id,estoque_id,estoque_padrao)
select p.id,e.id,true from public.pdvs p cross join public.estoques e
where (p.slug='loja' and e.codigo='principal') or (p.slug='cooler' and e.codigo='cooler') on conflict do nothing;
insert into public.pdv_produtos(pdv_id,produto_id,preco_venda,ativo,estoque_minimo)
select p.id,pr.id,coalesce(s.sale_price,7),pr.available,coalesce(inv.minimum,pr.stock_minimum,0)
from public.pdvs p cross join public.products pr left join public.pdv_settings s on s.id=1
left join public.pdv_locations l on l.slug=p.slug
left join public.pdv_product_inventory inv on inv.product_id=pr.id and inv.location_id=l.id
on conflict(pdv_id,produto_id) do nothing;
insert into public.formas_pagamento(codigo,nome,conta_como_recebimento) values
('DINHEIRO','Dinheiro',true),('PIX','PIX',true),('DEBITO','Cartão débito',true),
('CREDITO','Cartão crédito',true),('MUMBUCA','Mumbuca',true),('CORTESIA','Cortesia',false)
on conflict(codigo) do nothing;
insert into public.pdv_formas_pagamento(pdv_id,forma_pagamento_id,ativo)
select p.id,f.id,(f.codigo<>'CORTESIA' or p.slug='loja') from public.pdvs p cross join public.formas_pagamento f on conflict do nothing;
insert into public.pdv_usuarios(pdv_id,usuario_id)
select p.id,ul.user_id from public.pdvs p join public.pdv_locations l on l.slug=p.slug
join public.pdv_user_locations ul on ul.location_id=l.id on conflict do nothing;
insert into public.tipos_descontos(codigo,nome,exige_pagamento_cortesia)
values('INSTAGRAM','Desconto Instagram',false),('CORTESIA','Desconto Cortesia',true) on conflict(codigo) do nothing;
insert into public.tipos_operacao_estoque(codigo,nome,natureza) values
('ESTOQUE_INICIAL','Estoque inicial','entrada'),('PRODUCAO','Produção','entrada'),
('VENDA','Venda','saida'),('CORTESIA','Cortesia','saida'),('TRANSFERENCIA','Transferência','transferencia'),
('AJUSTE_ENTRADA','Ajuste de entrada','entrada'),('AJUSTE_SAIDA','Ajuste de saída','saida'),('PERDA','Perda','saida')
on conflict(codigo) do nothing;
insert into public.sequencias_documentos(tipo_documento,prefixo,proximo_numero) values
('VENDA','VN-',1),('TRANSFERENCIA','TR-',1),('PRODUCAO','PR-',1),('PERDA','PE-',1),
('AJUSTE','AJ-',1),('ESTOQUE_INICIAL','EI-',1) on conflict(tipo_documento) do nothing;
