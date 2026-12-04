-- Simplified phone-level SMS permission plus an independent STOP/opt-out table.
-- Existing consent/suppression tables are kept intact for backwards compatibility and audit history.
CREATE TABLE IF NOT EXISTS sms_permissions (
  phone_e164 TEXT PRIMARY KEY
    CHECK (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','ALLOWED','OPTED_OUT')),
  updated_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sms_opt_outs (
  phone_e164 TEXT PRIMARY KEY
    CHECK (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sms_permissions_status_updated_idx
  ON sms_permissions(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS sms_opt_outs_created_idx
  ON sms_opt_outs(created_at DESC);

-- Migrate previously verified phone-level permissions.
INSERT INTO sms_permissions(phone_e164,status,updated_at)
SELECT phone_e164,'ALLOWED',updated_at
  FROM sms_phone_consents
 WHERE status='granted'
   AND consented_at IS NOT NULL
   AND revoked_at IS NULL
   AND length(trim(source))>0
   AND length(trim(proof))>0
ON CONFLICT(phone_e164) DO NOTHING;

-- Migrate verified CRM contact permissions to normalized E.164 numbers.
WITH contact_numbers AS (
  SELECT sc.updated_at,
         CASE
           WHEN compact LIKE '+%' THEN compact
           WHEN compact LIKE '00%' THEN '+' || substring(compact FROM 3)
           WHEN compact ~ '^212[567][0-9]{8}$' THEN '+' || compact
           WHEN compact ~ '^0[567][0-9]{8}$' THEN '+212' || substring(compact FROM 2)
           ELSE compact
         END AS phone_e164
    FROM sms_contact_consents sc
    JOIN contacts c ON c.id=sc.contact_id
    CROSS JOIN LATERAL (
      SELECT regexp_replace(trim(coalesce(candidate.phone,'')), '[[:space:]().-]', '', 'g') AS compact
        FROM (VALUES (c.mobile),(c.telephone)) AS candidate(phone)
    ) normalized
   WHERE sc.status='granted' AND sc.consented_at IS NOT NULL
     AND sc.revoked_at IS NULL
     AND length(trim(sc.source))>0 AND length(trim(sc.proof))>0
)
INSERT INTO sms_permissions(phone_e164,status,updated_at)
SELECT DISTINCT phone_e164,'ALLOWED',coalesce(updated_at,now())
  FROM contact_numbers
 WHERE phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'
ON CONFLICT(phone_e164) DO NOTHING;

-- Copy all historical suppressions and revoked permissions into the independent opt-out table.
INSERT INTO sms_opt_outs(phone_e164,reason,created_at)
SELECT phone_e164,coalesce(reason,'STOP'),created_at
  FROM sms_suppressions
 WHERE phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'
ON CONFLICT(phone_e164) DO NOTHING;

INSERT INTO sms_opt_outs(phone_e164,reason,created_at)
SELECT phone_e164,'unsubscribe',coalesce(revoked_at,updated_at,now())
  FROM sms_phone_consents
 WHERE status='revoked' AND phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'
ON CONFLICT(phone_e164) DO NOTHING;

WITH revoked_contacts AS (
  SELECT CASE
    WHEN compact LIKE '+%' THEN compact
    WHEN compact LIKE '00%' THEN '+' || substring(compact FROM 3)
    WHEN compact ~ '^212[567][0-9]{8}$' THEN '+' || compact
    WHEN compact ~ '^0[567][0-9]{8}$' THEN '+212' || substring(compact FROM 2)
    ELSE compact
  END AS phone_e164,
  sc.revoked_at,sc.updated_at
  FROM sms_contact_consents sc
  JOIN contacts c ON c.id=sc.contact_id
  CROSS JOIN LATERAL (
    SELECT regexp_replace(trim(coalesce(candidate.phone,'')), '[[:space:]().-]', '', 'g') AS compact
      FROM (VALUES (c.mobile),(c.telephone)) AS candidate(phone)
  ) normalized
  WHERE sc.status='revoked'
)
INSERT INTO sms_opt_outs(phone_e164,reason,created_at)
SELECT DISTINCT phone_e164,'unsubscribe',coalesce(revoked_at,updated_at,now())
  FROM revoked_contacts
 WHERE phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'
ON CONFLICT(phone_e164) DO NOTHING;

UPDATE sms_permissions p
   SET status='OPTED_OUT',updated_at=now()
  FROM sms_opt_outs o
 WHERE o.phone_e164=p.phone_e164;

INSERT INTO sms_permissions(phone_e164,status)
SELECT phone_e164,'OPTED_OUT' FROM sms_opt_outs
ON CONFLICT(phone_e164) DO UPDATE SET status='OPTED_OUT',updated_at=now();
