ALTER TABLE `technicians` ADD COLUMN `email` VARCHAR(191) NULL, ADD COLUMN `specialty` VARCHAR(120) NULL, ADD COLUMN `pix_key` VARCHAR(120) NULL, ADD COLUMN `hired_at` DATE NULL;
ALTER TABLE `service_order_parts` ADD COLUMN `executed_at` DATETIME(3) NULL, ADD COLUMN `executed_by_technician_id` INTEGER NULL;
