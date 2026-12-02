ALTER TABLE whatsapp_workspaces ADD COLUMN daily_report_phone VARCHAR(191) NULL, ADD COLUMN daily_report_enabled BOOLEAN NOT NULL DEFAULT false;
