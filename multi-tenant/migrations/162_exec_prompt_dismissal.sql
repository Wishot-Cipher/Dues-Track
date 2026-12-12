-- ============================================================
-- 162: remember "I'm not an exec" on the server
-- ============================================================
-- The "Are you the class rep or treasurer?" prompt used to remember a dismissal
-- only in the browser (localStorage), so a reinstall or a new phone brought it
-- back, and a handover re-showed it to the whole class.
--
-- This adds one nullable column on the member's own row. It is a column, not a
-- new table, on purpose: class clean-up (migration 159) treats any row that
-- references a class or member as activity, and a dismissal must not count.
--
-- Written only by the API (service role) after checking the signed session
-- token; see api/_lib/execPrompt.ts. Safe to re-run.
-- ============================================================

ALTER TABLE public.organization_members
  ADD COLUMN IF NOT EXISTS exec_prompt_dismissed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.organization_members.exec_prompt_dismissed_at IS
  'When this member chose "No, I am not an exec" on the claim-a-role prompt. NULL = still asking.';
