const assert = require('node:assert/strict');
const { test } = require('node:test');
const db = require('../db');
const email = require('../email');

const originalQuery = db.query;
const originalEmailConfigured = email.emailDeliveryConfigured;
const originalSendReadyEmail = email.sendRepairReadyEmail;
const sentEmails = [];

email.emailDeliveryConfigured = () => true;
email.sendRepairReadyEmail = async (...args) => {
  sentEmails.push(args);
  return true;
};
const { notifyReady } = require('../email-notifications');

test('ready email is sent only for opted-in clients with an email address', async () => {
  let optedIn = false;
  db.query = async (sql, values) => {
    assert.match(sql, /a\.statut = 'PRET'/);
    assert.match(sql, /c\.email_opt_in = TRUE/);
    assert.deepEqual(values, ['device-id', 'account-id']);
    return {
      rows: optedIn
        ? [{ nom: 'Client', email: 'client@example.com', marque: 'Tecno', modele: 'Spark' }]
        : [],
      rowCount: optedIn ? 1 : 0,
    };
  };

  try {
    assert.equal(await notifyReady('device-id', 'account-id'), false);
    assert.equal(sentEmails.length, 0);

    optedIn = true;
    assert.equal(await notifyReady('device-id', 'account-id'), true);
    assert.deepEqual(sentEmails, [['client@example.com', 'Client', 'Tecno Spark']]);
  } finally {
    db.query = originalQuery;
    email.emailDeliveryConfigured = originalEmailConfigured;
    email.sendRepairReadyEmail = originalSendReadyEmail;
  }
});
