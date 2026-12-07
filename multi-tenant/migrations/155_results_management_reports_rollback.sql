-- Rollback for migration 155: removes result reports and management RPCs.
-- Result sheet metadata or files already replaced by this migration are not restored.
BEGIN;

DROP FUNCTION IF EXISTS public.resolve_result_sheet_report(UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.list_result_sheet_reports(UUID, UUID);
DROP FUNCTION IF EXISTS public.create_result_sheet_report(UUID, UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.mark_result_replacements_purged(UUID[]);
DROP FUNCTION IF EXISTS public.claim_expired_result_replacements(INTEGER);
DROP FUNCTION IF EXISTS public.update_result_sheet(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, UUID, BIGINT, BIGINT, INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.authorize_result_sheet_replacement(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.get_result_sheet_replacement(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.complete_result_sheet_replacement_discard(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.discard_result_sheet_replacement(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public._results_validate_sheet_edit(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT);
DROP FUNCTION IF EXISTS public._results_can_edit_sheet(UUID, UUID);
DROP FUNCTION IF EXISTS public._results_is_org_moderator(UUID, UUID);
DROP TABLE IF EXISTS public.result_sheet_replacement_uploads;
DROP TABLE IF EXISTS public.result_sheet_reports;

COMMIT;
