-- Agenda Pet: serviços, profissionais, horários, folgas, pets/tutores e agendamentos.
CREATE TABLE `pet_services` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `tenant_id` INTEGER NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `description` TEXT NULL,
  `price` DECIMAL(10, 2) NOT NULL,
  `duration_min` INTEGER NOT NULL DEFAULT 30,
  `species` VARCHAR(191) NOT NULL DEFAULT 'all',
  `price_by_size` JSON NULL,
  `color` VARCHAR(191) NULL,
  `image_url` VARCHAR(191) NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `sort_order` INTEGER NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `pet_services_tenant_id_is_active_idx`(`tenant_id`, `is_active`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `pet_professionals` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `tenant_id` INTEGER NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `photo_url` VARCHAR(191) NULL,
  `specialty` VARCHAR(191) NULL,
  `color` VARCHAR(191) NULL,
  `service_ids` JSON NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `sort_order` INTEGER NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `pet_professionals_tenant_id_is_active_idx`(`tenant_id`, `is_active`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `pet_schedule_settings` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `tenant_id` INTEGER NOT NULL,
  `slot_step_min` INTEGER NOT NULL DEFAULT 30,
  `min_notice_hours` INTEGER NOT NULL DEFAULT 2,
  `max_advance_days` INTEGER NOT NULL DEFAULT 60,
  `auto_confirm` BOOLEAN NOT NULL DEFAULT true,
  `capacity` INTEGER NOT NULL DEFAULT 1,
  `cancel_limit_hours` INTEGER NOT NULL DEFAULT 4,
  `weekly_hours` JSON NOT NULL,
  `page_title` VARCHAR(191) NULL,
  `page_intro` TEXT NULL,
  `cover_url` VARCHAR(191) NULL,
  `accent_color` VARCHAR(191) NULL,
  `booking_enabled` BOOLEAN NOT NULL DEFAULT true,
  `notify_whatsapp` BOOLEAN NOT NULL DEFAULT true,
  `messages` JSON NULL,
  `msg_enabled` JSON NULL,
  `reminder_hours_before` INTEGER NOT NULL DEFAULT 24,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `pet_schedule_settings_tenant_id_key`(`tenant_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `pet_time_off` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `tenant_id` INTEGER NOT NULL,
  `professional_id` INTEGER NULL,
  `start_at` DATETIME(3) NOT NULL,
  `end_at` DATETIME(3) NOT NULL,
  `reason` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `pet_time_off_tenant_id_start_at_idx`(`tenant_id`, `start_at`),
  INDEX `pet_time_off_professional_id_idx`(`professional_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `pet_patients` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `tenant_id` INTEGER NOT NULL,
  `customer_id` INTEGER NULL,
  `tutor_name` VARCHAR(191) NOT NULL,
  `tutor_phone` VARCHAR(191) NOT NULL,
  `tutor_email` VARCHAR(191) NULL,
  `pet_name` VARCHAR(191) NOT NULL,
  `species` VARCHAR(191) NOT NULL DEFAULT 'dog',
  `breed` VARCHAR(191) NULL,
  `size` VARCHAR(191) NOT NULL DEFAULT 'medium',
  `birth_date` DATE NULL,
  `notes` TEXT NULL,
  `photo_url` VARCHAR(191) NULL,
  `allergies` TEXT NULL,
  `weight_kg` DECIMAL(5, 2) NULL,
  `coat_type` VARCHAR(191) NULL,
  `grooming_preferences` TEXT NULL,
  `vaccines_ok` BOOLEAN NULL,
  `vet_notes` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `pet_patients_tenant_id_pet_name_idx`(`tenant_id`, `pet_name`),
  UNIQUE INDEX `pet_patients_tenant_id_tutor_phone_pet_name_key`(`tenant_id`, `tutor_phone`, `pet_name`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `pet_appointments` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `tenant_id` INTEGER NOT NULL,
  `code` VARCHAR(191) NOT NULL,
  `patient_id` INTEGER NOT NULL,
  `service_id` INTEGER NOT NULL,
  `professional_id` INTEGER NULL,
  `start_at` DATETIME(3) NOT NULL,
  `end_at` DATETIME(3) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'confirmed',
  `source` VARCHAR(191) NOT NULL DEFAULT 'public',
  `price` DECIMAL(10, 2) NOT NULL,
  `notes` TEXT NULL,
  `cancel_reason` VARCHAR(191) NULL,
  `cancelled_at` DATETIME(3) NULL,
  `checked_in_at` DATETIME(3) NULL,
  `started_at` DATETIME(3) NULL,
  `ready_at` DATETIME(3) NULL,
  `picked_up_at` DATETIME(3) NULL,
  `record` JSON NULL,
  `before_photo_url` VARCHAR(191) NULL,
  `after_photo_url` VARCHAR(191) NULL,
  `reminder_sent_at` DATETIME(3) NULL,
  `notifications` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `pet_appointments_code_key`(`code`),
  INDEX `pet_appointments_tenant_id_start_at_idx`(`tenant_id`, `start_at`),
  INDEX `pet_appointments_tenant_id_professional_id_start_at_idx`(`tenant_id`, `professional_id`, `start_at`),
  INDEX `pet_appointments_status_reminder_sent_at_start_at_idx`(`status`, `reminder_sent_at`, `start_at`),
  INDEX `pet_appointments_patient_id_idx`(`patient_id`),
  INDEX `pet_appointments_service_id_idx`(`service_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `pet_services` ADD CONSTRAINT `pet_services_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pet_professionals` ADD CONSTRAINT `pet_professionals_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pet_schedule_settings` ADD CONSTRAINT `pet_schedule_settings_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pet_time_off` ADD CONSTRAINT `pet_time_off_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pet_time_off` ADD CONSTRAINT `pet_time_off_professional_id_fkey` FOREIGN KEY (`professional_id`) REFERENCES `pet_professionals`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pet_patients` ADD CONSTRAINT `pet_patients_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pet_appointments` ADD CONSTRAINT `pet_appointments_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `pet_appointments` ADD CONSTRAINT `pet_appointments_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `pet_patients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `pet_appointments` ADD CONSTRAINT `pet_appointments_service_id_fkey` FOREIGN KEY (`service_id`) REFERENCES `pet_services`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `pet_appointments` ADD CONSTRAINT `pet_appointments_professional_id_fkey` FOREIGN KEY (`professional_id`) REFERENCES `pet_professionals`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
