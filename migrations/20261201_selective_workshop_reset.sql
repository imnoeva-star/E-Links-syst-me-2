BEGIN;

CREATE OR REPLACE FUNCTION refuser_modification_acte() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE'
       AND current_setting('atelier.allow_data_reset', TRUE) = OLD.account_id::text THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Un acte d’approbation archivé ne peut pas être modifié ni supprimé';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION refuser_modification_paiement() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE'
       AND current_setting('atelier.allow_data_reset', TRUE) = OLD.account_id::text THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Un paiement enregistré ne peut pas être modifié ni supprimé';
END;
$$ LANGUAGE plpgsql;

COMMIT;
