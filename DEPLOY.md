# Déploiement d’Atelier Express sur Render

## Préparer Neon

1. Crée une branche de test Neon pour vérifier la migration sans toucher aux données de production.
2. Dans un terminal avec les variables de cette branche, configure `DATABASE_URL` avec l’URL pooled et `DATABASE_URL_UNPOOLED` avec l’URL directe (sans `-pooler`).
3. Lance `npm run db:migrate -- nom-de-migration.sql` en nommant uniquement les migrations non encore appliquées, puis vérifie `/readyz` et crée un compte depuis l’écran d’inscription.
4. Quand cette vérification est satisfaisante, répète la migration et la création de compte sur la branche de production. Les migrations sont versionnées dans `migrations/` et ne sont pas exécutées automatiquement par Render.

Le script lit `.env` en local. Il peut exécuter toutes les migrations triées par nom ou seulement les fichiers nommés sur l’URL directe; il refuse toute URL contenant `-pooler`. Ne déploie pas sans avoir d’abord appliqué et vérifié les migrations sur une branche de test.

## Créer les comptes et ateliers
Chaque inscription depuis « Créer un compte » crée un atelier privé avec son propre administrateur et ses propres données. En local, l’inscription initiale est disponible dès que la base ne contient aucun technicien.

En production, configure `INITIAL_SETUP_CODE` (secret d’au moins 16 caractères) dans Render pour la première inscription. Chaque inscription ultérieure demande `TECHNICIAN_INVITE_CODE` (secret d’au moins 16 caractères) et crée un atelier indépendant avec un seul compte propriétaire-technicien. Chaque propriétaire se connecte avec son adresse e-mail et son mot de passe; ses dossiers, paiements et bilans restent séparés des autres ateliers. Il n’existe pas de comptes d’équipe.

Pour désactiver un compte, connecte-toi à PostgreSQL et passe `techniciens.actif` à `FALSE` pour l’adresse concernée ; ses sessions cessent alors d’être acceptées.

## Créer le service Render

Le fichier `render.yaml` configure le service Node sur le plan gratuit, la compilation CSS locale et la sonde de disponibilité. Render déconseille ce plan pour la production : le service s’endort après 15 minutes sans trafic et son redémarrage peut prendre environ une minute. Le système de fichiers du service est éphémère ; les données métier doivent rester dans Neon. Le SMTP sortant sur les ports 25, 465 et 587 est bloqué sur le plan gratuit, ce qui peut empêcher la récupération de compte par e-mail.

Pour passer à un plan payant, modifie `plan` dans `render.yaml` et ajoute un moyen de paiement dans Render. Dans Render, renseigne les variables secrètes :

- `DATABASE_URL` : URL pooled Neon destinée au trafic normal de l’application.
- `DATABASE_URL_UNPOOLED` : URL directe Neon réservée aux migrations et à la création des comptes.
- `NODE_ENV` : `production` (déjà défini dans le blueprint).
- `TECHNICIAN_INVITE_CODE` : secret d’au moins 16 caractères pour les inscriptions technicien par invitation.
- `APP_BASE_URL` : URL HTTPS publique de l’application, sans chemin ni paramètres.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `VAPID_SUBJECT` : clés Web Push pour les alertes client. Génère une paire avec `npx web-push generate-vapid-keys`; garde la clé privée uniquement dans les variables secrètes Render. Le sujet doit être une adresse `mailto:` ou une URL HTTPS.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM` : paramètres du serveur d’envoi.
- `SMTP_USER` et `SMTP_PASSWORD` : identifiants SMTP si le fournisseur en demande.
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_GRAPH_API_VERSION`, `WHATSAPP_READY_TEMPLATE_NAME` et `WHATSAPP_TEMPLATE_LANGUAGE` : API WhatsApp Cloud de Meta. `WHATSAPP_PHONE_NUMBER_ID` est l’identifiant Meta associé au numéro professionnel enregistré, pas le numéro au format `+243…`. Crée un modèle approuvé dans Meta avec deux variables dans le corps, par exemple « Bonjour {{1}}, votre appareil {{2}} est prêt à être récupéré à l’atelier. », puis renseigne son nom exact et sa langue. Le message part uniquement quand le dossier passe à « Prêt » et que le client a donné son accord WhatsApp ; le numéro saisi au dépôt sert de numéro WhatsApp. Garde le jeton uniquement dans les variables secrètes Render.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` et `TELEGRAM_WEBHOOK_SECRET` : supervision Telegram facultative. Crée le bot avec `@BotFather`, ouvre sa conversation privée et envoie-lui `/start`, puis configure le token et ton identifiant de chat privé (par exemple avec `@userinfobot`). Génère le secret du webhook avec `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Le serveur vérifie que le destinataire est un chat privé avant d’envoyer des alertes et configure automatiquement le webhook HTTPS depuis `APP_BASE_URL`.

