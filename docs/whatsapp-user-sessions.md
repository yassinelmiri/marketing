# WhatsApp — sessions personnelles

Chaque profil marketing possède son propre client WhatsApp Web. Le nom de session est dérivé du `user_profiles.id` et les campagnes automatiques utilisent toujours la session du propriétaire de la campagne.

## Stockage et sécurité

- Les archives RemoteAuth sont chiffrées en AES-256-GCM avant leur envoi dans le bucket privé Supabase `whatsapp-sessions`.
- La table `public.whatsapp_connections` conserve uniquement les métadonnées de connexion (statut, numéro, dernière connexion et erreur).
- Le bucket n'a aucune policy d'accès public ou authenticated. Seul le client serveur avec la clé de service accède aux archives.
- Ne jamais exposer `SUPABASE_SERVICE_ROLE_KEY` ou `WHATSAPP_SESSION_ENCRYPTION_KEY` au navigateur.

## Configuration

1. Appliquer la migration `supabase/migrations/20261202110000_whatsapp_user_sessions.sql` au projet Supabase.
2. Ajouter au fichier serveur `.env.local` une clé dédiée de 32 octets :

   ```bash
   openssl rand -hex 32
   ```

   Copier le résultat dans `WHATSAPP_SESSION_ENCRYPTION_KEY`. Ne pas réutiliser `SMTP_ENCRYPTION_KEY`.
3. Vérifier que `NEXT_PUBLIC_SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont configurées.
4. Redémarrer le serveur Next.js pour charger les variables.
5. Chaque utilisateur ouvre Campagnes WhatsApp et scanne son QR personnel une première fois. Les connexions existantes créées avec l'ancien client global ne sont pas automatiquement réattribuées : chaque utilisateur doit lier son propre téléphone.

## Exécution

- Faire tourner l'application Next.js sur un processus Node.js persistant avec Chromium/Puppeteer disponible.
- Garder une seule instance Next.js active pour ce service WhatsApp (pas de cluster multi-instance), afin d'éviter que deux processus ouvrent la même session distante simultanément.
- Le worker de jobs peut rester séparé : il appelle l'API du serveur Next.js, qui sélectionne le compte WhatsApp du propriétaire de la campagne.
- Les sessions sont restaurées depuis Supabase Storage au démarrage du client. Les sauvegardes RemoteAuth sont synchronisées périodiquement.

## Vérification

- Connecter deux utilisateurs différents : chacun doit recevoir un QR distinct.
- Scanner les deux QR avec deux comptes WhatsApp distincts.
- Redémarrer le serveur : chaque utilisateur doit retrouver uniquement son propre compte, sans rescanner.
- Lancer une campagne de chaque utilisateur et vérifier que l'expéditeur correspond au propriétaire.
