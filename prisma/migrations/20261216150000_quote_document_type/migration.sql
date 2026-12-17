-- Tipo do documento do orcamento: 'orcamento' (padrao) ou 'lista_materiais'.
ALTER TABLE `quotes` ADD COLUMN `document_type` VARCHAR(20) NOT NULL DEFAULT 'orcamento';
