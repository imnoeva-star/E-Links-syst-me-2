(() => {
  const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const dateLabel = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Kinshasa',
    }).format(date);
  };

  const money = (value, currency) => {
    if (value === null || value === undefined || value === '') return '—';
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '—';
    return `${new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount)} ${currency === 'USD' ? 'USD' : 'FC'}`;
  };

  const statusLabels = {
    DEPOT: 'Dépôt',
    EN_COURS: 'En cours',
    PRET: 'Prêt',
    LIVRE: 'Livré',
  };

  function render(backup) {
    if (
      !backup ||
      backup.format !== 'atelier-express-backup' ||
      !Array.isArray(backup.clients) ||
      !Array.isArray(backup.appareils_reparation) ||
      !Array.isArray(backup.paiements) ||
      !Array.isArray(backup.actes_approbation)
    ) {
      throw new Error('Le contenu reçu ne correspond pas à une sauvegarde Atelier Express.');
    }

    const clients = new Map(backup.clients.map((client) => [client.id, client]));
    const paymentsByDevice = new Map();
    backup.paiements.forEach((payment) => {
      const payments = paymentsByDevice.get(payment.appareil_id) || [];
      payments.push(payment);
      paymentsByDevice.set(payment.appareil_id, payments);
    });
    const actsByDevice = new Map(backup.actes_approbation.map((act) => [act.appareil_id, act]));
    const date = dateLabel(backup.generated_at);
    const deviceRows = backup.appareils_reparation.map((device) => {
      const client = clients.get(device.client_id) || {};
      const payments = paymentsByDevice.get(device.id) || [];
      const act = actsByDevice.get(device.id);
      const expenses = [
        money(device.frais_usd, 'USD'),
        money(device.frais_cdf, 'CDF'),
      ].join(' · ');
      return `<article class="record">
        <h3>${escapeHtml([device.marque, device.modele].filter(Boolean).join(' ')) || 'Appareil'} · ${escapeHtml(statusLabels[device.statut] || device.statut || '—')}</h3>
        <p><strong>Client :</strong> ${escapeHtml(client.nom || '—')} · ${escapeHtml(client.telephone || '—')}</p>
        <p><strong>Type :</strong> ${escapeHtml(device.type_appareil || 'TELEPHONE')} · <strong>Panne :</strong> ${escapeHtml(device.panne || '—')}</p>
        <p><strong>Déposé :</strong> ${escapeHtml(dateLabel(device.created_at))} · <strong>Urgent :</strong> ${device.urgent ? 'Oui' : 'Non'}${device.archived_at ? ` · <strong>Archivé :</strong> ${escapeHtml(dateLabel(device.archived_at))}` : ''}</p>
        <p><strong>Prix convenu :</strong> ${escapeHtml(money(device.prix_convenu, device.prix_devise))} · <strong>Pièces :</strong> ${escapeHtml(expenses)}</p>
        ${payments.length
          ? `<p><strong>Paiements :</strong> ${payments.map((payment) =>
            `${escapeHtml(money(payment.montant, payment.devise))} (${escapeHtml(dateLabel(payment.created_at))})`,
          ).join(' · ')}</p>`
          : '<p><strong>Paiements :</strong> Aucun</p>'}
        ${act
          ? `<div class="approval"><p><strong>Acte signé le :</strong> ${escapeHtml(dateLabel(act.valide_at))}</p><p>${escapeHtml(act.clause || '')}</p>${typeof act.signature_data === 'string' && act.signature_data.length <= 1_000_000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(act.signature_data)
            ? `<img class="signature" src="${act.signature_data}" alt="Signature client">`
            : '<p class="muted">Signature image indisponible dans le rapport.</p>'}</div>`
          : '<p><strong>Acte :</strong> Aucun acte de restitution signé</p>'}
      </article>`;
    }).join('');

    const clientsOnly = backup.clients.length
      ? `<table><thead><tr><th>Client</th><th>Téléphone</th><th>Créé le</th></tr></thead><tbody>${backup.clients.map((client) =>
        `<tr><td>${escapeHtml(client.nom || '—')}</td><td>${escapeHtml(client.telephone || '—')}</td><td>${escapeHtml(dateLabel(client.created_at))}</td></tr>`,
      ).join('')}</tbody></table>`
      : '<p class="muted">Aucun client enregistré.</p>';

    return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sauvegarde Atelier Express · ${escapeHtml(date)}</title>
  <link rel="stylesheet" href="/backup-report.css">
</head>
<body>
  <button id="print-report" class="print" type="button">Imprimer ou enregistrer en PDF</button>
  <h1>Sauvegarde Atelier Express</h1>
  <p>Rapport lisible · Généré le ${escapeHtml(date)}</p>
  <p class="notice"><strong>Important :</strong> ce rapport PDF sert à consulter et conserver les informations. Pour restaurer les données dans l’application, conservez aussi le fichier JSON de sauvegarde.</p>
  <div class="summary">
    <span><strong>${backup.clients.length}</strong> client(s)</span>
    <span><strong>${backup.appareils_reparation.length}</strong> dossier(s)</span>
    <span><strong>${backup.paiements.length}</strong> paiement(s)</span>
    <span><strong>${backup.actes_approbation.length}</strong> acte(s) signé(s)</span>
  </div>
  <h2>Dossiers de réparation</h2>
  ${deviceRows || '<p class="muted">Aucun dossier enregistré.</p>'}
  <h2>Clients</h2>
  ${clientsOnly}
  <footer>Document confidentiel de l’atelier. Les montants en USD et FC sont présentés séparément.</footer>
</body>
</html>`;
  }

  window.BackupReport = { render };
})();
