ALTER TABLE sms_devices ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ;
UPDATE sms_devices SET token_expires_at=created_at+interval '90 days' WHERE token_hash IS NOT NULL AND token_expires_at IS NULL;
CREATE INDEX IF NOT EXISTS sms_devices_token_expiry_idx ON sms_devices(token_expires_at) WHERE status='active';