# Tamlois Netlify payment backend deployment

Tamlois keeps its React website on GitHub Pages and deploys only the booking-payment API to the Netlify project named `tamlois`. Firebase remains on the Spark plan. Start with Paystack **test mode**; these instructions do not activate live collection.

## 1. Exact Netlify build settings

The repository-root `netlify.toml` is authoritative and contains:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Base directory | repository root (leave the Netlify UI field blank) |
| Package directory | leave blank |
| Build command | `npm run build:netlify` |
| Publish directory | `netlify-static` |
| Functions directory | `netlify/functions` |
| Functions bundler | `esbuild` |

`netlify-static` contains only a small backend information page. It does not build or publish the React application. The Functions directory is outside that publish directory.

Set `NODE_VERSION=22` in Netlify's environment-variable UI with the Builds scope (or all scopes if the current plan does not expose per-scope controls). Do not put runtime secrets in `netlify.toml`; values declared there are not available to Functions.

Deploys from `main` run the Netlify type check and bundle these endpoints:

- `POST /api/payments/reserve`
- `POST /api/payments/verify`
- `POST /api/payments/status`
- `POST /api/payments/reverify` (owner only)
- `POST /api/payments/cancel` (owner only)
- `POST /api/payments/cleanup` (owner only)
- `POST /api/payments/webhook` (Paystack server-to-server)
- `cleanup-expired-holds` scheduled every 15 minutes on published deploys

## 2. Netlify runtime environment variables

Configure these in **Project configuration → Environment variables**. Mark credential values as secrets. Give server values the Functions scope when scope selection is available; otherwise use the plan's default all-scopes setting.

| Name | Secret | Required | Example/purpose |
| --- | --- | --- | --- |
| `PAYSTACK_SECRET_KEY` | Yes | Yes | Use `sk_test_...` initially. Never use a public key. |
| `PAYSTACK_WEBHOOK_SECRET` | Yes | Only after a signing secret is generated | The test-mode `whsec_...` value. During rotation, comma-separate the old and new values temporarily. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Yes | Yes | Compact, single-line Firebase Admin service-account JSON. |
| `FIREBASE_OWNER_UID` | No | Yes | `0CZw1AFTjMXudXtvFST0z2ufET02`; owner-only payment administration. |
| `APP_PUBLIC_URL` | No | Yes | `https://tamlois.com` |
| `ALLOWED_FRONTEND_ORIGINS` | No | Yes | `https://tamlois.com,https://pelumiadebayo.github.io` (origins only; no paths) |
| `ENFORCE_APP_CHECK` | No | Yes | `true` in production. Use `false` only for an isolated local emulator session. |
| `NODE_VERSION` | No | Recommended | `22`; Builds scope is sufficient. |

Netlify Functions have a combined environment-size limit. Use a compact service-account JSON value and check the deployment log. If the credential plus other variables exceeds the site's runtime limit, stop deployment and move the credential to an approved secret store rather than committing it or splitting it into browser-visible variables.

## 3. Firebase service account

1. Open Firebase Console → Project settings → Service accounts.
2. Generate a new private key for a server-side Admin SDK service account.
3. Copy the complete JSON as a compact single-line value into Netlify's secret `FIREBASE_SERVICE_ACCOUNT_JSON`.
4. Before saving, confirm the JSON contains `"project_id": "tamlois"`. The value must be the complete downloaded JSON object, not the Firebase web configuration, App Check service-agent address or only the private key.
5. Give the variable the **Functions** scope and **Production** deploy context, then trigger a new production deployment. Changing the variable without redeploying does not update a running Function.
6. Delete the downloaded local JSON after the Netlify secret is confirmed and retain it only in an approved password/secret manager if organizational policy requires a recovery copy.
7. Never place the JSON in GitHub variables, `.env.example`, Vite variables, Firestore or the repository.

The backend uses Admin SDK access only after verifying the caller. Admin SDK writes bypass Firestore Rules, so the HTTP layer verifies ID tokens, App Check, request schemas, origin and the fixed owner UID for administrative operations.

## 4. Firebase Authentication and App Check

Authentication:

1. Keep Email/Password enabled for the single owner account.
2. Enable Anonymous Authentication for public booking sessions.
3. Do not add a public signup page.
4. Set `FIREBASE_OWNER_UID` to `0CZw1AFTjMXudXtvFST0z2ufET02` and confirm the same UID remains in the application and Firestore Rules.

App Check:

1. Open Firebase Console → App Check and select the Tamlois web app.
2. Register **reCAPTCHA Enterprise**, not reCAPTCHA v3.
3. Add `tamlois.com` and the GitHub Pages fallback `pelumiadebayo.github.io` to the allowed web domains in the relevant reCAPTCHA/Firebase configuration.
4. Copy the public Enterprise site key to the GitHub variable `VITE_FIREBASE_APP_CHECK_SITE_KEY`.
5. Keep the token TTL at 24 hours unless the console has an intentionally different value.
6. Monitor App Check metrics before broad launch. The Netlify customer endpoints verify tokens directly; the Paystack webhook deliberately does not require Firebase Auth or App Check.

Every customer-facing payment endpoint verifies a standard Firebase App Check token with the Admin SDK. Reservation replay and duplicate submissions are handled by the existing request ID, Firestore transaction and payment idempotency checks, so the Netlify service account does not need the additional Firebase App Check Token Verifier IAM role used only for token-consumption mode.

## 5. Paystack test and live configuration

