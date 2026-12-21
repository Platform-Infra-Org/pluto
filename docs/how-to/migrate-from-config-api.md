# Migrate from config-api

Pluto serves the config API itself (**[reference](../reference/config-api.md)**),
from its own Postgres. Moving over is a one-time import of the existing Mongo
data; afterwards pluto is the source of truth and Mongo can go.

## 1. Export the two collections

Wherever the Mongo tools can reach the database:

```bash
mongoexport --uri "$MONGO_URI" -d infrastructure_governor -c enterprise_configuration --jsonArray -o enterprise_configuration.json
mongoexport --uri "$MONGO_URI" -d infrastructure_governor -c naming_conventions       --jsonArray -o naming_conventions.json
```

The file names matter: pluto looks for exactly these two. `project_registry`
is not needed — projects are now the catalog's groups.

## 2. Check the projects

Callers pass `project=<name>`, and pluto now accepts only catalog groups in the
`default` namespace. Compare config-api's registry with the groups before
switching anyone over; a project missing from the catalog will start getting
422s.

```bash
mongoexport --uri "$MONGO_URI" -d infrastructure_governor -c project_registry --jsonArray
curl -s -H "Authorization: Bearer $TOKEN" https://<pluto>/api/config/projects
```

## 3. Let pluto import them

Mount the two files into the pluto pod (a ConfigMap or volume) and point
`platform.config.importDir` at the directory:

```yaml
platform:
  config:
    importDir: /config-import
```

On the next start, pluto loads them into its tables and logs
`imported N nodes, M naming tokens from /config-import`. The import runs **only
while the tables are empty**: once there is data, a leftover `importDir` is
ignored (and logged), so it can never overwrite what pluto holds. Remove the
mount and the key afterwards.

## 4. Switch the callers

Change each caller's base URL from `…/api/v1/infra` to
`https://<pluto>/api/config`. To keep their existing SSO tokens working, set the
same `AUTH_*` variables config-api had (via Helm `extraEnv`) — see
**[Auth](../reference/config-api.md#auth)**. A Backstage service token
(`backend.auth.externalAccess`) works too.

## 5. Retire config-api

Check **Admin settings › Coordinates** in the sidebar shows the tree, then stop config-api and Mongo.
