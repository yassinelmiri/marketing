-- Final cleanup for legacy SMS queue and consent objects omitted by the
-- initial frontend-only migration. Pairing/presence tables are intentionally kept.
DROP TABLE IF EXISTS public.sms_messages CASCADE;
DROP TABLE IF EXISTS public.sms_phone_consent_events CASCADE;
