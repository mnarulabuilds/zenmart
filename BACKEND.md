# Zenmart backend

Use Node 24.12 or newer. Run commands from the zenmart directory. The standalone Node HTTP service uses PostgreSQL through pg or local embedded PostgreSQL through PGlite. It shares the store validation rules with Expo. No server package is imported into the storefront.

## Local setup in PowerShell

For an owner login, run the following once before starting the API. Substitute your email. The command prints a generated password once. Save it in a password manager. No email is sent. Skip provisioning for anonymous browsing.

```powershell
npm run provision -- owner@example.test
npm run api
```

Without DATABASE_URL the API binds to 127.0.0.1 on port 4000 and initializes SportsZone from src/store/config.ts and the demo products on first use. Existing data is preserved. Data lives under .zenmart/postgres and must stay private. Stop the server before running provision against this single-process database. Never run two processes on the same PGlite directory.

Start the web app in a second terminal.

```powershell
$env:EXPO_PUBLIC_API_URL = "http://127.0.0.1:4000"
$env:EXPO_PUBLIC_STORE_ID = "sportszone"
npm run web
```

Open http://localhost:8081. If Expo uses another origin, set STOREFRONT_ORIGIN on the API process to that exact origin and restart it. Use a reachable HTTPS API URL on physical devices. Only public values belong in EXPO_PUBLIC_ variables. Without a URL, the default shop runs from bundled fixtures. An unavailable configured shop shows a retry screen. Reload the storefront to see settings changes.

To create a second development shop or add a new staff account to it, stop the embedded server first.

```powershell
npm run provision -- another@example.test trail "Trail Store" owner
npm run provision -- staff@example.test trail "Trail Store" staff
```

Restart the API and change EXPO_PUBLIC_STORE_ID to trail before restarting Expo. Each account email must be new. The CLI is for trusted operators with database access. The schema supports multiple memberships per account. Managing them through a dashboard is pending.

## API contract

| Method and path | Access | Result |
| --- | --- | --- |
| GET /v1/shops/:shop | Public | Storefront configuration |
| GET /v1/shops/:shop/products | Public | Shop catalog |
| GET /v1/shops/:shop/products/:id | Public | One product |
| POST /v1/session | Email and password | Bearer token valid for eight hours |
| GET /v1/me | Signed in | Shop memberships and roles |
| DELETE /v1/session | Signed in | Revokes current token |
| GET /v1/shops/:shop/settings | Member | Settings, role and revision |
| PATCH /v1/shops/:shop/settings | Owner | Updated settings and revision |

Send JSON bodies with Content-Type application/json. Use Authorization with Bearer followed by the token. The API stores a digest of the token. Do not log tokens or store them in Expo configuration.

Example management session in PowerShell. Use the email and generated password from provisioning.

```powershell
$api = "http://127.0.0.1:4000/v1"
$login = Get-Credential -UserName "owner@example.test" -Message "Zenmart owner"
$body = @{ email = $login.UserName; password = $login.GetNetworkCredential().Password } | ConvertTo-Json
$session = Invoke-RestMethod "$api/session" -Method Post -ContentType application/json -Body $body
$headers = @{ Authorization = "Bearer $($session.token)" }
$uri = "$api/shops/sportszone/settings"
$current = Invoke-RestMethod $uri -Headers $headers
$patch = @{ revision = $current.revision; accent = "#174C42" } | ConvertTo-Json
Invoke-RestMethod $uri -Headers $headers -Method Patch -ContentType application/json -Body $patch
Invoke-RestMethod "$api/session" -Headers $headers -Method Delete
Remove-Variable login, body, session, headers
```

PATCH accepts name, accent, radius, banner, sections and columns. Include the current revision. A successful write publishes immediately and records the previous settings and actor. A 409 means reload before editing. Invalid settings return 400, missing or expired sessions return 401, unauthorized access returns 403, and throttled logins return 429.

## Verification and deployment boundaries

Run npm test for an isolated database restart and HTTP tests plus the storefront tests. Tests never use DATABASE_URL. The database schema is in server/schema.sql and is initialized on connection.

For an external PostgreSQL instance set DATABASE_URL only on the server and provisioning process. Set NODE_ENV to production to require the database and exclude fixture products. Configure verified database TLS, HTTPS termination, private database access and backups. HOST and PORT control the listener. The current service initializes its schema on startup and needs corresponding permissions.

Before production, separate migrations from the runtime database account, validate the hosted driver and concurrent behavior, add shared login throttling for multiple replicas, and implement account recovery, password rotation and MFA. Public products are all visible. Drafts, pagination, catalog editing, customer accounts and persistent carts are outside this phase.
