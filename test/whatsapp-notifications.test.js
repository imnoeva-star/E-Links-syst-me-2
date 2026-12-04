const assert = require('node:assert/strict');
const { test } = require('node:test');
const db = require('../db');
const {
  isValidRecipientTelephone,
  normalizeRecipientTelephone,
  notifyReady,
} = require('../whatsapp-notifications');

const configurationKeys = [
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_GRAPH_API_VERSION',
  'WHATSAPP_READY_TEMPLATE_NAME',
  'WHATSAPP_TEMPLATE_LANGUAGE',
];

test('local Congolese numbers are normalized for WhatsApp delivery', () => {
  assert.equal(normalizeRecipientTelephone('0812 345 678'), '243812345678');
  assert.equal(isValidRecipientTelephone('0812 345 678'), true);
  assert.equal(isValidRecipientTelephone('+243 812 345 678'), true);
  assert.equal(isValidRecipientTelephone('123'), false);
});

function saveEnvironment() {
  return Object.fromEntries(configurationKeys.map((key) => [key, process.env[key]]));
}

function restoreEnvironment(values) {
  configurationKeys.forEach((key) => {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  });
}

test('ready notifications use the approved Meta template and the opted-in client number', async () => {
  const previousEnvironment = saveEnvironment();
  const previousQuery = db.query;
  const previousFetch = global.fetch;
  Object.assign(process.env, {
    WHATSAPP_ACCESS_TOKEN: 'test-token',
    WHATSAPP_PHONE_NUMBER_ID: '123456789',
    WHATSAPP_GRAPH_API_VERSION: 'v22.0',
    WHATSAPP_READY_TEMPLATE_NAME: 'appareil_pret',
    WHATSAPP_TEMPLATE_LANGUAGE: 'fr',
  });
  let request;
  db.query = async (sql, values) => {
    assert.match(sql, /whatsapp_opt_in = TRUE/);
    assert.deepEqual(values, ['device-1', 'account-1']);
    return {
      rowCount: 1,
      rows: [{
        nom: 'Client',
        telephone: '+243 812 345 678',
        marque: 'Tecno',
        modele: 'Spark 10',
      }],
    };
  };
  global.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true };
  };

  try {
    assert.equal(await notifyReady('device-1', 'account-1'), true);
    assert.equal(request.url, 'https://graph.facebook.com/v22.0/123456789/messages');
    assert.equal(request.options.headers.Authorization, 'Bearer test-token');
    assert.deepEqual(JSON.parse(request.options.body), {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '243812345678',
      type: 'template',
      template: {
        name: 'appareil_pret',
        language: { code: 'fr' },
        components: [{
          type: 'body',
          parameters: [
            { type: 'text', text: 'Client' },
            { type: 'text', text: 'Tecno Spark 10' },
          ],
        }],
      },
    });
  } finally {
    db.query = previousQuery;
    global.fetch = previousFetch;
    restoreEnvironment(previousEnvironment);
  }
});

test('ready notifications are skipped when the client has not opted in', async () => {
  const previousEnvironment = saveEnvironment();
  const previousQuery = db.query;
  const previousFetch = global.fetch;
  Object.assign(process.env, {
    WHATSAPP_ACCESS_TOKEN: 'test-token',
    WHATSAPP_PHONE_NUMBER_ID: '123456789',
    WHATSAPP_GRAPH_API_VERSION: 'v22.0',
    WHATSAPP_READY_TEMPLATE_NAME: 'appareil_pret',
    WHATSAPP_TEMPLATE_LANGUAGE: 'fr',
  });
  let sent = false;
  db.query = async () => ({ rowCount: 0, rows: [] });
  global.fetch = async () => {
    sent = true;
    return { ok: true };
  };

  try {
    assert.equal(await notifyReady('device-1', 'account-1'), false);
    assert.equal(sent, false);
  } finally {
    db.query = previousQuery;
    global.fetch = previousFetch;
    restoreEnvironment(previousEnvironment);
  }
});
