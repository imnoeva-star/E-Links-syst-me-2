BEGIN;

ALTER TABLE clients
    ADD COLUMN IF NOT EXISTS email_opt_in BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE appareils_reparation
    DROP CONSTRAINT IF EXISTS appareils_type_appareil_check,
    ADD CONSTRAINT appareils_type_appareil_check
        CHECK (type_appareil IN ('TELEPHONE', 'TABLETTE', 'ORDINATEUR', 'AUTRE'));

COMMIT;
