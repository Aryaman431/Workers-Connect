-- =============================================================================
-- Worker Connect — 0005: seed the skills catalogue
-- Idempotent (on conflict (id) do update). Values mirror
-- src/data/mockData.ts exactly: id, label, icon lib, icon name, color,
-- sort_order 0..9. No fake users, jobs, or workers.
-- =============================================================================

insert into public.skills (id, label, icon_lib, icon_name, color, sort_order)
values
  ('sewing',     'Sewing',           'MaterialCommunityIcons', 'needle',                 '#1A6478', 0),
  ('cutting',    'Cutting',          'MaterialCommunityIcons', 'content-cut',            '#C06B3E', 1),
  ('dyeing',     'Dyeing',           'MaterialCommunityIcons', 'palette',                '#1D3547', 2),
  ('embroidery', 'Embroidery',       'MaterialCommunityIcons', 'flower',                 '#B04A42', 3),
  ('machine',    'Machine Operator', 'MaterialCommunityIcons', 'cog',                    '#11495A', 4),
  ('packing',    'Packing',          'MaterialCommunityIcons', 'package-variant-closed', '#3E7C57', 5),
  ('quality',    'Quality Check',    'MaterialCommunityIcons', 'check-decagram',         '#B9862F', 6),
  ('ironing',    'Ironing',          'MaterialCommunityIcons', 'iron',                   '#1A6478', 7),
  ('finishing',  'Finishing',        'Ionicons',               'sparkles',               '#C06B3E', 8),
  ('fabric',     'Fabric Handling',  'MaterialCommunityIcons', 'tshirt',                 '#55808F', 9)
on conflict (id) do update set
  label      = excluded.label,
  icon_lib   = excluded.icon_lib,
  icon_name  = excluded.icon_name,
  color      = excluded.color,
  sort_order = excluded.sort_order;