La commande de build est `npm ci --include=dev && npm run build`, la commande de démarrage est `npm start` et le health check est `/readyz`. La compilation inclut explicitement Tailwind, même si `NODE_ENV=production` est défini. Applique les migrations avant la mise en service : sans les tables d’authentification, Render ne déclarera pas l’application prête.

La production doit être servie en HTTPS. L’écran de connexion propose une session de 30 jours sur cet appareil (12 heures si la case est décochée) ; le bouton de déconnexion révoque la session. Les cookies sont HttpOnly, SameSite=Lax, Secure en production, et les jetons ne sont stockés en base que sous forme de hash. Les liens de récupération sont à usage unique et expirent après une heure ; un changement de mot de passe révoque toutes les sessions. Le formulaire « Mot de passe oublié » apparaît lorsque SMTP et `APP_BASE_URL` sont configurés. Ne mets jamais les identifiants SMTP dans le dépôt ou le chat : renseigne-les comme variables d’environnement Render.

Le bot privé envoie les démarrages, connexions administrateur, blocages après tentatives répétées, codes temporaires d’activation d’atelier, créations de dossiers, changements de statut, paiements et erreurs serveur. Il ne transmet ni mots de passe, ni liens de récupération, ni coordonnées clients, ni montants. Envoie `/status` au bot pour vérifier que le serveur répond et que PostgreSQL est accessible. Ces alertes ne peuvent pas prévenir d’une panne totale de Render : conserve aussi une sonde externe sur `/readyz` pour être averti si l’application ne répond plus. Les codes envoyés par le bot sont les codes d’activation d’atelier existants; la connexion actuelle n’utilise pas de code OTP.

Pour tester la récupération en local, configure `APP_BASE_URL` et les paramètres SMTP dans `.env`, puis applique la migration `20261116_account_recovery.sql` avec `npm run db:migrate`. Pour les alertes Push, configure aussi les variables VAPID et applique la migration `20261121_push_notifications.sql` avant de déployer.

La migration `20261204_client_contacts_photos_whatsapp.sql` ajoute l’e-mail et le consentement WhatsApp du client, ainsi que les photos JPEG avant/après stockées dans PostgreSQL. Applique-la sur la branche de test puis sur la production avant de déployer la version qui l’utilise. Les photos prises sur mobile sont réduites à 350 Ko maximum ; la photo avant peut être synchronisée avec un dépôt hors ligne, l’enregistrement des photos depuis une fiche nécessite une connexion.

La migration `20261205_euro_payments.sql` autorise les paiements en EUR. Les sommes en EUR restent séparées des USD et des FC, sans conversion ; les prix convenus et les frais de pièces restent en USD ou en FC. Applique-la sur une branche de test puis sur la production avant de déployer la version qui l’utilise.

La migration `20261122_account_isolation.sql` attribue l’historique existant au premier atelier, crée un espace privé pour chaque compte déjà présent, puis cloisonne clients, appareils, paiements et actes. Teste-la sur une branche Neon avant la production ; les caches hors ligne sont également séparés par espace.

La migration `20261122_device_types_and_personal_costs.sql` ajoute le type d’appareil et les dépenses cumulées par dossier, en USD et en CDF séparément. Les dossiers existants restent des téléphones et commencent avec des frais à zéro. Le bilan personnel compare les paiements et les frais enregistrés pendant la période, uniquement dans le compte connecté. Applique aussi cette migration avant de déployer le code correspondant.

La migration `20261122_workshop_settings.sql` ajoute les paramètres de l’atelier, notamment la date de départ des statistiques. Applique-la avant de déployer les paramètres, l’export et la restauration des dossiers archivés.

La migration `20261201_selective_workshop_reset.sql` autorise uniquement la réinitialisation administrateur à effacer les paiements et actes sélectionnés, sans lever leur immutabilité pour les opérations ordinaires. Sauvegarde la base puis applique cette migration avant de déployer cette fonctionnalité.

Cette migration et le nouveau serveur doivent être mis en service ensemble : l’ancienne version ne renseigne pas `account_id` et la nouvelle exige ces colonnes. Pour la migration de comptes, prévois une courte maintenance : suspends temporairement l’accès à l’application, applique la migration sur la branche de production avec l’URL directe, déploie le nouveau code, vérifie `/readyz` et les deux comptes, puis réouvre l’accès. Ne lance pas la migration de production seule.

Le QR de suivi est un lien de capacité basé sur l’identifiant UUID aléatoire du dossier. La page publique n’affiche que la marque, le modèle et le statut ; le téléphone, le nom, la panne et les paiements restent privés. Le client doit autoriser les notifications dans son navigateur après avoir scanné le QR.

## Vérifications locales

```powershell
npm ci
npm run build
npm test
npm start
```

`/healthz` confirme que le processus tourne ; `/readyz` confirme aussi la connexion PostgreSQL et la présence du schéma complet.
