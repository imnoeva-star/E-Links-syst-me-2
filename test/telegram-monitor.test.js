const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createTelegramMonitor } = require('../telegram-monitor');

function createTelegramFetch(calls, chat = { id: 12345, type: 'private' }) {
  return async (url, options) => {
    const method = url.split('/').pop();
    const payload = JSON.parse(options.body);
    calls.push({ method, payload });
    const result = method === 'getChat' ? chat : { message_id: calls.length };
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result }),
    };
  };
}

function createResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
    sendStatus(code) {
      this.statusCode = code;
      this.ended = true;
      return this;
    },
  };
}

const config = {
  TELEGRAM_BOT_TOKEN: '123456:example_token',
  TELEGRAM_CHAT_ID: '12345',
  TELEGRAM_WEBHOOK_SECRET: 'example_webhook_secret',
  APP_BASE_URL: 'https://atelier.example',
};

test('Telegram monitoring only enables a private authorized chat and registers a secret webhook', async () => {
  const calls = [];
  const monitor = createTelegramMonitor({
    env: config,
    fetchImpl: createTelegramFetch(calls),
    logger: { warn() {}, error() {} },
  });

  assert.equal(await monitor.initialize(), true);
  assert.deepEqual(calls.map(({ method }) => method), ['getChat', 'setWebhook', 'sendMessage']);
  assert.equal(calls[1].payload.url, 'https://atelier.example/api/telegram/webhook');
  assert.equal(calls[1].payload.secret_token, config.TELEGRAM_WEBHOOK_SECRET);

  assert.equal(await monitor.notifyWorkshopCode('atelier@example.com', '123456'), true);
  assert.match(calls[3].payload.text, /123456/);
  assert.match(calls[3].payload.text, /Valable 3 minutes/);
  assert.equal(calls[3].payload.parse_mode, undefined);
  assert.equal(await monitor.notifyPayment(), true);
  assert.match(calls[4].payload.text, /paiement a été enregistré/);
  assert.doesNotMatch(calls[4].payload.text, /USD|CDF|atelier@example\.com/);
});

test('Telegram monitoring refuses group chats and does not send their activation codes', async () => {
  const calls = [];
  const monitor = createTelegramMonitor({
    env: config,
    fetchImpl: createTelegramFetch(calls, { id: -12345, type: 'group' }),
    logger: { warn() {}, error() {} },
  });

  assert.equal(await monitor.initialize(), false);
  assert.equal(await monitor.notifyWorkshopCode('atelier@example.com', '123456'), false);
  assert.deepEqual(calls.map(({ method }) => method), ['getChat']);
});

test('Telegram webhook accepts status only from the authorized private chat and secret', async () => {
  const calls = [];
  let databaseQueries = 0;
  const monitor = createTelegramMonitor({
    env: config,
    fetchImpl: createTelegramFetch(calls),
    database: {
      async query(sql) {
        databaseQueries += 1;
        assert.equal(sql, 'SELECT 1');
      },
    },
    logger: { warn() {}, error() {} },
  });
  await monitor.initialize();

  const unauthorizedResponse = createResponse();
  await monitor.handleWebhook({
    get: () => 'wrong-secret',
    body: { message: { chat: { id: 12345, type: 'private' }, text: '/status' } },
  }, unauthorizedResponse);
  assert.equal(unauthorizedResponse.statusCode, 401);
  assert.equal(databaseQueries, 0);

  const wrongChatResponse = createResponse();
  await monitor.handleWebhook({
    get: () => config.TELEGRAM_WEBHOOK_SECRET,
    body: { message: { chat: { id: 54321, type: 'private' }, text: '/status' } },
  }, wrongChatResponse);
  assert.equal(wrongChatResponse.statusCode, 200);
  assert.equal(databaseQueries, 0);

  const statusResponse = createResponse();
  await monitor.handleWebhook({
    get: () => config.TELEGRAM_WEBHOOK_SECRET,
    body: { message: { chat: { id: 12345, type: 'private' }, text: '/status' } },
  }, statusResponse);
  assert.equal(statusResponse.statusCode, 200);
  assert.equal(databaseQueries, 1);
  assert.match(calls.at(-1).payload.text, /Base de données : connectée/);
});
