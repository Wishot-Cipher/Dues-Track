-- Rollback for migration 153 (Results Vault). WARNING: deletes every result sheet record and access log.
-- Files already in object storage (R2) are NOT removed by this script; delete the "results/" prefix there yourself.
BEGIN;
DROP VIEW IF EXISTS public.v_results_usage;
DROP FUNCTION IF EXISTS public.mark_result_files_purged(UUID[]);
DROP FUNCTION IF EXISTS public.claim_result_files_to_purge(INTEGER);
DROP FUNCTION IF EXISTS public.get_result_file_for_access(UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.register_result_sheet(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT, BIGINT, INTEGER, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.authorize_result_upload(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT);
DROP FUNCTION IF EXISTS public.list_results_uploaders(UUID, UUID);
DROP FUNCTION IF EXISTS public.revoke_results_uploader(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.grant_results_uploader(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.delete_result_sheet(UUID, UUID);
DROP FUNCTION IF EXISTS public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER);
DROP FUNCTION IF EXISTS public.get_results_context(UUID, UUID);
DROP FUNCTION IF EXISTS public._results_check_upload(UUID, UUID, TEXT, INTEGER, TEXT, BIGINT);
DROP FUNCTION IF EXISTS public.results_can_upload(UUID, UUID);
DROP FUNCTION IF EXISTS public.results_can_view(UUID, UUID);
DROP FUNCTION IF EXISTS public.results_is_uploader(UUID, UUID);
DROP FUNCTION IF EXISTS public.results_is_class_exec(UUID, UUID);
DROP FUNCTION IF EXISTS public.results_is_class_member(UUID, UUID);
DROP FUNCTION IF EXISTS public.results_class_quota_bytes();
DROP TABLE IF EXISTS public.result_access_log;
DROP TABLE IF EXISTS public.result_uploaders;
DROP TABLE IF EXISTS public.result_sheets;
DROP FUNCTION IF EXISTS public.results_touch_updated_at();
COMMIT;
