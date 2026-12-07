-- Rollback for migration 154: restores the browser grants from 153.
BEGIN;
GRANT EXECUTE ON FUNCTION public.get_results_context(UUID, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER) TO anon, authenticated;
COMMIT;