Test mode first:

1. Copy the Paystack test secret key into Netlify `PAYSTACK_SECRET_KEY`.
2. In Paystack Dashboard → Developers → API configuration, generate a **test-mode webhook signing secret** when available and copy its `whsec_...` value into `PAYSTACK_WEBHOOK_SECRET`.
3. If the account has no signing secret yet, omit `PAYSTACK_WEBHOOK_SECRET`; the backend securely verifies the legacy `x-paystack-signature` with `PAYSTACK_SECRET_KEY`.
4. Set the test webhook URL to the deployed endpoint, normally `https://tamlois.netlify.app/api/payments/webhook`. Confirm the actual Netlify production URL before saving it.
5. The application supplies its callback URL per transaction: `https://tamlois.com/#/booking/payment-callback?booking=...`.

The webhook verifier prefers the current timestamped `Paystack-Signature` scheme, enforces the five-minute replay window and checks every rotation signature against the raw request bytes. It uses the legacy header only when the modern header is absent; a malformed modern header never downgrades to legacy verification.

Do not switch to `sk_live_...` until business activation, test acceptance and a deliberately approved production launch. Test and live signing secrets and webhook settings are separate.

## 6. GitHub Pages frontend configuration

Create/update these GitHub **Actions variables**:

| Variable | Value |
| --- | --- |
| `VITE_PAYMENT_API_BASE_URL` | Netlify production origin, normally `https://tamlois.netlify.app` |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Public reCAPTCHA Enterprise site key |

The existing Pages workflow passes both to Vite. They are public browser configuration and must not contain secrets. Paystack keys and Firebase service-account credentials belong only in Netlify.

After setting the variables, rerun the GitHub Pages workflow so the browser bundle receives the API URL and App Check site key.

## 7. Local and automated verification

Repository checks:

```powershell
npm ci
npm run lint
npm test
npm run test:netlify
npm run test:netlify:emulator
npm run test:rules
$env:SITE_URL='https://tamlois.com'
npm run build
npm run build:netlify
```

For `netlify dev`, create an uncommitted local environment file with test-only credentials. Never use live credentials locally. The Firestore emulator suite does not contact Paystack; it injects a mock gateway.

After a Netlify deploy:

1. Confirm the Functions tab lists `payment-api`, `paystack-webhook` and `cleanup-expired-holds`.
2. An unauthenticated `POST /api/payments/status` must return `401`.
3. A request from an unknown browser origin must not receive an allowed CORS origin.
4. Run a successful test-card booking and verify `bookings`, `bookingLocks`, `paymentAttempts`, `paymentEvents` and `auditLogs`.
5. Confirm the callback returns to GitHub Pages and opens the owned booking confirmation.
6. Resend the same webhook and verify that it does not duplicate booking/payment records.
7. Test declined, abandoned, expired, wrong-amount and late-payment scenarios.

## 8. Reliability and cleanup

Correctness does not depend on the schedule: every reservation transaction treats expired provisional locks as reclaimable, and payment status checks expire unpaid bookings transactionally. The Netlify scheduled function is bounded to 50 candidates per run and provides housekeeping for abandoned checkouts.

Late successful payments are never silently discarded. If the booking no longer owns every lock, the payment remains recorded and the booking enters `payment-received-slot-unavailable` with `requiresAdminAction=true` for manual resolution. A signed, independently verified payment that cannot be associated safely is recorded in the server-only `paymentReconciliations` collection.

## 9. Production activation and rollback

Activation:

1. Complete all test scenarios and review Netlify/Paystack logs.
2. Confirm service prices, deposit configuration, policies, hold duration, refund process and support contacts.
3. Activate the Paystack business and obtain live credentials.
4. Replace Netlify test secrets with live values and redeploy.
5. Configure the live webhook/signing secret separately.
6. Run one approved low-value live booking and reconcile it in Paystack and Firestore.

Rollback:

1. Disable online payment modes in Tamlois admin settings or leave only Pay at clinic enabled.
2. Restore the previous successful Netlify deploy from Deploys.
3. Restore the previous GitHub Pages deployment/commit if the browser API change is involved.
4. If a credential may be compromised, revoke it in Paystack/Firebase, update Netlify and redeploy; do not merely roll back code.
5. Never delete paid booking, attempt, event or audit documents during rollback.

## 10. Responsibility and value-transfer checklist

| Item | Repository completed | Manual action/value to copy |
| --- | --- | --- |
| Netlify backend-only config | Yes | Confirm project `tamlois`, branch `main`, blank base/package directory |
| Typed HTTP payment API | Yes | Deploy from `main` |
| Firebase ID/App Check verification | Yes | Enable Anonymous Auth; configure Enterprise App Check |
| Firestore transactional payment service | Reused and migrated | Keep Firestore services/settings/policies accurate |
| Current + legacy Paystack signature verification | Yes | Copy test API/signing secrets to Netlify |
| GitHub Pages API configuration | Workflow updated | Set the two public GitHub variables and rerun Pages |
| Paystack webhook | Handler complete | Copy the Netlify webhook URL into test, later live, Paystack settings |
| Service-account credential | Parser complete | Generate JSON and store it only as a Netlify secret |
| Hold cleanup | Transactional reclaim + Netlify schedule | Confirm scheduled function appears on the published deploy |
| Live payments | Intentionally not enabled | Complete activation and explicitly rotate to live secrets later |

The Invenie retail storefront remains unchanged and is independent of this appointment-payment API.
