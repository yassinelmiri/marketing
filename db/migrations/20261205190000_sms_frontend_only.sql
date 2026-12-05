-- Keep only Android device pairing and presence for the frontend-only SMS page.
-- Drop SMS sending, consent, opt-out, campaign, event, history and template data.
DROP TABLE IF EXISTS sms_message_events CASCADE;
DROP TABLE IF EXISTS sms_campaign_recipients CASCADE;
DROP TABLE IF EXISTS sms_campaigns CASCADE;
DROP TABLE IF EXISTS sms_phone_consent_events CASCADE;
DROP TABLE IF EXISTS sms_phone_consents CASCADE;
DROP TABLE IF EXISTS sms_consent_events CASCADE;
DROP TABLE IF EXISTS sms_contact_consents CASCADE;
DROP TABLE IF EXISTS sms_permissions CASCADE;
DROP TABLE IF EXISTS sms_opt_outs CASCADE;
DROP TABLE IF EXISTS sms_suppressions CASCADE;
DROP TABLE IF EXISTS sms_templates CASCADE;

-- Device pairing tables intentionally remain:
-- sms_devices, sms_pairing_codes.
