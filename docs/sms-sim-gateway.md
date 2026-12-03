# SMS SIM Gateway (Anntel Android)

Le module SMS du dashboard orchestre les campagnes. L'application Android associée est le seul composant qui envoie réellement le SMS avec la SIM du téléphone.

## Architecture
- PostgreSQL stores devices, hashed pairing codes, hashed device tokens, campaigns, recipient queue, consent state, suppression list and immutable consent/message events.
- Dashboard endpoints use the existing local session, `sms.access` permission and same-origin protection.
- Android endpoints use a dedicated bearer token per device. No PostgreSQL credentials are exposed.
- Pairing codes expire after 10 minutes and can be redeemed once. Device tokens expire after 90 days and can be revoked.
- Queue claims are transactional and use `FOR UPDATE SKIP LOCKED`. Server-side checks run again immediately before leasing a recipient.

## Database
Apply new migrations on the existing server with:

```bash
npm run db:migrate
```

Never run the fresh-install `db:setup` command on a populated database.

## Dashboard
Open **SMS**:
1. Generate a one-time pairing code.
2. Open the private Android app, enter the code and give the device a recognizable name.
3. Confirm the device appears as connected.
4. Select a contact list and record explicit consent source and proof for each opted-in contact. A STOP request must be recorded as **STOP reçu** with its source/proof.
5. Create a campaign, choose an active device, and start it. Campaigns are not sent to contacts without active consent or to suppressed numbers.
6. Device and campaign status refresh automatically every 15 seconds while the SMS page is open.

## Safety and delivery semantics
- A consent grant requires a timestamp, source and non-empty proof. The app's `optIn` flag is informational; the server is authoritative.
- Revocation and STOP are checked again at queue claim time. A revoked/suppressed pending recipient is rejected before the phone receives it.
- STOP creates a persistent E.164 suppression entry. Re-granting consent alone does not remove that suppression.
- Per-device throughput defaults to 6 messages/minute.
- A queue lease lasts two minutes. An expired lease is marked uncertain/failed and is not automatically resent, to avoid duplicate SMS after an ambiguous network failure.
- `submitted` means Android accepted the SMS request; it is not carrier delivery confirmation.
- STOP requests are currently recorded manually in the dashboard. Automatic inbound STOP detection, background WorkManager polling, carrier delivery receipts and dual-SIM selection require further Android implementation and physical-device validation.
- Do not run live campaigns until tested on a real Android device and SIM with explicit opt-in test recipients.
