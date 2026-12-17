BEGIN;

ALTER TABLE parametres_atelier
    ADD COLUMN IF NOT EXISTS whatsapp_application TEXT NOT NULL DEFAULT 'WHATSAPP';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'parametres_atelier_whatsapp_application_check'
          AND conrelid = 'parametres_atelier'::regclass
    ) THEN
        ALTER TABLE parametres_atelier
            ADD CONSTRAINT parametres_atelier_whatsapp_application_check
            CHECK (whatsapp_application IN ('WHATSAPP', 'WHATSAPP_BUSINESS'));
    END IF;
END $$;

COMMIT;
