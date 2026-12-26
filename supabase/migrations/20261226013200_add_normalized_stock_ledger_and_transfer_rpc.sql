-- Multi-PDV: saldo materializado por produto/estoque e transferências transacionais.
-- Esta migração é preparada na branch de desenvolvimento; ainda não aplicada ao Supabase.
create table if not exists public.estoque_saldos (
  estoque_id uuid not null references public.estoques(id) on delete restrict,
  produto_id uuid not null references public.products(id) on delete restrict,
  quantidade integer not null default 0 check (quantidade >= 0),
  updated_at timestamptz not null default now(),
  primary key (estoque_id, produto_id)
);

create index if not exists movimentacoes_estoque_produto_data_idx
  on public.movimentacoes_estoque (produto_id, data_hora desc);
create index if not exists movimentacoes_estoque_estoque_data_idx
  on public.movimentacoes_estoque (estoque_origem_id, data_hora desc);

-- Carga inicial idempotente: copia os saldos legados uma única vez por estoque/produto.
-- Não sobrescreve saldo novo em reexecuções da migração.
insert into public.estoque_saldos(estoque_id, produto_id, quantidade)
select pe.estoque_id, inv.product_id, greatest(inv.quantity, 0)
  from public.pdv_product_inventory inv
  join public.pdv_locations l on l.id = inv.location_id
  join public.pdvs p on p.slug = l.slug and p.ativo
  join public.pdv_estoques pe on pe.pdv_id = p.id and pe.estoque_padrao
on conflict (estoque_id, produto_id) do nothing;

-- Mantém o contrato público atual, mas passa a consultar exclusivamente
-- o saldo associado ao PDV solicitado por seu slug (cooler ou loja).
create or replace view public.v_public_menu_products as
select
  p.id,
  p.name,
  p.category,
  p.description,
  p.photo_url,
  p.available,
  p.contains_alcohol,
  p.stock_control_enabled,
  pdv.slug as location_id,
  coalesce(s.quantidade, 0) as stock_quantity,
  pp.estoque_minimo as stock_minimum
from public.products p
join public.pdv_produtos pp
  on pp.produto_id = p.id and pp.ativo
join public.pdvs pdv
  on pdv.id = pp.pdv_id and pdv.ativo
join public.pdv_estoques pe
  on pe.pdv_id = pdv.id and pe.estoque_padrao
join public.estoques e
  on e.id = pe.estoque_id and e.ativo
left join public.estoque_saldos s
  on s.estoque_id = e.id and s.produto_id = p.id
where p.available = true;

alter table public.estoque_saldos enable row level security;

drop policy if exists estoque_saldos_admin_select on public.estoque_saldos;
create policy estoque_saldos_admin_select
  on public.estoque_saldos for select
  to authenticated
  using (private.pdv_is_admin());

