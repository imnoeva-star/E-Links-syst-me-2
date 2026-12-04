const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'backup-report.js'), 'utf8');
const window = {};
vm.runInNewContext(source, { window });

test('printable backup includes readable records and escapes untrusted text', () => {
  const report = window.BackupReport.render({
    format: 'atelier-express-backup',
    generated_at: '2025-12-01T10:00:00.000Z',
    clients: [{ id: 'client-1', nom: '<img src=x onerror=alert(1)>', telephone: '+243000000000' }],
    appareils_reparation: [{
      id: 'device-1',
      client_id: 'client-1',
      marque: 'Tecno',
      modele: 'Spark',
      statut: 'LIVRE',
      panne: 'Écran cassé',
      prix_convenu: '25',
      prix_devise: 'USD',
      frais_usd: '5',
      frais_cdf: '0',
      created_at: '2025-12-01T09:00:00.000Z',
    }],
    paiements: [{
      appareil_id: 'device-1',
      montant: '25',
      devise: 'USD',
      created_at: '2025-12-01T10:00:00.000Z',
    }],
    actes_approbation: [{
      appareil_id: 'device-1',
      clause: 'Appareil accepté',
      valide_at: '2025-12-01T10:00:00.000Z',
      signature_data: 'data:image/png;base64,AAAA',
    }],
  });

  assert.match(report, /Tecno Spark · Livré/);
  assert.match(report, /Écran cassé/);
  assert.match(report, /25 USD/);
  assert.match(report, /src="data:image\/png;base64,AAAA"/);
  assert.match(report, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(report, /<img src=x onerror=alert\(1\)>/);
  assert.match(report, /href="\/backup-report\.css"/);
});

test('printable backup refuses an unsupported payload', () => {
  assert.throws(
    () => window.BackupReport.render({ format: 'unknown', clients: [] }),
    /ne correspond pas à une sauvegarde Atelier Express/,
  );
});
