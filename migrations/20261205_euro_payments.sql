BEGIN;

ALTER TABLE paiements
    DROP CONSTRAINT IF EXISTS paiements_devise_check;

ALTER TABLE paiements
    ADD CONSTRAINT paiements_devise_check
    CHECK (devise IN ('USD', 'CDF', 'EUR'));

COMMIT;
