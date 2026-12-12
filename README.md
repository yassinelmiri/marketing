# Anntel Marketing

Plateforme centralisée de gestion marketing, CRM, campagnes e-mail et WhatsApp.

**Dépôt :** https://github.com/yassinelmiri/marketing  
**Branche de travail :** chatgpt

## Fonctionnalités

- CRM : contacts, listes, import CSV/XLSX, recherche et affectations.
- Campagnes marketing : création, commentaires, listes et membres.
- Gestion des utilisateurs : comptes créés uniquement par un Admin, rôles et permissions.
- Authentification locale : mots de passe hachés avec scrypt et sessions PostgreSQL via cookie HttpOnly.
- Tâches : affectations, statuts, échéances et récurrence.
- Notifications : centre de notifications et alertes système.
- E-mail : comptes SMTP multiples, campagnes planifiées, envoi par lots, suivi des ouvertures/clics et désabonnements.
- WhatsApp : sessions personnelles WhatsApp Web, campagnes persistantes, file d'envoi et suivi des destinataires.
- Social Media & Ads : connexions Meta, statistiques Facebook/Instagram et programmation des publications prises en charge.
- Prospection : connexion API REST ou source SQL externe configurable.
- Jobs en arrière-plan : imports, recherches et campagnes longues.
- SMS : interface de préparation ; un fournisseur et un backend d'envoi réels restent à intégrer.

## Architecture technique

| Domaine | Technologie |
| --- | --- |
| Framework | Next.js 16 App Router |
| UI | React 19, TypeScript |
| Base principale | PostgreSQL 14 local |
| Accès SQL | pg côté serveur uniquement |
| Authentification | Scrypt + sessions locales |
| E-mail | Nodemailer + SMTP |
| WhatsApp | whatsapp-web.js + sessions chiffrées locales |
| Imports | XLSX / CSV |
| Workers | Processus Node.js persistants |

La base locale est définie dans db/schema.sql. Le script de setup crée le schéma et les rôles/permissions de départ. Les anciens fichiers supabase/migrations/ sont conservés comme historique uniquement : ils ne doivent pas être exécutés pour installer la base locale.

## Installation PostgreSQL locale

Prérequis : Node.js 22 recommandé, npm et PostgreSQL 14.

1. Créer une base vide, par exemple marketing, et un rôle PostgreSQL autorisé à s'y connecter.
2. Copier .env.example vers .env.local.
3. Renseigner les paramètres PostgreSQL. Sur Ubuntu avec authentification par socket, exemple :

    PGHOST=/var/run/postgresql
    PGPORT=5432
    PGDATABASE=marketing
    PGUSER=ymiri
    PGSSL=false
    APP_URL=http://localhost:3000

4. Générer les clés de chiffrement :

    openssl rand -hex 32

Utiliser une clé hexadécimale différente pour SMTP_ENCRYPTION_KEY et WHATSAPP_SESSION_ENCRYPTION_KEY. Pour PROSPECTION_CONFIG_ENCRYPTION_KEY, générer 32 octets puis encoder en Base64 :

    openssl rand -base64 32

5. Installer les dépendances et créer les tables :

    npm install
    npm run db:setup

**Attention :** npm run db:setup est destiné à une base vide. Il ne migre pas des données existantes et ne doit pas être exécuté sur une base contenant des données à conserver.

## Création du premier Admin

Renseigner une seule fois ces variables dans .env.local :
- ADMIN_EMAIL
- ADMIN_FIRST_NAME
- ADMIN_LAST_NAME
- ADMIN_PASSWORD (12 à 128 caractères)
- ROOT_ADMIN_EMAIL (même adresse que le premier Admin)

Puis exécuter :

    npm run admin:create

Le script refuse de créer un compte si un utilisateur existe déjà. Après création, retirer ADMIN_PASSWORD de .env.local. Il n'existe pas d'inscription publique : l'Admin crée les comptes suivants depuis le module Utilisateurs.

## Démarrage

Terminal 1 — application :

    npm run dev

Terminal 2 — worker des campagnes e-mail :

    npm run worker:email

Terminal 3 — worker des jobs (imports, prospection, campagnes WhatsApp et planificateur Social Media) :

    npm run worker:jobs

Le planificateur Social Media est intégré à ce worker : il vérifie les publications arrivées à échéance toutes les 5 secondes, indépendamment du traitement des autres jobs. Il ne faut donc pas lancer un deuxième worker dédié aux publications sociales. La programmation automatique actuellement prise en charge concerne Facebook et Instagram ; elle accepte une seule image JPG/JPEG/PNG accessible en HTTPS par publication. Les autres formats et plateformes doivent rester en brouillon jusqu'à leur intégration explicite.

En production, vérifier dans .env.local la présence de CRON_SECRET, de la configuration PostgreSQL et de WORKER_APP_URL (adresse loopback si l'application et le worker tournent sur le même serveur). Lancer le worker avec un gestionnaire de processus persistant (PM2 ou systemd) et vérifier ses logs après redémarrage.

Les workers doivent tourner dans des processus Node.js persistants. WhatsApp Web n'est pas compatible avec un environnement serverless éphémère. Les sessions de navigateur sont sauvegardées dans .wwebjs_auth/ et leurs archives de secours chiffrées dans .wwebjs_remote/ ; ces dossiers ne doivent pas être publiés dans Git et doivent être inclus dans les sauvegardes sécurisées du serveur.

## Sécurité opérationnelle

- Le navigateur n'accède jamais directement à PostgreSQL ; toutes les requêtes passent par les API serveur.
- Les routes API vérifient la session et les permissions applicables.
- Les mots de passe utilisateur sont hachés avec scrypt ; les sessions stockent uniquement le hash du jeton.
- Les mots de passe SMTP et les archives de sessions WhatsApp sont chiffrés côté serveur.
- Les secrets et .env.local ne doivent jamais être commités.
- Les campagnes WhatsApp doivent être envoyées uniquement à des contacts ayant donné leur accord. Respecter les demandes d'arrêt et les règles applicables de WhatsApp.
- Configurer un certificat HTTPS et un APP_URL public correct en production.
- Prévoir des sauvegardes PostgreSQL régulières et des sauvegardes protégées des sessions WhatsApp.

## Vérifications

    npm run typecheck
    npm run build

Le workflow GitHub Actions de la branche chatgpt exécute également le contrôle TypeScript et le build de production.

## Modules non encore intégrés à un fournisseur externe

- SMS : l'interface est disponible, mais aucun fournisseur d'envoi réel n'est configuré par défaut.
- Prospection : nécessite une API REST ou une base SQL source valide, avec les identifiants fournis par l'administrateur.
