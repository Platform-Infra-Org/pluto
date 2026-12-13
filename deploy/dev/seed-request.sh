#!/usr/bin/env bash
# Populate the local Pluto request queues with display-only fixture data.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

docker compose -f "$SCRIPT_DIR/docker-compose.yml" exec -T postgres \
  psql -X -v ON_ERROR_STOP=1 -U backstage -d backstage_plugin_platform-requests <<'SQL'
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('pluto-demo-requests'));
WITH demo_users(requester, owner_group) AS (
  VALUES
    ('admin', 'group:default/platform-admins'),
    ('requester', 'group:default/owners-payments'),
    ('sam', 'group:default/checkout'),
    ('pat', 'group:default/payments'),
    ('quinn', 'group:default/search'),
    ('casey', 'group:default/clients')
), demo_requests(suffix, state, age) AS (
  VALUES
    ('database-access', 'PENDING_APPROVAL', interval '15 minutes'),
    ('service-workspace', 'IN_PROGRESS', interval '90 minutes'),
    ('reporting-storage', 'SUCCEEDED', interval '1 day')
)
INSERT INTO platform_requests (
  kind, resource_type, resource_name, params, state, policy, requester,
  owner_group, created_at, updated_at
)
SELECT
  'CREATE', 'demo-preview', 'demo-' || u.requester || '-' || r.suffix,
  '{}', r.state, '{"mode":"SINGLE"}', u.requester, u.owner_group,
  to_char(now() AT TIME ZONE 'UTC' - r.age, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(now() AT TIME ZONE 'UTC' - r.age, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM demo_users u CROSS JOIN demo_requests r
WHERE NOT EXISTS (
  SELECT 1 FROM platform_requests existing
  WHERE existing.resource_name = 'demo-' || u.requester || '-' || r.suffix
);
COMMIT;
SQL
