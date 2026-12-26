# Sacolé Lobisomem — status técnico Loja/Cooler

Atualizado em 26/12/2026. Branch de trabalho: `feature/loja-cooler-multi-pdv`.

## Proteções do projeto

- Trabalhar somente nesta branch.
- Não alterar nem substituir a versão original da branch `main`.
- Não publicar em produção nem mesclar a branch sem autorização explícita.
- Preservar o cardápio atual do Cooler e seu endereço/QR Code.
- Não remover tabelas legadas enquanto o backfill e os testes de equivalência não estiverem concluídos.

## Arquitetura de cadastro e associação

- Cadastro geral em `products`: nome, categoria, descrição, foto, disponibilidade e indicação de álcool.
- Associação por PDV em `pdv_produtos`: relação `pdv_id + produto_id`, preço de venda, mínimo de estoque e indicador ativo.
- Um produto novo não é associado automaticamente a Loja nem Cooler.
- A tela administrativa “Associação de produtos” permite selecionar Loja/Cooler, associar/desassociar produtos e configurar preço e mínimo por ponto.
- Desassociar é soft-disable (`ativo=false`); a linha e o histórico permanecem.
- Saldo inicial só é lançado ao criar a associação sem saldo prévio. Se já existir saldo, a tela impede sobrescrever; ajustes posteriores devem ser feitos pelo módulo Estoque.
- O cadastro geral não contém mais campos de PDV, saldo inicial ou mínimo.

## Cardápios públicos

- `index.html` continua sendo o cardápio público do Cooler.
- `loja.html` é o cardápio público exclusivo da Loja.
- `assets/js/public/main.js` identifica o ponto pelo caminho e consulta `v_public_menu_products` filtrando `location_id`.
- A view pública agora exige associação ativa em `pdv_produtos`; cada cardápio só recebe produtos associados ao seu PDV.
- O cardápio mantém o comportamento de esgotado e aviso 18+; não exibe preços.

## Vendas e estoque — estado da transição

- O PDV administrativo carrega apenas produtos associados e ativos no ponto selecionado.
- O preço exibido no carrinho vem da associação produto/PDV.
- A função `private.pdv_prepare_sale` valida associação ativa e usa `pdv_produtos.preco_venda` para calcular a venda/cortesia. O desconto de cortesia e a comissão continuam usando as configurações financeiras atuais.
- O saldo operacional e o histórico de movimentos ainda estão em `pdv_product_inventory` e `pdv_inventory_movements`. Não foram apagados nem migrados nesta etapa.
- O módulo Estoque ainda usa essas tabelas legadas. A estrutura normalizada `estoques`, `pdv_estoques`, `vendas`, `venda_itens` e `movimentacoes_estoque` ainda precisa de integração completa antes de ser declarada fonte operacional única.

## Banco e segurança

- Consulta atual: 14 produtos cadastrados; 14 associações ativas para Cooler e 14 para Loja.
- A view `v_public_menu_products` retornou 14 produtos para cada ponto.
- Os preços existentes nas associações foram preservados (R$ 7,00 na consulta anterior à alteração).
- Policies de escrita em `pdv_produtos` e `pdvs` foram restringidas ao administrador; leitura autenticada foi mantida.
- As tabelas legadas permanecem para preservar saldos, movimentos e vendas já registrados.

## Pendências obrigatórias antes de concluir

1. Executar testes funcionais autenticados da tela de associação (criar, editar preço/mínimo, desassociar e reativar) com perfis de administrador e parceiro.
2. Validar no ambiente de preview a venda normal e cortesia com preços diferentes entre Loja e Cooler, inclusive desconto, comissão e total gravado.
3. Migrar saldo, movimentos, vendas e transferências para as tabelas normalizadas em operações transacionais, com conciliação por produto, PDV, período, `transaction_id`, cortesia, comissão e total.
4. Atualizar relatórios de repasse e desempenho para consultar a fonte normalizada.
5. Testar RLS para anônimo, administrador e parceiro; revisar todas as funções `SECURITY DEFINER`.
6. Executar regressão: login/logout, cadastro/edição, associação, saldo inicial, mínimo, venda, cortesia, falta de saldo, transferência, devolução parcial/total, relatórios e os dois cardápios.
7. Só depois de conciliar os resultados, planejar a desativação das tabelas legadas. Não apagar dados nem estruturas antigas antes disso.

