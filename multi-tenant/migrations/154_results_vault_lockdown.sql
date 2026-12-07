-- Migration 154: Results Vault lockdown.
-- Run AFTER 153. Safe to run more than once.
--
-- Why: get_results_context() and list_result_sheets() (migration 153) were granted to anon and
-- authenticated and trust the p_member_id they are given. Payvexo's browser holds the public anon key,
-- so anyone who learned a classmate's member UUID could call them as that person and read sheet titles.
-- The server function (/api/notifications, action "results") now calls them with the member id taken from
-- the verified session token, so the browser no longer needs direct access.
BEGIN;
REVOKE ALL ON FUNCTION public.get_results_context(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_results_context(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_result_sheets(UUID, UUID, TEXT, INTEGER, TEXT, INTEGER) TO service_role;
COMMIT;
