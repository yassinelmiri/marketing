-- Frontend-only SMS: retain Android pairing and device presence only.
-- No campaign, recipient, message queue, consent, opt-out or permission tables.

CREATE TABLE IF NOT EXISTS sms_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Android device',
  phone_number TEXT,
  token_hash TEXT UNIQUE,
  token_expires_at TIMESTAMPTZ,
  app_version TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','revoked')),
  capacity_per_minute INTEGER NOT NULL DEFAULT 6 CHECK (capacity_per_minute BETWEEN 1 AND 60),
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS sms_devices_user_status_idx ON sms_devices(user_id,status);

CREATE TABLE IF NOT EXISTS sms_pairing_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  device_id UUID REFERENCES sms_devices(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sms_pairing_codes_expiry_idx ON sms_pairing_codes(expires_at) WHERE used_at IS NULL;
