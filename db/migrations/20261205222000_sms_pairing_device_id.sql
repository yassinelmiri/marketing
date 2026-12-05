-- Repair databases where the original Android pairing migration was applied
-- before sms_pairing_codes.device_id was included.
ALTER TABLE public.sms_pairing_codes
  ADD COLUMN IF NOT EXISTS device_id UUID
  REFERENCES public.sms_devices(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sms_pairing_codes_device_id_idx
  ON public.sms_pairing_codes(device_id);
