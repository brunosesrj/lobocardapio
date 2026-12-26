# Sacolé Lobisomem — status técnico Loja/Cooler

Atualizado em 26/12/2026. Branch de trabalho: `feature/loja-cooler-multi-pdv`.

## Proteções do projeto

- Trabalhar somente nesta branch.
- Não alterar nem substituir a versão original da branch `main`.
- Não publicar em produção nem mesclar a branch sem autorização explícita.
- Preservar o cardápio atual do Cooler e seu endereço/QR Code.
- Não remover tabelas legadas enquanto o backfill e os testes de equivalência não estiverem concluídos.

## O que está presente

- `index.html` continua sendo o cardápio público do Cooler.
- `loja.html` é o novo cardápio público da Loja.
- `assets/js/public/main.js` identifica o ponto pelo caminho e consulta `v_public_menu_products` filtrando `location_id`.
- O cardápio ordena disponíveis antes dos esgotados e usa o ranking semanal de vendas.
- O cadastro administrativo agora inclui ponto de venda, saldo inicial e estoque mínimo/reposição.
- Ao cadastrar produto, o saldo inicial é lançado no ponto selecionado e o outro ponto recebe saldo zero; a movimentação inicial é registrada no histórico.
- Em edição, o saldo inicial fica bloqueado para evitar que a edição do cadastro altere o saldo existente.

## Situação encontrada no banco

O projeto Supabase `sacole-lobisomem-bambui` tem 14 produtos e duas localizações legadas (`loja` e `cooler`). Na consulta de 26/12/2026:
- Cooler: 14 produtos, 10 com saldo positivo e 4 sem saldo.
- Loja: 14 produtos, todos com saldo zero. O cardápio da Loja, portanto, deverá mostrar os itens como esgotados até a entrada de estoque.

A estrutura normalizada já existe (`pdvs`, `estoques`, `pdv_estoques`, `pdv_produtos`, `vendas`, `venda_itens`, `movimentacoes_estoque` e `documentos_movimentacao`). Porém, as tabelas normalizadas de vendas e movimentações ainda estão vazias. O controlador administrativo e as RPCs operacionais ainda usam as tabelas legadas `pdv_product_inventory`, `pdv_sales` e `pdv_inventory_movements`.

## Pendências obrigatórias antes de concluir

1. Mapear os relacionamentos e regras de negócio das tabelas legadas e normalizadas.
2. Fazer backfill auditável do histórico, agrupando linhas por `transaction_id`, sem duplicar vendas, com conciliação de totais, cortesias, comissões e estoques.
3. Migrar vendas, baixas de estoque, transferências, devolução parcial e devolução total para operações transacionais no modelo normalizado.
4. Atualizar relatórios de repasse e desempenho para consultar a fonte normalizada.
5. Atualizar o cardápio público para consultar uma view segura baseada no relacionamento PDV/estoque normalizado.
6. Testar RLS para anônimo, administrador e parceiro; revisar funções SECURITY DEFINER e políticas permissivas duplicadas.
7. Executar testes de regressão: login/logout, cadastro/edição, saldo inicial, estoque mínimo, venda, cortesia, falta de saldo, transferência, devolução, relatórios e os dois cardápios.
8. Só depois de conciliar os resultados, planejar a desativação das tabelas legadas. Não apagar dados nem estruturas antigas antes disso.

## Validação de entrega

- A verificação Vercel do commit de código mais recente retornou sucesso.
- Isso não significa que o fluxo completo esteja homologado.
- Nenhuma publicação em produção ou merge na `main` foi autorizado ou realizado nesta etapa.
