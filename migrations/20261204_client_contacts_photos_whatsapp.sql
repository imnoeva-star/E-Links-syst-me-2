BEGIN;

ALTER TABLE clients
    ADD COLUMN IF NOT EXISTS email TEXT,
    ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS appareil_photos (
    appareil_id UUID NOT NULL,
    account_id UUID NOT NULL,
    type_photo TEXT NOT NULL CHECK (type_photo IN ('AVANT', 'APRES')),
    image_data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (appareil_id, type_photo),
    CONSTRAINT appareil_photos_appareil_account_fkey
        FOREIGN KEY (appareil_id, account_id)
        REFERENCES appareils_reparation(id, account_id) ON DELETE CASCADE
);

COMMIT;