## Validação de entrega

- O compare entre `main` e `feature/loja-cooler-multi-pdv` confirmou a branch à frente e sem commits pendentes de integração (27 commits à frente, 0 atrás na última consulta).
- A verificação Vercel do commit de código consultado retornou sucesso; isso não substitui homologação funcional.
- Nenhuma publicação em produção ou merge na `main` foi autorizado ou realizado nesta etapa.


## Cadastro de estoques físicos — 26/12/2026

- Adicionada a aba administrativa **Cadastro de estoques**.
- Permite cadastrar local físico com nome e código, vinculá-lo à Loja ou ao Cooler, marcar o vínculo como padrão e ativar/desativar o local.
- A tela lista os locais existentes e seus vínculos com os PDVs.
- A tabela `estoques` e a relação `pdv_estoques` já existiam e continham os locais-base “Estoque principal” (Loja) e “Estoque Cooler” (Cooler); foram reutilizadas, sem duplicar esses registros.
- RLS ajustada: leitura para usuários autenticados; escrita somente para administrador via `private.pdv_is_admin()`.
- **Limitação intencional nesta etapa:** a tela cadastra locais e vínculos, mas não distribui quantidades entre vários freezers. O saldo operacional continua no modelo legado por PDV (`pdv_product_inventory`) até a migração transacional e conciliação. Não houve alteração dos saldos existentes.
- JavaScript passou por verificação sintática. Preview Vercel da branch chegou a READY. Ainda falta teste funcional autenticado das ações de cadastro/vínculo/desativação e teste de regressão do PDV.
- Nenhum merge na `main` ou publicação em produção foi realizado.


## Tipos de desconto por PDV — 26/12/2026

- Criadas as tabelas `pdv_discount_types` e `pdv_discount_type_locations`, com RLS: leitura autenticada e escrita exclusiva de administrador via `private.pdv_is_admin()`.
- Cadastrado o tipo **Instagram**, ativo e associado inicialmente somente ao `cooler`.
- A aba administrativa **Tipos de desconto** permite cadastrar novos motivos e associar/desassociar cada tipo à Loja e/ou Cooler, além de ativar/desativar.
- Na frente de caixa, o seletor e campo monetário só aparecem quando o PDV atual possui ao menos um tipo de desconto ativo associado. O operador informa o valor em reais no fechamento.
- O valor é distribuído entre os itens do carrinho e persistido em `pdv_sales.discount_amount`, com tipo e nome de desconto registrados. O trigger valida no servidor se o tipo está ativo e associado ao PDV, impede desconto sem tipo, valor negativo ou maior que o subtotal e impede combinar com cortesia.
- O preço de venda do produto não é alterado. A soma líquida de cada linha é persistida em `total_amount`.
- JavaScript passou pela verificação sintática. Falta teste funcional autenticado de ponta a ponta (desconto parcial, limite de subtotal, mudança de PDV, retry idempotente, relatório e cortesia). Não houve merge na `main` nem publicação em produção.

## Aplicação de descontos por item ou por compra — 26/12/2026

