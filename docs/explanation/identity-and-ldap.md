# Explanation: identity & LDAP

Users and groups live in **LDAP**. Two systems consume that directory, for two
different purposes.

```
LDAP user ──login──▶ Keycloak (SSO) ──federates──▶ OpenLDAP   ← the user store
                          │                              │
                    OIDC UserInfo                  users + groups
                          ▼                              │
                      Backstage  ◀──ingests Users+Groups─┘
                          │
              sAMAccountName → catalog User → groups → RBAC
```

## Two consumers, two jobs

- **Keycloak federates to LDAP** for **authentication** — the LDAP bind checks the
  password. Backstage's SSO (OIDC) is unchanged; it just talks to Keycloak, which
  now delegates to LDAP.
- **Backstage ingests LDAP** (the `catalog-backend-module-ldap` provider, config
  under `catalog.providers.ldapOrg`) for **identity + groups** — it creates
  `User` and `Group` catalog entities with membership relations, on a schedule.

## Why both

Keycloak needs to know the users to authenticate them; Backstage needs them in its
*catalog* to resolve identity and RBAC (which read `ownershipEntityRefs`, i.e.
catalog group membership). LDAP is the single source both draw from.

## Matching the directory account to a catalog user

Pluto's OIDC resolver reads the configured
`claim` from UserInfo and looks up the catalog user using `match`.
`entityName` lowercases the claim and matches the name of a User in the
`default` namespace. For example, `Sam` resolves to `user:default/sam`.
`profileEmail` matches the complete address against `spec.profile.email`.
The catalog user's `memberOf` groups become the identity's
`ownershipEntityRefs` for [per-team RBAC](rbac.md). Sign-in requires a valid
claim and a matching catalog user.

Set `platform.oidcSignIn` in the app config loaded for each deployment.
For a deployment where your identity provider returns an authoritative,
verified email address and the catalog contains the same address, use:

```yaml
platform:
  oidcSignIn:
    claim: email
    match: profileEmail
```

For an AD environment, set `claim: sAMAccountName` and `match: entityName`.
In Helm, put `claim` and `match` under `oidc.signInMapping` in the environment's
values file. Backstage's explicit `auth.providers.oidc.*.signIn.resolvers`
configuration (or Helm's `oidc.signInResolver` override) takes precedence.
Restart Backstage after changing the OIDC configuration.

The seeded Keycloak client exposes the local LDAP username (`uid`) as
`sAMAccountName`. For an existing local realm, add a **User Property** mapper
to the `backstage` client with property `username`, token claim name
`sAMAccountName`, type **String**, and **Add to userinfo** enabled. The realm
seed applies this mapper when the realm is first imported.

## Moving to a real directory

The demo uses a small OpenLDAP seeded from an LDIF. For production: repoint
`connectionUrl` (Keycloak federation) and `catalog.providers.ldapOrg.target`
(Backstage) at your directory, use **LDAPS**, and a real bind secret. Expose
the directory-managed `sAMAccountName` in UserInfo and map the LDAP catalog
user name to the same attribute. The production chart already uses that LDAP
mapping. Configure the claim before deploying the resolver.