-- Função genérica: transfere entre quaisquer dois PDVs que possuam estoques padrão
-- associados. Não contém nomes/IDs fixos de Loja ou Cooler.
create or replace function public.pdv_transferir_estoque(
  p_produto_id uuid,
  p_pdv_origem_id uuid,
  p_pdv_destino_id uuid,
  p_quantidade integer,
  p_observacao text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_estoque_origem uuid;
  v_estoque_destino uuid;
  v_saldo_origem integer;
  v_saldo_destino integer;
  v_tipo uuid;
  v_documento uuid;
  v_numero text;
  v_prefixo text;
  v_numero_seq bigint;
begin
  if v_uid is null or not private.pdv_is_admin() then
    raise exception 'Somente administrador pode transferir estoque.';
  end if;
  if p_quantidade is null or p_quantidade <= 0
     or p_pdv_origem_id = p_pdv_destino_id then
    raise exception 'Parâmetros de transferência inválidos.';
  end if;

  select pe.estoque_id into v_estoque_origem
    from public.pdv_estoques pe
    join public.pdvs p on p.id = pe.pdv_id and p.ativo
   where pe.pdv_id = p_pdv_origem_id and pe.estoque_padrao
   limit 1;
  select pe.estoque_id into v_estoque_destino
    from public.pdv_estoques pe
    join public.pdvs p on p.id = pe.pdv_id and p.ativo
   where pe.pdv_id = p_pdv_destino_id and pe.estoque_padrao
   limit 1;
  if v_estoque_origem is null or v_estoque_destino is null
     or v_estoque_origem = v_estoque_destino then
    raise exception 'PDVs precisam possuir estoques padrão distintos.';
  end if;

  if not exists (
    select 1 from public.pdv_produtos
     where pdv_id = p_pdv_origem_id and produto_id = p_produto_id and ativo
  ) or not exists (
    select 1 from public.pdv_produtos
     where pdv_id = p_pdv_destino_id and produto_id = p_produto_id and ativo
  ) then
    raise exception 'Produto não está associado aos dois PDVs.';
  end if;

  insert into public.estoque_saldos(estoque_id, produto_id, quantidade)
    values (v_estoque_origem, p_produto_id, 0),
           (v_estoque_destino, p_produto_id, 0)
    on conflict (estoque_id, produto_id) do nothing;

  -- Bloqueia ambos os saldos em ordem estável para evitar deadlock
  -- quando duas transferências concorrentes ocorrem em sentidos opostos.
  perform 1
    from public.estoque_saldos
   where produto_id = p_produto_id
     and estoque_id in (v_estoque_origem, v_estoque_destino)
   order by estoque_id
   for update;

  select quantidade into v_saldo_origem
    from public.estoque_saldos
   where estoque_id = v_estoque_origem and produto_id = p_produto_id;
  select quantidade into v_saldo_destino
    from public.estoque_saldos
   where estoque_id = v_estoque_destino and produto_id = p_produto_id;
  if v_saldo_origem < p_quantidade then
    raise exception 'Saldo insuficiente no estoque de origem.';
  end if;

  select id into v_tipo from public.tipos_operacao_estoque
   where codigo = 'TRANSFERENCIA' and ativo;
  if v_tipo is null then raise exception 'Tipo de operação TRANSFERENCIA não cadastrado.'; end if;

  insert into public.sequencias_documentos(tipo_documento,prefixo,proximo_numero)
    values ('TRANSFERENCIA','TR-',1)
    on conflict (tipo_documento) do nothing;
  update public.sequencias_documentos
     set proximo_numero = proximo_numero + 1
   where tipo_documento = 'TRANSFERENCIA'
   returning prefixo, proximo_numero - 1 into v_prefixo, v_numero_seq;
  v_numero := v_prefixo || lpad(v_numero_seq::text, 8, '0');

  insert into public.documentos_movimentacao(numero,tipo_documento,pdv_id,usuario_id,observacao)
    values(v_numero,'TRANSFERENCIA',p_pdv_origem_id,v_uid,coalesce(p_observacao,'Transferência entre PDVs'))
    returning id into v_documento;

  update public.estoque_saldos set quantidade = quantidade - p_quantidade, updated_at = now()
   where estoque_id = v_estoque_origem and produto_id = p_produto_id;
  update public.estoque_saldos set quantidade = quantidade + p_quantidade, updated_at = now()
   where estoque_id = v_estoque_destino and produto_id = p_produto_id;

  insert into public.movimentacoes_estoque(
    documento_id,produto_id,tipo_operacao_id,estoque_origem_id,estoque_destino_id,
    pdv_id,usuario_id,quantidade,observacao
  ) values (
    v_documento,p_produto_id,v_tipo,v_estoque_origem,v_estoque_destino_id,
    p_pdv_origem_id,v_uid,p_quantidade,coalesce(p_observacao,'Transferência entre PDVs')
  );

  return jsonb_build_object(
    'documento',v_numero,'produto_id',p_produto_id,'quantidade',p_quantidade,
    'saldo_origem',v_saldo_origem-p_quantidade,
    'saldo_destino',v_saldo_destino+p_quantidade
  );
end;
$$;

revoke all on function public.pdv_transferir_estoque(uuid,uuid,uuid,integer,text) from public;
grant execute on function public.pdv_transferir_estoque(uuid,uuid,uuid,integer,text) to authenticated;
