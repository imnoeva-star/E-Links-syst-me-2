const crypto = require('node:crypto');
const db = require('./db');

const TELEGRAM_API = 'https://api.telegram.org';

function createTelegramMonitor({
  env = process.env,
  fetchImpl = globalThis.fetch,
  database = db,
  logger = console,
} = {}) {
  let privateChatVerified = false;
  let lastDeliveryErrorAt = 0;
  let lastLoginLockoutAt = 0;
  let lastServerErrorAt = 0;

  function settings() {
    return {
      token: env.TELEGRAM_BOT_TOKEN || '',
      chatId: env.TELEGRAM_CHAT_ID || '',
      webhookSecret: env.TELEGRAM_WEBHOOK_SECRET || '',
      appBaseUrl: env.APP_BASE_URL || '',
    };
  }

  function isConfigured() {
    const { token, chatId } = settings();
    return /^\d+:[A-Za-z0-9_-]+$/.test(token) && /^[1-9]\d{0,19}$/.test(chatId);
  }

  async function telegramCall(method, payload) {
    const { token } = settings();
    if (!token) return null;
    try {
      const response = await fetchImpl(`${TELEGRAM_API}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return result.result;
    } catch (error) {
      const now = Date.now();
      if (now - lastDeliveryErrorAt >= 60000) {
        lastDeliveryErrorAt = now;
        logger.error(`Échec de l’appel Telegram (${method}, ${error.name || 'erreur'}).`);
      }
      return null;
    }
  }

  async function sendMessage(text) {
    if (!privateChatVerified) return false;
    return Boolean(await telegramCall('sendMessage', {
      chat_id: settings().chatId,
      text: String(text).slice(0, 4000),
      disable_web_page_preview: true,
    }));
  }

  async function initialize() {
    if (!isConfigured()) {
      const { token, chatId, webhookSecret } = settings();
      if (token || chatId || webhookSecret) {
        logger.warn('Telegram désactivé : vérifiez les variables TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID.');
      }
      return false;
    }

    const { chatId, webhookSecret, appBaseUrl } = settings();
    const chat = await telegramCall('getChat', { chat_id: chatId });
    if (!chat || chat.type !== 'private' || String(chat.id) !== chatId) {
      logger.warn('Telegram désactivé : le chat autorisé doit être un chat privé accessible au bot.');
      return false;
    }
    privateChatVerified = true;

    let webhookReady = false;
    if (webhookSecret && /^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret)) {
      try {
        const appUrl = new URL(appBaseUrl);
        if (appUrl.protocol === 'https:') {
          webhookReady = Boolean(await telegramCall('setWebhook', {
            url: new URL('/api/telegram/webhook', appUrl).href,
            secret_token: webhookSecret,
            allowed_updates: ['message'],
          }));
        }
      } catch {
        webhookReady = false;
      }
    }
    if (!webhookReady) {
      logger.warn('Commande Telegram /status indisponible : configurez APP_BASE_URL HTTPS et TELEGRAM_WEBHOOK_SECRET.');
    }

    await sendMessage('✅ Atelier Express est démarrée. Utilisez /status pour vérifier le service et la base de données.');
    return true;
  }

  async function notifyWorkshopCode(email, code, reissued = false) {
    if (!/^\d{6}$/.test(String(code)) || typeof email !== 'string') return false;
    const action = reissued ? 'renouvelé' : 'généré';
    return sendMessage(
      `🔐 Code d’activation d’atelier ${action}\nDemande : ${email.slice(0, 254)}\nCode : ${code}\nValable 3 minutes. Ne le partagez qu’avec le demandeur concerné.`,
    );
  }

  async function notifyLogin() {
    return sendMessage(`🔑 Connexion administrateur réussie · ${new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa' })}`);
  }

  async function notifyLoginLockout() {
    const now = Date.now();
    if (now - lastLoginLockoutAt < 15 * 60 * 1000) return false;
    lastLoginLockoutAt = now;
    return sendMessage('⚠️ Plusieurs tentatives de connexion ont été bloquées pendant 15 minutes.');
  }

  async function notifyRepairCreated() {
    return sendMessage('📥 Un nouveau dossier de réparation a été créé.');
  }

  async function notifyRepairStatus(status) {
    const labels = {
      DEPOT: 'Dépôt',
      EN_COURS: 'En cours',
      PRET: 'Prêt à récupérer',
      LIVRE: 'Restitué',
    };
    if (!labels[status]) return false;
    return sendMessage(`🔧 Un dossier est passé au statut : ${labels[status]}.`);
  }

  async function notifyPayment() {
    return sendMessage('💳 Un paiement a été enregistré dans Atelier Express.');
  }

  async function notifyServerError(statusCode, method, route) {
    if (statusCode < 500) return false;
    const now = Date.now();
    if (now - lastServerErrorAt < 5 * 60 * 1000) return false;
    lastServerErrorAt = now;
    const safeRoute = String(route || '/').slice(0, 120);
    return sendMessage(`🚨 Erreur serveur ${statusCode} · ${String(method || 'REQUÊTE').slice(0, 10)} ${safeRoute}`);
  }

  function secretMatches(provided, expected) {
    if (typeof provided !== 'string' || !expected) return false;
    const providedBytes = Buffer.from(provided);
    const expectedBytes = Buffer.from(expected);
    return providedBytes.length === expectedBytes.length &&
      crypto.timingSafeEqual(providedBytes, expectedBytes);
  }

  async function handleWebhook(req, res) {
    const { webhookSecret, chatId } = settings();
    const providedSecret = req.get('X-Telegram-Bot-Api-Secret-Token');
    if (!privateChatVerified || !secretMatches(providedSecret, webhookSecret)) {
      return res.status(401).end();
    }

    const message = req.body && req.body.message;
    if (
      !message ||
      message.chat?.type !== 'private' ||
      String(message.chat.id) !== chatId ||
      typeof message.text !== 'string'
    ) {
      return res.sendStatus(200);
    }

    const command = message.text.trim();
    if (/^\/status(?:@\w+)?(?:\s|$)/i.test(command)) {
      let databaseStatus = 'indisponible';
      try {
        await database.query('SELECT 1');
        databaseStatus = 'connectée';
      } catch {
        databaseStatus = 'indisponible';
      }
      const status = databaseStatus === 'connectée' ? '✅' : '🚨';
      await sendMessage(
        `${status} Atelier Express en ligne\nBase de données : ${databaseStatus}\nTemps de fonctionnement : ${Math.floor(process.uptime() / 60)} min`,
      );
    } else if (/^\/(?:start|help)(?:@\w+)?(?:\s|$)/i.test(command)) {
      await sendMessage('Bot de suivi Atelier Express.\n/status — vérifier le serveur et la base de données.');
    }
    return res.sendStatus(200);
  }

  return {
    handleWebhook,
    initialize,
    isConfigured,
    notifyLogin,
    notifyLoginLockout,
    notifyPayment,
    notifyRepairCreated,
    notifyRepairStatus,
    notifyServerError,
    notifyWorkshopCode,
  };
}

module.exports = {
  createTelegramMonitor,
  ...createTelegramMonitor(),
};
