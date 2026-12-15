-- CreateTable
CREATE TABLE `store_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tenant_id` INTEGER NOT NULL,
    `type` VARCHAR(24) NOT NULL,
    `product_id` INTEGER NULL,
    `path` VARCHAR(191) NULL,
    `source` VARCHAR(24) NULL,
    `visitor_id` VARCHAR(40) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `store_events_tenant_id_created_at_idx`(`tenant_id`, `created_at`),
    INDEX `store_events_tenant_id_type_created_at_idx`(`tenant_id`, `type`, `created_at`),
    INDEX `store_events_tenant_id_product_id_type_idx`(`tenant_id`, `product_id`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `store_events` ADD CONSTRAINT `store_events_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
