-- =========================================================
-- SMS Sending Module - Full schema
-- =========================================================

-- الأجهزة
CREATE TABLE IF NOT EXISTS sms_devices (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  name                text NOT NULL,
  phone_number        text,
  app_version         text,
  status              text NOT NULL DEFAULT 'active', -- active | revoked
  token_hash          text,
  token_expires_at    timestamptz,
  capacity_per_minute integer NOT NULL DEFAULT 30,
  last_seen_at        timestamptz,
  revoked_at          timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sms_devices_user_idx ON sms_devices(user_id);
CREATE INDEX IF NOT EXISTS sms_devices_token_idx ON sms_devices(token_hash) WHERE token_hash IS NOT NULL;

-- أكواد الاقتران
CREATE TABLE IF NOT EXISTS sms_pairing_codes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  code_hash   text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  device_id   uuid REFERENCES sms_devices(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sms_pairing_codes_hash_idx ON sms_pairing_codes(code_hash);

-- الحملات
CREATE TABLE IF NOT EXISTS sms_campaigns (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  name        text NOT NULL,
  body        text NOT NULL,
  list_id     integer,
  status      text NOT NULL DEFAULT 'draft', -- draft | queued | sending | done | failed | cancelled
  total       integer NOT NULL DEFAULT 0,
  sent        integer NOT NULL DEFAULT 0,
  failed      integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  started_at  timestamptz,
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS sms_campaigns_user_idx ON sms_campaigns(user_id, created_at DESC);

-- الرسائل (queue)
CREATE TABLE IF NOT EXISTS sms_messages (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  device_id    uuid REFERENCES sms_devices(id) ON DELETE SET NULL,
  campaign_id  uuid REFERENCES sms_campaigns(id) ON DELETE SET NULL,
  to_number    text NOT NULL,
  body         text NOT NULL,
  status       text NOT NULL DEFAULT 'pending',
               -- pending | claimed | sent | failed | cancelled
  attempts     integer NOT NULL DEFAULT 0,
  error        text,
  claimed_at   timestamptz,
  sent_at      timestamptz,
  failed_at    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sms_messages_queue_idx
  ON sms_messages(user_id, status, created_at)
  WHERE status IN ('pending','claimed');
CREATE INDEX IF NOT EXISTS sms_messages_campaign_idx ON sms_messages(campaign_id);