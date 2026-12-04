ALTER TABLE sms_campaigns
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'campaign';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sms_campaigns_source_check'
      AND conrelid = 'sms_campaigns'::regclass
  ) THEN
    ALTER TABLE sms_campaigns
      ADD CONSTRAINT sms_campaigns_source_check
      CHECK (source IN ('campaign', 'individual'));
  END IF;
END $$;

ALTER TABLE sms_campaign_recipients
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS sms_recipients_idempotency_key_uidx
  ON sms_campaign_recipients(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS sms_recipients_created_status_idx
  ON sms_campaign_recipients(created_at DESC, status);

CREATE INDEX IF NOT EXISTS sms_message_events_device_created_idx
  ON sms_message_events(device_id, created_at DESC);
