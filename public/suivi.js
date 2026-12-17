const statusDetails = {
  DEPOT: {
    title: 'Dossier reçu',
    description: 'Votre appareil est bien arrivé à l’atelier.',
  },
  EN_COURS: {
    title: 'Réparation en cours',
    description: 'Notre équipe travaille actuellement sur votre appareil.',
  },
  PRET: {
    title: 'Prêt à récupérer',
    description: 'La réparation est terminée. Vous pouvez passer à l’atelier.',
  },
  LIVRE: {
    title: 'Appareil restitué',
    description: 'Votre appareil vous a été remis. Merci de votre confiance.',
  },
};
const trackingSteps = [
  { status: 'DEPOT', label: 'Déposé' },
  { status: 'EN_COURS', label: 'Réparation' },
  { status: 'PRET', label: 'Prêt' },
  { status: 'LIVRE', label: 'Restitué' },
];
const deviceTypeNames = {
  TELEPHONE: 'Téléphone',
  TABLETTE: 'Tablette',
  ORDINATEUR: 'Ordinateur',
  AUTRE: 'Autre appareil',
};
const TRACKING_REFRESH_INTERVAL = 30000;
const message = document.querySelector('#tracking-message');
const details = document.querySelector('#tracking-details');
const statusCard = document.querySelector('#tracking-status-card');
const statusTitle = document.querySelector('#tracking-status');
const statusDescription = document.querySelector('#tracking-status-description');
const stageCount = document.querySelector('#tracking-stage-count');
const updatedAt = document.querySelector('#tracking-updated');
const refreshButton = document.querySelector('#tracking-refresh');
const notificationPanel = document.querySelector('#notification-panel');
const notificationCopy = document.querySelector('#notification-copy');
const notificationUnavailable = document.querySelector('#notification-unavailable');
const notificationFeedback = document.querySelector('#notification-feedback');
const enableButton = document.querySelector('#enable-notifications');
const disableButton = document.querySelector('#disable-notifications');
const appareilId = new URLSearchParams(window.location.search).get('appareil');
let pushPublicKey = null;
let currentStatus = null;
let refreshTimer = null;
let refreshInProgress = false;
let notificationControlsReady = false;

function showMessage(text, isError = false) {
  message.textContent = text;
  message.className = `tracking-message${isError ? ' is-error' : ''}`;
  message.hidden = !text;
}

function showNotificationFeedback(text, isError = false) {
  notificationFeedback.textContent = text;
  notificationFeedback.className =
    `tracking-notification-feedback${isError ? ' is-error' : ''}`;
  notificationFeedback.hidden = !text;
}

function validTrackingId() {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(appareilId || '');
}

function decodeApplicationKey(value) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const decoded = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function updateProgress() {
  const currentIndex = trackingSteps.findIndex((step) => step.status === currentStatus);
  if (currentIndex < 0) throw new Error('Le statut de cette réparation est indisponible.');

  trackingSteps.forEach((step, index) => {
    const item = document.querySelector(`[data-step="${step.status}"]`);
    const marker = item.querySelector('.tracking-step-marker');
    const isCurrent = index === currentIndex;
    item.dataset.state = index < currentIndex ? 'complete' : isCurrent ? 'current' : 'upcoming';
    if (isCurrent) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
    marker.textContent = index < currentIndex ? '✓' : String(index + 1);
  });
  stageCount.textContent = `Étape ${currentIndex + 1} sur ${trackingSteps.length}`;
}

function formatUpdatedAt(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Heure de mise à jour indisponible';
  return `Mis à jour à ${new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)}`;
}

