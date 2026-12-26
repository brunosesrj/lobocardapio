-- Descontos por item ou no total da transação.
-- Migração aditiva: mantém pdv_sales como detalhe de itens e cria cabeçalho apenas
-- para descontos cujo escopo é a compra inteira. Aplicar somente no banco de testes.

ALTER TABLE public.pdv_discount_types
  ADD COLUMN IF NOT EXISTS aplicacao text NOT NULL DEFAULT 'item';

ALTER TABLE public.pdv_discount_types
  DROP CONSTRAINT IF EXISTS pdv_discount_types_aplicacao_check;
ALTER TABLE public.pdv_discount_types
  ADD CONSTRAINT pdv_discount_types_aplicacao_check
  CHECK (aplicacao IN ('item', 'total'));

-- Instagram é explicitamente um desconto por unidade/item.
UPDATE public.pdv_discount_types
SET aplicacao = 'item'
WHERE lower(nome) = 'instagram';

ALTER TABLE public.pdv_sales
  ADD COLUMN IF NOT EXISTS discount_unit_amount numeric(10,2) NOT NULL DEFAULT 0;

ALTER TABLE public.pdv_sales
  DROP CONSTRAINT IF EXISTS pdv_sales_discount_unit_amount_check;
ALTER TABLE public.pdv_sales
  ADD CONSTRAINT pdv_sales_discount_unit_amount_check
  CHECK (discount_unit_amount >= 0);

