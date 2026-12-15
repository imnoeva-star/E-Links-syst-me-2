BEGIN;

ALTER TABLE appareils_reparation
    DROP CONSTRAINT IF EXISTS appareils_prix_devise_check;

ALTER TABLE appareils_reparation
    ADD CONSTRAINT appareils_prix_devise_check
    CHECK (prix_devise IN ('USD', 'CDF', 'EUR'));

COMMIT;
