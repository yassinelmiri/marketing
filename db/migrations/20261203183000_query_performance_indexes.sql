-- Targeted indexes for the most common filtered joins and dashboard lookups.
-- Keep this migration idempotent for safe deployments across existing installations.

CREATE INDEX IF NOT EXISTS contacts_created_id_desc_idx
  ON contacts (date_creation DESC, id DESC);

CREATE INDEX IF NOT EXISTS contacts_email_lower_idx
  ON contacts (lower(email))
  WHERE email IS NOT NULL AND email <> '';

CREATE INDEX IF NOT EXISTS campagne_membres_user_campaign_idx
  ON campagne_membres (user_id, campagne_id);

CREATE INDEX IF NOT EXISTS campagne_listes_list_campaign_idx
  ON campagne_listes (liste_id, campagne_id);

CREATE INDEX IF NOT EXISTS task_assignments_user_task_idx
  ON task_assignments (user_id, task_id);

CREATE INDEX IF NOT EXISTS notifications_user_unread_created_idx
  ON notifications (user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS email_unsubscribes_email_lower_idx
  ON email_unsubscribes (lower(email));

CREATE INDEX IF NOT EXISTS email_campaigns_due_id_idx
  ON email_campaigns (status, next_batch_at, id);

CREATE INDEX IF NOT EXISTS campagnes_updated_id_desc_idx
  ON campagnes (date_modification DESC, id DESC);

CREATE INDEX IF NOT EXISTS campagnes_user_updated_idx
  ON campagnes (user_id, date_modification DESC, id DESC);

CREATE INDEX IF NOT EXISTS commentaires_campaign_created_idx
  ON commentaires (campagne_id, date_creation, id);

CREATE INDEX IF NOT EXISTS tasks_due_created_idx
  ON tasks (due_date ASC NULLS LAST, created_at DESC, id ASC);

CREATE INDEX IF NOT EXISTS listes_created_id_desc_idx
  ON listes (date_creation DESC, id DESC);
