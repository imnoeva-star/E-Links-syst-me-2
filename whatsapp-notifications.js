const db = require('./db');

function normalizeRecipientTelephone(value) {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('0') ? `243${digits.slice(1)}` : digits;
}

function isValidRecipientTelephone(value) {
  return /^[1-9]\d{7,14}$/.test(normalizeRecipientTelephone(value));
}

function getConfiguration() {
  const {
    WHATSAPP_ACCESS_TOKEN: accessToken,
    WHATSAPP_PHONE_NUMBER_ID: phoneNumberId,
    WHATSAPP_GRAPH_API_VERSION: apiVersion,
    WHATSAPP_READY_TEMPLATE_NAME: templateName,
  } = process.env;
  if (!accessToken || !phoneNumberId || !apiVersion || !templateName) return null;
  if (!/^v\d+\.\d+$/.test(apiVersion) || !/^[a-zA-Z0-9_]+$/.test(templateName)) {
    throw new Error('Configuration WhatsApp invalide.');
  }
  return {
    accessToken,
    phoneNumberId,
    apiVersion,
    templateName,
    language: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'fr',
  };
}

async function notifyReady(deviceId, accountId) {
  const configuration = getConfiguration();
  if (!configuration) {
    console.warn('Notification WhatsApp ignorée : configuration incomplète.');
    return false;
  }

  const result = await db.query(
    `SELECT c.nom, c.telephone, a.marque, a.modele
     FROM appareils_reparation a
     JOIN clients c ON c.id = a.client_id AND c.account_id = a.account_id
     WHERE a.id = $1 AND a.account_id = $2
       AND a.statut = 'PRET' AND a.archived_at IS NULL
       AND c.whatsapp_opt_in = TRUE`,
    [deviceId, accountId],
  );
  if (!result.rowCount) return false;

  const recipient = normalizeRecipientTelephone(result.rows[0].telephone);
  const deviceName = `${result.rows[0].marque} ${result.rows[0].modele}`.trim();
  const response = await fetch(
    `https://graph.facebook.com/${configuration.apiVersion}/${configuration.phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${configuration.accessToken}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'template',
        template: {
          name: configuration.templateName,
          language: { code: configuration.language },
          components: [{
            type: 'body',
            parameters: [
              { type: 'text', text: result.rows[0].nom || 'client' },
              { type: 'text', text: deviceName },
            ],
          }],
        },
      }),
    },
  );

  if (!response.ok) {
    console.error(`Échec d’envoi WhatsApp « appareil prêt » (HTTP ${response.status}).`);
    return false;
  }
  return true;
}

module.exports = {
  isValidRecipientTelephone,
  normalizeRecipientTelephone,
  notifyReady,
};
