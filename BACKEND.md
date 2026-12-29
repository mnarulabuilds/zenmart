# Zenmart backend

Use Node 24.12 or newer. Run commands from the zenmart directory. The standalone Node HTTP service uses PostgreSQL through pg or local embedded PostgreSQL through PGlite. It shares the store validation rules with Expo. No server package is imported into the storefront.

## Open your existing shop

Run `npm run dev` from the zenmart folder in a terminal. It starts the local API, [merchant dashboard](http://127.0.0.1:4000/admin) and [connected storefront](http://localhost:8081) together. Stop existing API and Expo processes before using this command. For another existing shop set EXPO_PUBLIC_STORE_ID to its ID before startup. Set WEB_PORT when 8081 is unavailable.

Sign in with the owner email and password. Choose the shop, then **Storefront**. Save draft keeps changes private. Publish changes updates the database. Reload the connected storefront to see the published version. Running npm run web alone without EXPO_PUBLIC_API_URL displays fixtures.

If the server is unreachable, check both ports first. A rejected login means the supplied credentials did not match. For a forgotten local owner password, stop all processes using the embedded database, run `npm run reset-owner` in an interactive terminal, enter the owner's email, and confirm with RESET. Save the new password immediately, then restart with `npm run dev`. This invalidates the old password and all sessions for that account across its shops. It preserves memberships, products, drafts and settings. It cannot create accounts or grant owner access. This command is for a trusted local operator only.

## First-time setup and separate processes in PowerShell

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

Restart the API and change EXPO_PUBLIC_STORE_ID to trail before restarting Expo. Each account email must be new. The CLI is for trusted operators with database access. The schema supports multiple memberships per account. Owners manage memberships in Team.

## API contract

### Merchant dashboard

Open [Zenmart Admin](http://127.0.0.1:4000/admin) after starting the API. Use the provisioned email and generated password. The dashboard runs from the API origin and uses an in-memory bearer token. Reloading the page requires signing in again. Sign out to revoke the session. Set ADMIN_ORIGIN to the exact public HTTPS origin when deploying behind a proxy.

The Overview uses the current shop's catalog and stock counts. Choose Storefront to change the name, logo, typeface, accent color, corner radius, banner text, section visibility, order and grid columns. The responsive preview simulates the storefront with up to twelve products. The real storefront may adjust the layout for font scaling. Check the connected storefront on target devices before release.

Save draft keeps one private version per owner per shop. Publishing checks the current live revision and clears your draft. To roll back, choose one of the last 20 versions, load it into the editor, review and publish it as a new revision. Reload the connected storefront to see the change. A disconnected fixture storefront will not reflect database updates.

Team lets owners add existing users by email, change another member's role, and revoke membership. Staff can read published settings. Catalog editors can also maintain and export the catalog. Owners can additionally manage settings, history, drafts and team access. Members cannot change their own role.

For new users, open Team → Invite a new staff member. Generate a private link and share it securely with the intended recipient. Links are single-use, valid for 24 hours and revocable by email. The recipient enters the invited email and a password of at least 15 characters. They join as staff. No mail is sent. Use a reachable HTTPS admin origin when inviting someone outside the local machine.

See [Catalog operations](./CATALOG.md) for product editing, images, stock and CSV workflows.

Run npm run verify with Microsoft Edge installed, or set BROWSER_CHANNEL to chrome to use installed Chrome. The command runs TypeScript, lint, API and unit tests, admin browser checks, a connected production web build with a 350,000-byte compressed JavaScript budget, and a storefront browser test. Browser tests include axe scans. Ports 4104 and 4105 must be free. Test databases are disposable. Run npm audit separately for current advisories. Review the @expo/fingerprint minimatch override when updating Expo.

### Routes

| Method and path | Access | Result |
| --- | --- | --- |
| GET /v1/shops/:shop | Public | Storefront configuration |
| GET /v1/shops/:shop/catalog | Public | Paged items, totals, categories and revision |
| POST /v1/shops/:shop/catalog | Owner or catalog | Catalog edits, inventory, import preview, import, log and export |
| GET /v1/shops/:shop/media/:id | Public | Optimized WebP asset |
| POST /v1/activate | Valid invitation | Creates a staff account |
| GET /v1/shops/:shop/products | Public | Legacy full list. Use catalog for browsing. |
| GET /v1/shops/:shop/products/:id | Public | One product |
| POST /v1/session | Email and password | Bearer token valid for eight hours |
| GET /v1/me | Signed in | Shop memberships and roles |
| DELETE /v1/session | Signed in | Revokes current token |
| GET /v1/shops/:shop/settings | Member | Settings, role and revision |
| PATCH /v1/shops/:shop/settings | Owner | Updated settings and revision |
| GET or PATCH /v1/shops/:shop/draft | Owner | Personal draft for the selected shop |
| GET /v1/shops/:shop/history | Owner | Last 20 previous settings |
| GET or PATCH /v1/shops/:shop/members | Owner | Team list or update by email and role. Use add=true for a new staff membership and role=remove to revoke access. |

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

PATCH accepts name, logo, font, accent, radius, banner, sections and columns. Include the current revision. A successful write publishes immediately and records the previous settings and actor. A 409 means reload before editing. Invalid settings return 400, missing or expired sessions return 401, unauthorized access returns 403, and throttled logins return 429.

## Verification and deployment boundaries

Run npm test for an isolated database restart and HTTP tests plus the storefront tests. Tests never use DATABASE_URL. The database schema is in server/schema.sql and is initialized on connection.

For an external PostgreSQL instance set DATABASE_URL only on the server and provisioning process. Set NODE_ENV to production to require the database and exclude fixture products. Configure verified database TLS, HTTPS termination, private database access and backups. HOST and PORT control the listener. The current service initializes its schema on startup and needs corresponding permissions.

Before production, separate migrations from the runtime database account, validate the hosted driver and concurrent behavior, add shared login throttling for multiple replicas, and implement account recovery, password rotation and MFA. Public products are all visible. Shopper accounts and checkout remain outside this phase. Guest carts persist per device and store.
