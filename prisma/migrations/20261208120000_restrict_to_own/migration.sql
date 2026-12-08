ALTER TABLE `sellers` ADD COLUMN `restrict_to_own` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `technicians` ADD COLUMN `restrict_to_own` BOOLEAN NOT NULL DEFAULT false;
