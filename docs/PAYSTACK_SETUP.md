# Paystack booking payments

Tamlois appointment payments run through a backend-only Netlify Functions deployment. The React site remains on GitHub Pages, Firestore remains on Firebase Spark, and the Invenie retail storefront is unchanged.

See the complete deployment, credential, testing, activation and rollback guide in [`NETLIFY_DEPLOYMENT.md`](../NETLIFY_DEPLOYMENT.md).

Security invariants:

- The browser never receives a Paystack or Firebase Admin secret.
- The backend recalculates every service, extra and deposit amount from Firestore.
- Customer endpoints require a Firebase ID token and, in production, a Firebase App Check token.
- Paystack webhooks use raw-body signature verification and do not require browser authentication.
- Callback and webhook finalization share the same idempotent Firestore transaction.
- Paid-but-unavailable appointments are preserved for reconciliation rather than silently discarded.
