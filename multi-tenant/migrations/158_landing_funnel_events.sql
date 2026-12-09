-- 158: event names for the public landing + create-organization funnel.
-- Requires 152 (funnel_event_types / log_funnel_event). Names only; no personal data
-- is ever sent with these events (search text is NOT logged, only its length/result count).
INSERT INTO public.funnel_event_types (event, once_per, description) VALUES
  ('landing_view',          'none', 'Landing page opened'),
  ('landing_intent_member', 'none', 'Visitor chose "I am a member"'),
  ('landing_intent_setup',  'none', 'Visitor chose "I am setting up"'),
  ('landing_search_focus',  'none', 'Search box focused'),
  ('landing_search_run',    'none', 'Search ran (meta: results, length)'),
  ('landing_search_none',   'none', 'Search returned nothing'),
  ('landing_chip_click',    'none', 'Quick school chip tapped'),
  ('landing_result_click',  'none', 'Search result opened (meta: kind)'),
  ('landing_create_click',  'none', 'Visitor clicked a create/setup button (meta: source)'),
  ('landing_dupe_shown',    'none', 'Inline "is it one of these?" panel shown'),
  ('landing_dupe_joined',   'none', 'Visitor picked an existing org from the duplicate panel'),
  ('setup_step_view',       'none', 'Create-organization wizard step viewed (meta: step)'),
  ('setup_submitted',       'none', 'Create-organization wizard submitted')
ON CONFLICT (event) DO NOTHING;
