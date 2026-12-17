BEGIN;

ALTER TABLE appareils_reparation
    ADD COLUMN IF NOT EXISTS imei TEXT;

ALTER TABLE parametres_atelier
    ADD COLUMN IF NOT EXISTS whatsapp_numero_atelier TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'appareils_imei_check'
          AND conrelid = 'appareils_reparation'::regclass
    ) THEN
        ALTER TABLE appareils_reparation
            ADD CONSTRAINT appareils_imei_check CHECK (
                imei IS NULL OR (
                    type_appareil IN ('TELEPHONE', 'TABLETTE')
                    AND imei ~ '^[0-9]{15}$'
                )
            );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'parametres_atelier_whatsapp_check'
          AND conrelid = 'parametres_atelier'::regclass
    ) THEN
        ALTER TABLE parametres_atelier
            ADD CONSTRAINT parametres_atelier_whatsapp_check CHECK (
                whatsapp_numero_atelier IS NULL OR
                whatsapp_numero_atelier ~ '^[1-9][0-9]{7,14}$'
            );
    END IF;
END $$;

COMMIT;