- O cadastro de tipos de desconto passa a exigir o escopo de aplicação: `item` (valor por unidade, multiplicado pela quantidade) ou `total` (um valor único para a transação).
- O tipo **Instagram** permanece associado somente ao Cooler e é configurado como `item`.
- Para descontos por item, `pdv_sales.discount_type_id` identifica o tipo no registro do item; `discount_unit_amount` guarda o valor por unidade e `discount_amount` guarda o valor total descontado daquela linha (valor unitário × quantidade). O trigger valida o escopo e calcula o total no servidor.
- Para descontos sobre o total da compra, o novo cabeçalho `pdv_sale_transactions` guarda o tipo, snapshot do nome, valor total, vendedor e PDV. As linhas em `pdv_sales` não recebem tipo nem valor de desconto individual; um trigger de instrução distribui apenas o efeito financeiro em `total_amount`, para manter as somas financeiras existentes coerentes.
- Criada a migração `supabase/migrations/20261226130000_discount_application_scope.sql` com coluna de aplicação, cabeçalho transacional, RLS, constraints e triggers. **A migração ainda não foi aplicada ao projeto Supabase hospedado**, para não alterar um banco que possa estar ligado à produção antes de confirmar um ambiente isolado de testes.
- Atualizada a interface administrativa e a frente de caixa para mostrar o campo conforme a aplicação escolhida.
- Adicionada a view `v_pdv_item_discounts` (na migração) e uma seção no relatório de desempenho para consultar tipo de desconto, sabor, PDV, unidades beneficiadas, desconto médio por unidade e valor concedido. Descontos do tipo `total` ficam fora desse relatório de itens, como solicitado.
- Validação SQL transacional executada com vendedor ativo e produto real do Cooler dentro de subtransações revertidas: desconto Instagram por item (3 unidades × R$ 1,00 → R$ 3,00 de desconto e R$ 18,00 líquidos) e desconto total (R$ 5,00 no cabeçalho, sem metadados de desconto na linha e R$ 16,00 líquidos). Os testes foram revertidos; estoque retornou ao saldo anterior e nenhum registro de teste permaneceu.
- Verificado no banco: Instagram continua `item` e associado somente ao Cooler; coluna, tabela, view e trigger de aplicação total existem. JavaScript passou parse. Preview Vercel do commit `7028542` ficou `READY`.
- Pendente: teste autenticado na interface real, fluxo completo de retry/idempotência no navegador e conferência visual dos relatórios. Nenhuma publicação em produção ou merge na `main` foi autorizado.



## Transferência parcial em lote entre Loja e Cooler — 26/12/2026

- Substituído o botão de transferência individual por uma tela única de transferência em lote.
- O administrador escolhe origem e destino, visualiza o saldo disponível por sabor e informa a quantidade desejada em cada linha; zero significa não transferir aquele sabor.
- A confirmação envia todos os sabores em uma única chamada transacional. Se qualquer item estiver sem saldo suficiente ou inválido, a operação inteira é revertida.
- A RPC `pdv_transfer_stock_batch` atualiza os dois saldos e registra os movimentos de saída/entrada para cada sabor. A direção Cooler → Loja registra devolução; Loja → Cooler registra transferência.
- A tela permite transferências parciais e não exige esvaziar o estoque de origem. O histórico mantém cada sabor como movimento individual.
- Migração aplicada no Supabase principal. Código implementado na branch `feature/loja-cooler-multi-pdv`; JavaScript validado sintaticamente. Ainda falta homologação autenticada da tela e do fluxo de transferência no preview.
- Nenhum merge na `main` ou deploy de produção realizado.


## Gestão de estoque por subtelas e entrada por produção — 26/12/2026

- O módulo Estoque foi reorganizado em subtelas: Visão geral, Entrada por produção, Transferências, Ajuste de saldo e Histórico.
- Entrada por produção: seleciona sabor, quantidade produzida e observação opcional; a RPC soma ao saldo do estoque selecionado e registra movimento próprio `production`, com saldo anterior/posterior, responsável e data.
- Transferências agora ficam em subtela dedicada, com origem/destino e quantidades parciais por sabor; confirmação em lote atômico.
- Ajuste de saldo exige motivo e registra a diferença como movimento `adjustment`; o mínimo pode ser atualizado junto. A edição direta de quantidade foi removida do caminho normal e a função de gravação usa RPC auditada.
- Migrações aplicadas ao Supabase principal: `production_entries_and_inventory_adjustments` e correção de schema de autenticação das RPCs. O movimento `production` foi adicionado à constraint.
- HTML sem IDs duplicados; JavaScript passou verificação sintática. Ainda falta homologação autenticada das operações e do histórico no preview.
- Sem merge na `main` ou publicação em produção.
