-- Restore the SMS queue used by the existing website sender and Android SIM gateway.
-- This migration intentionally does not recreate consent/STOP or delivery-deduplication workflows.
CREATE TABLE IF NOT EXISTS public.sms_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  list_id BIGINT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','sending','completed','failed')),
  total INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sms_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.sms_campaigns(id) ON DELETE CASCADE,
  to_number TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','claimed','sent','failed')),
  device_id UUID REFERENCES public.sms_devices(id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sms_messages_queue_idx
  ON public.sms_messages(user_id, status, created_at, id);
CREATE INDEX IF NOT EXISTS sms_messages_device_idx
  ON public.sms_messages(device_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sms_messages_campaign_idx
  ON public.sms_messages(campaign_id, status);
CREATE INDEX IF NOT EXISTS sms_campaigns_user_idx
  ON public.sms_campaigns(user_id, created_at DESC);
