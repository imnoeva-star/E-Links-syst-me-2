const db = require('./db');
const { emailDeliveryConfigured, sendRepairReadyEmail } = require('./email');

async function notifyReady(deviceId, accountId) {
  const result = await db.query(
    `SELECT c.nom, c.email, c.email_opt_in, a.marque, a.modele
     FROM appareils_reparation a
     JOIN clients c ON c.id = a.client_id AND c.account_id = a.account_id
     WHERE a.id = $1 AND a.account_id = $2
       AND a.statut = 'PRET' AND a.archived_at IS NULL
       AND c.email_opt_in = TRUE AND c.email IS NOT NULL`,
    [deviceId, accountId],
  );
  if (!result.rowCount) return false;
  if (!emailDeliveryConfigured()) {
    console.warn('E-mail « appareil prêt » non envoyé : configuration SMTP incomplète.');
    return false;
  }

  const { nom, email, marque, modele } = result.rows[0];
  return sendRepairReadyEmail(email, nom, `${marque} ${modele}`.trim());
}

module.exports = { notifyReady };
