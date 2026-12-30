-- Sem juros até N parcelas no crédito: a taxa da maquininha só é repassada ao cliente depois dessa parcela. 0 = sem corte.
ALTER TABLE `tenants` ADD COLUMN `interest_free_installments` INTEGER NOT NULL DEFAULT 0;
