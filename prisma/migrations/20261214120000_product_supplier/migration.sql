-- Fornecedor do produto (informativo; aparece no catálogo e na planilha).
ALTER TABLE `products` ADD COLUMN `supplier_id` INTEGER NULL;

CREATE INDEX `products_supplier_id_idx` ON `products`(`supplier_id`);

ALTER TABLE `products` ADD CONSTRAINT `products_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