-- Cabeçalho financeiro da transação: usado somente quando o desconto é global.
CREATE TABLE IF NOT EXISTS public.pdv_sale_transactions (
  transaction_id uuid PRIMARY KEY,
  seller_id uuid NOT NULL REFERENCES public.pdv_users(id) ON DELETE RESTRICT,
  location_id text NOT NULL REFERENCES public.pdv_locations(id) ON DELETE RESTRICT,
  discount_type_id uuid NOT NULL REFERENCES public.pdv_discount_types(id) ON DELETE RESTRICT,
  discount_type_name text NOT NULL,
  discount_application text NOT NULL DEFAULT 'total'
    CHECK (discount_application = 'total'),
  discount_amount numeric(10,2) NOT NULL CHECK (discount_amount > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pdv_sale_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pdv_sale_transactions FROM anon;
GRANT SELECT, INSERT ON TABLE public.pdv_sale_transactions TO authenticated;

DROP POLICY IF EXISTS pdv_sale_transactions_read_own_or_admin ON public.pdv_sale_transactions;
CREATE POLICY pdv_sale_transactions_read_own_or_admin
ON public.pdv_sale_transactions FOR SELECT TO authenticated
USING (seller_id = (SELECT auth.uid()) OR (SELECT private.pdv_is_admin()));

DROP POLICY IF EXISTS pdv_sale_transactions_insert_own_active ON public.pdv_sale_transactions;
CREATE POLICY pdv_sale_transactions_insert_own_active
ON public.pdv_sale_transactions FOR INSERT TO authenticated
WITH CHECK (
  seller_id = (SELECT auth.uid())
  AND (SELECT private.pdv_is_active_user())
  AND EXISTS (
    SELECT 1 FROM public.pdv_user_locations ul
    WHERE ul.user_id = (SELECT auth.uid())
      AND ul.location_id = pdv_sale_transactions.location_id
  )
  AND EXISTS (
    SELECT 1
    FROM public.pdv_discount_types t
    JOIN public.pdv_discount_type_locations a
      ON a.discount_type_id=t.id
     AND a.location_id=pdv_sale_transactions.location_id
    WHERE t.id=pdv_sale_transactions.discount_type_id
      AND t.ativo=true
      AND t.aplicacao='total'
  )
);

-- O trigger BEFORE valida o tipo e a aplicação no servidor; o valor por unidade
-- é multiplicado pela quantidade, sem depender do cálculo do navegador.
CREATE OR REPLACE FUNCTION private.pdv_prepare_sale()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_sale_price numeric(10,2);
  v_cost numeric(10,2);
  v_courtesy_discount numeric(5,2);
  v_commission numeric(10,2);
  v_product_name text;
  v_available boolean;
  v_stock_enabled boolean;
  v_stock_quantity integer;
  v_discount_name text;
  v_discount_application text;
  v_header public.pdv_sale_transactions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR new.seller_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'O vendedor do lançamento deve ser o usuário autenticado.';
  END IF;
  IF NOT private.pdv_is_active_user() THEN RAISE EXCEPTION 'Usuário do PDV inativo.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.pdv_user_locations ul
    WHERE ul.user_id = auth.uid() AND ul.location_id = new.location_id
  ) THEN RAISE EXCEPTION 'Usuário sem acesso a este ponto de venda.'; END IF;
  IF new.quantity IS NULL OR new.quantity < 1 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;

  SELECT p.name,p.available,p.stock_control_enabled,coalesce(i.quantity,0),pp.preco_venda
    INTO v_product_name,v_available,v_stock_enabled,v_stock_quantity,v_sale_price
  FROM public.products p
  JOIN public.pdv_locations l ON l.id=new.location_id
  LEFT JOIN public.pdv_product_inventory i ON i.product_id=p.id AND i.location_id=new.location_id
  JOIN public.pdvs d ON d.slug=new.location_id
  JOIN public.pdv_produtos pp ON pp.produto_id=p.id AND pp.pdv_id=d.id AND pp.ativo=true
  WHERE p.id=new.product_id FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'O sabor não está associado e ativo neste ponto de venda.'; END IF;
  IF v_available IS DISTINCT FROM true THEN RAISE EXCEPTION 'O sabor selecionado não está disponível no catálogo.'; END IF;
  IF v_stock_enabled AND v_stock_quantity < new.quantity THEN
    RAISE EXCEPTION 'Estoque insuficiente neste ponto de venda. Disponível: % unidade(s).',v_stock_quantity;
  END IF;

  SELECT cost_per_unit,courtesy_discount_percent,commission_per_unit
    INTO v_cost,v_courtesy_discount,v_commission
  FROM public.pdv_settings WHERE id=1;
  IF NOT FOUND THEN RAISE EXCEPTION 'As configurações financeiras do PDV ainda não foram inicializadas.'; END IF;
  IF new.sale_type NOT IN ('sale','courtesy') THEN RAISE EXCEPTION 'Tipo de lançamento inválido.'; END IF;
  IF new.sale_type='courtesy' THEN
    IF new.payment_method IS NOT NULL THEN RAISE EXCEPTION 'Cortesia não deve ter forma de pagamento.'; END IF;
    IF new.discount_type_id IS NOT NULL OR coalesce(new.discount_amount,0)<>0
       OR coalesce(new.discount_unit_amount,0)<>0
       OR EXISTS (SELECT 1 FROM public.pdv_sale_transactions h WHERE h.transaction_id=new.transaction_id) THEN
      RAISE EXCEPTION 'Cortesia não pode receber desconto promocional adicional.';
    END IF;
  ELSIF new.payment_method IS NULL OR new.payment_method NOT IN ('dinheiro','pix','cartao') THEN
    RAISE EXCEPTION 'Selecione uma única forma de pagamento válida.';
  END IF;

  new.discount_amount:=coalesce(new.discount_amount,0);
  new.discount_unit_amount:=coalesce(new.discount_unit_amount,0);
  IF new.discount_amount<0 OR new.discount_unit_amount<0 THEN
    RAISE EXCEPTION 'O desconto não pode ser negativo.';
  END IF;

  IF new.discount_type_id IS NOT NULL THEN
    SELECT t.nome,t.aplicacao INTO v_discount_name,v_discount_application
    FROM public.pdv_discount_types t
    JOIN public.pdv_discount_type_locations a
      ON a.discount_type_id=t.id AND a.location_id=new.location_id
    WHERE t.id=new.discount_type_id AND t.ativo=true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Este tipo de desconto não está disponível neste ponto de venda.'; END IF;
    IF v_discount_application<>'item' THEN
      RAISE EXCEPTION 'Desconto no total da compra deve ser gravado no cabeçalho da transação.';
    END IF;
    IF new.sale_type<>'sale' THEN RAISE EXCEPTION 'Descontos promocionais só podem ser aplicados em vendas normais.'; END IF;
    IF new.discount_unit_amount<=0 THEN RAISE EXCEPTION 'Informe o desconto por unidade.'; END IF;
    new.discount_amount:=round(new.discount_unit_amount*new.quantity,2);
    new.discount_type_name:=v_discount_name;
  ELSE
    IF new.discount_amount<>0 OR new.discount_unit_amount<>0 THEN
      RAISE EXCEPTION 'Desconto no item exige um tipo de desconto por item.';
    END IF;
    new.discount_type_name:=NULL;
    IF new.transaction_id IS NOT NULL THEN
      SELECT * INTO v_header FROM public.pdv_sale_transactions h
      WHERE h.transaction_id=new.transaction_id;
      IF FOUND THEN
        IF v_header.seller_id IS DISTINCT FROM new.seller_id
          OR v_header.location_id IS DISTINCT FROM new.location_id
          OR v_header.discount_application<>'total' THEN
          RAISE EXCEPTION 'Cabeçalho de desconto não corresponde à venda.';
        END IF;
        SELECT t.nome INTO v_discount_name
        FROM public.pdv_discount_types t
        JOIN public.pdv_discount_type_locations a
          ON a.discount_type_id=t.id AND a.location_id=new.location_id
        WHERE t.id=v_header.discount_type_id AND t.ativo=true AND t.aplicacao='total';
        IF NOT FOUND THEN RAISE EXCEPTION 'Tipo de desconto total inativo ou não associado a este PDV.'; END IF;
        IF new.sale_type<>'sale' THEN RAISE EXCEPTION 'Cortesia não pode receber desconto no total.'; END IF;
      END IF;
    END IF;
  END IF;

  new.product_name:=v_product_name;
  new.created_at:=now();
  new.discount_percent:=CASE WHEN new.sale_type='courtesy' THEN v_courtesy_discount ELSE 0 END;
  new.unit_price:=round(v_sale_price*(1-new.discount_percent/100),2);
  IF new.discount_unit_amount>new.unit_price THEN
    RAISE EXCEPTION 'O desconto por unidade não pode superar o preço unitário.';
  END IF;
  IF new.discount_amount>round(new.quantity*new.unit_price,2) THEN
    RAISE EXCEPTION 'O desconto não pode superar o subtotal do item.';
  END IF;
  new.unit_cost:=v_cost;
  new.commission_unit:=CASE WHEN new.sale_type='sale' THEN v_commission ELSE 0 END;
  new.total_amount:=round(new.quantity*new.unit_price-new.discount_amount,2);
  new.commission_amount:=new.quantity*new.commission_unit;
  new.transaction_id:=coalesce(new.transaction_id,gen_random_uuid());
  RETURN new;
END;
$function$;

-- Desconto de cabeçalho reduz o total financeiro das linhas proporcionalmente,
-- mas não grava tipo/valor de desconto nas linhas. Isso mantém os relatórios
-- financeiros legados (que somam pdv_sales.total_amount) coerentes.
CREATE OR REPLACE FUNCTION private.pdv_apply_transaction_discount()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.pdv_sale_transactions h
    JOIN (SELECT DISTINCT transaction_id FROM inserted_rows) n USING (transaction_id)
    JOIN public.pdv_sales s ON s.transaction_id=h.transaction_id
    GROUP BY h.transaction_id,h.discount_amount
    HAVING h.discount_amount > sum(s.total_amount)
  ) THEN
    RAISE EXCEPTION 'O desconto total não pode superar o subtotal da compra.';
  END IF;

  WITH line_values AS (
    SELECT s.id,s.transaction_id,s.total_amount AS gross,
      sum(s.total_amount) OVER (PARTITION BY s.transaction_id) AS gross_total,
      row_number() OVER (PARTITION BY s.transaction_id ORDER BY s.id) AS row_num,
      count(*) OVER (PARTITION BY s.transaction_id) AS row_count,
      h.discount_amount
    FROM public.pdv_sales s
    JOIN inserted_rows n ON n.id=s.id
    JOIN public.pdv_sale_transactions h ON h.transaction_id=s.transaction_id
  ), allocations AS (
    SELECT id,
      CASE WHEN row_num=row_count THEN
        round(discount_amount-coalesce(
          sum(round(discount_amount*gross/nullif(gross_total,0),2))
            OVER (PARTITION BY transaction_id ORDER BY id
              ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0),2)
      ELSE round(discount_amount*gross/nullif(gross_total,0),2) END AS allocated
    FROM line_values
  )
  UPDATE public.pdv_sales s
  SET total_amount=round(s.total_amount-a.allocated,2)
  FROM allocations a
  WHERE s.id=a.id;

  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_pdv_apply_transaction_discount ON public.pdv_sales;
CREATE TRIGGER trg_pdv_apply_transaction_discount
AFTER INSERT ON public.pdv_sales
REFERENCING NEW TABLE AS inserted_rows
FOR EACH STATEMENT
EXECUTE FUNCTION private.pdv_apply_transaction_discount();


-- Fonte consultável para relatórios: somente descontos aplicados diretamente às linhas.
CREATE OR REPLACE VIEW public.v_pdv_item_discounts
WITH (security_invoker = true)
AS
SELECT
  s.id AS sale_item_id,
  s.transaction_id,
  s.created_at,
  s.seller_id,
  s.location_id,
  s.product_id,
  s.product_name,
  s.quantity,
  s.discount_type_id,
  s.discount_type_name,
  s.discount_unit_amount,
  s.discount_amount AS item_discount_total
FROM public.pdv_sales s
WHERE s.discount_type_id IS NOT NULL
  AND s.discount_amount > 0;

GRANT SELECT ON public.v_pdv_item_discounts TO authenticated;

-- Snapshot e vínculo do tipo de desconto permanecem no cabeçalho para auditoria.
COMMENT ON TABLE public.pdv_sale_transactions IS
  'Cabeçalho da transação para descontos aplicados uma única vez sobre a compra inteira.';
COMMENT ON COLUMN public.pdv_sales.discount_unit_amount IS
  'Valor de desconto por unidade quando o tipo aplicado tem escopo item; discount_amount guarda o total da linha.';
