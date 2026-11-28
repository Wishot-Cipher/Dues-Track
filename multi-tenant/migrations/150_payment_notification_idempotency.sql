-- Prevent duplicate pending-payment notifications for one member and payment.
-- Existing rows are not deleted; inspect any reported duplicates before retrying.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.notifications
    WHERE type = 'payment_pending'
      AND related_type = 'payment'
      AND related_id IS NOT NULL
    GROUP BY member_id, type, related_type, related_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Duplicate payment_pending notifications already exist. Review them before applying migration 150.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS notifications_payment_event_once
  ON public.notifications (member_id, type, related_type, related_id)
  WHERE type = 'payment_pending'
    AND related_type = 'payment'
    AND related_id IS NOT NULL;

COMMIT;
