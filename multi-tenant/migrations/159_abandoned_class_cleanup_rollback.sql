DROP FUNCTION IF EXISTS public.platform_cleanup_dry_run(UUID);
DROP FUNCTION IF EXISTS public.platform_cleanup_exempt(UUID, UUID, BOOLEAN);
DROP FUNCTION IF EXISTS public.platform_cleanup_configure(UUID, BOOLEAN, INT);
DROP FUNCTION IF EXISTS public.platform_cleanup_overview(UUID);
DROP FUNCTION IF EXISTS public.extend_class_cleanup(UUID, UUID);
DROP FUNCTION IF EXISTS public.class_cleanup_status(UUID, UUID);
DROP FUNCTION IF EXISTS public.run_class_cleanup(BOOLEAN);
DROP FUNCTION IF EXISTS public.cleanup_send_warnings();
DROP FUNCTION IF EXISTS public.cleanup_scan();
DROP FUNCTION IF EXISTS public._fk_blockers(regclass, UUID, TEXT[]);
DROP TABLE IF EXISTS public.class_cleanup_log;
DROP TABLE IF EXISTS public.class_cleanup_settings;
ALTER TABLE public.organization_groups
  DROP COLUMN IF EXISTS cleanup_extended_until, DROP COLUMN IF EXISTS cleanup_warned_at,
  DROP COLUMN IF EXISTS cleanup_final_warned_at, DROP COLUMN IF EXISTS cleanup_exempt;