function updateTracking(result) {
  const appareil = result.appareil;
  currentStatus = appareil.statut;
  pushPublicKey = result.push_public_key;
  const status = statusDetails[currentStatus];
  if (!status) throw new Error('Le statut de cette réparation est indisponible.');

  document.querySelector('#tracking-device').textContent =
    `${deviceTypeNames[appareil.type_appareil] || 'Appareil'} · ${appareil.marque} ${appareil.modele}`.trim();
  statusCard.dataset.status = currentStatus;
  statusTitle.textContent = status.title;
  statusDescription.textContent = status.description;
  updatedAt.textContent = formatUpdatedAt(appareil.updated_at);
  updateProgress();
  details.classList.remove('hidden');

  if (currentStatus === 'PRET' || currentStatus === 'LIVRE') {
    notificationPanel.classList.add('hidden');
  }
  if (currentStatus === 'LIVRE' && refreshTimer) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

async function configureNotifications() {
  if (currentStatus === 'PRET' || currentStatus === 'LIVRE') {
    notificationPanel.classList.add('hidden');
    return;
  }

  notificationPanel.classList.remove('hidden');
  notificationUnavailable.classList.add('hidden');
  showNotificationFeedback('');

  if (!pushPublicKey) {
    enableButton.classList.add('hidden');
    notificationUnavailable.classList.remove('hidden');
    notificationUnavailable.textContent = 'Les alertes ne sont pas disponibles pour le moment.';
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    enableButton.classList.add('hidden');
    notificationUnavailable.classList.remove('hidden');
    notificationUnavailable.textContent = 'Ce navigateur ne prend pas en charge les alertes.';
    return;
  }
  if (Notification.permission === 'denied') {
    enableButton.classList.add('hidden');
    notificationUnavailable.classList.remove('hidden');
    notificationUnavailable.textContent = 'Les notifications sont bloquées dans les réglages du navigateur.';
    return;
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration && await registration.pushManager.getSubscription();
    if (subscription && Notification.permission === 'granted') {
      enableButton.classList.add('hidden');
      disableButton.classList.remove('hidden');
      notificationCopy.textContent = 'Alerte activée sur cet appareil.';
    } else {
      enableButton.classList.remove('hidden');
      disableButton.classList.add('hidden');
    }
  } catch (error) {
    console.error('Impossible de vérifier l’abonnement Push existant.', error);
    enableButton.classList.add('hidden');
    notificationUnavailable.classList.remove('hidden');
    notificationUnavailable.textContent = 'Impossible de vérifier les alertes. Actualisez la page pour réessayer.';
  }
}

async function refreshTracking() {
  if (refreshInProgress) return;
  refreshInProgress = true;
  refreshButton.disabled = true;
  try {
    if (!validTrackingId()) {
      throw new Error('Le lien de suivi est invalide.');
    }

    const response = await fetch(`/api/public/appareils/${encodeURIComponent(appareilId)}`, {
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.erreur || 'Impossible de charger le dossier.');

    updateTracking(result);
    if (!notificationControlsReady) {
      notificationControlsReady = true;
      await configureNotifications();
    }
    showMessage('');
  } catch (error) {
    showMessage(
      currentStatus
        ? 'Actualisation impossible. Le dernier statut affiché reste visible.'
        : error.message || 'Impossible de charger le dossier.',
      true,
    );
  } finally {
    refreshInProgress = false;
    refreshButton.disabled = false;
  }
}

refreshButton.addEventListener('click', () => void refreshTracking());

enableButton.addEventListener('click', async () => {
  enableButton.disabled = true;
  try {
    if (!pushPublicKey || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      throw new Error('Les alertes ne sont pas prises en charge par ce navigateur.');
    }
    const permission = Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
    if (permission !== 'granted') throw new Error('Autorisez les notifications dans les réglages du navigateur.');
    await navigator.serviceWorker.register('/service-worker.js');
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription() ||
      await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationKey(pushPublicKey),
      });
    const response = await fetch(`/api/public/appareils/${encodeURIComponent(appareilId)}/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.erreur || 'Impossible d’activer l’alerte.');
    enableButton.classList.add('hidden');
    disableButton.classList.remove('hidden');
    notificationCopy.textContent = 'Alerte activée sur cet appareil.';
    showNotificationFeedback('Vous serez averti dès que votre appareil sera prêt.');
  } catch (error) {
    showNotificationFeedback(error.message || 'Impossible d’activer l’alerte.', true);
  } finally {
    if (!enableButton.classList.contains('hidden')) enableButton.disabled = false;
  }
});

disableButton.addEventListener('click', async () => {
  disableButton.disabled = true;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      const response = await fetch(`/api/public/appareils/${encodeURIComponent(appareilId)}/notifications`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.erreur || 'Impossible de désactiver l’alerte.');
      }
    }
    disableButton.classList.add('hidden');
    enableButton.classList.remove('hidden');
    notificationCopy.textContent = 'Activez l’alerte pour être averti dès que votre appareil sera prêt.';
    showNotificationFeedback('Alerte désactivée pour ce dossier.');
  } catch (error) {
    showNotificationFeedback(error.message || 'Impossible de désactiver l’alerte.', true);
  } finally {
    disableButton.disabled = false;
  }
});

function startTracking() {
  if (!validTrackingId()) {
    showMessage('Le lien de suivi est invalide.', true);
    refreshButton.disabled = true;
    return;
  }
  void refreshTracking();
  refreshTimer = window.setInterval(() => {
    if (!document.hidden && currentStatus !== 'LIVRE') void refreshTracking();
  }, TRACKING_REFRESH_INTERVAL);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && currentStatus !== 'LIVRE' && validTrackingId()) {
    void refreshTracking();
  }
});

startTracking();
