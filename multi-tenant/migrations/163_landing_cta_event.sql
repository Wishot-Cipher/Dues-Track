-- 163: event name for the home page's closing "Find my class" button.
-- Requires 152 + 158. Name only; no personal data. Safe to re-run.
INSERT INTO public.funnel_event_types (event, once_per, description) VALUES
  ('landing_cta_find_class', 'none', 'Closing "Find my class" button tapped')
ON CONFLICT (event) DO NOTHING;
