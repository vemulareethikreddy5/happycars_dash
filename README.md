# Happy Cars Hyderabad · Live 1.2.0

[Open the private fleet dashboard](https://happy-cars-hyderabad-fleet.archedcrab.chatgpt.site/?space=live#dashboard)

This release runs the Madhapur rental desk in one Live workspace. Web, the installable PWA and the Capacitor launchers use the same authenticated service. The deployment target is the existing private ChatGPT Site with a server-side Cloudflare Worker, a D1 database and a private R2 bucket. A static web host alone cannot run the desk.

## Deploy to the existing project

1. Use the owner account for the private project identified in `.openai/hosting.json`. Keep the current URL, access list and sign-in integration. If this release is already active, no further deployment is necessary.
2. Before replacing a version, record the previous version and confirm the existing `DB` and `BUCKET` bindings. Keep those resources in place. Never import an empty database over them. Use your hosting provider’s backup and recovery controls before any separate data migration.
3. Restore the source tree at the repository root, including dotfiles, through the existing project's authorized publishing workflow. Preserve the migrations and lockfiles. Use `npm ci`, `npm run build` and `npm test`. Keep the entire `dist` tree together. The server entry point is `dist/server/index.js`, the browser assets are in `dist/client` and the hosting metadata is in `dist/.openai`. The ZIP also contains a prebuilt copy.
4. Save and publish the matching source and build as a private version of the same project. The hosting service applies pending D1 migrations. This release requires no new tables or data reset compared with version 6. Keep private media behind the authenticated API.
5. Sign in as the owner. Confirm the Live label, existing booking numbers, active rates and a known invoice. Verify that an authorized staff account can access its records and that a signed-out session cannot retrieve a private attachment. Do financial and upload tests only on an isolated copy.

## Required runtime settings

| Setting | Configuration |
| --- | --- |
| `DB` | Existing D1 binding with the fleet, staff roles, booking history, command receipts and video sessions |
| `BUCKET` | Existing private R2 binding for documents, photos, videos and signed agreements |
| `FLEET_OWNER_EMAIL` | Owner's sign-in address in protected hosting settings. Used only to grant the first owner seat when the staff table is empty |
| `CARGET_FEED_URL` | Optional read-only HTTPS endpoint with a vehicles array containing deviceId, lat, lng and ISO updatedAt |
| `CARGET_TOKEN` | Optional server-side bearer secret for the feed |

The managed sign-in layer authenticates each request and supplies trusted identity headers. A direct public deployment of the Worker could let a caller supply those headers. Keep the private gateway in front of every route. The database ID and bucket names in generated Wrangler configuration are local placeholders. A different host requires equivalent trusted authentication, provisioned bindings, an authorized data transfer and an updated mobile origin before switching clients.

The archive excludes customer records, staff identities, private uploads, database snapshots, credentials and signing keys. For an independent deployment, arrange a separate protected database and object transfer. Preserve object keys, IDs, receipts, timestamps and audit history. User IDs are scoped to the original Site. Review membership before enabling a new identity provider.

## Build and test locally

Use Node.js 24 and npm. Start in the directory containing this README. Keep the workstation server local. It has a development-only account.

```sh
npm ci
npm run build
npm test
npm run db:local
npm run dev
```

Open the address printed by the development server. The database helper uses only local Wrangler storage under `.wrangler/state` and skips tables already initialized. The automated tests use their own temporary SQLite and in-memory D1 and R2 stores. They never contact the hosted fleet.

A fresh database contains the fleet catalogue and draft prices. It starts without customers, reservations or payments. Add registrations, confirm each car’s approved packages under **Cars → Rate cards**, and add authorized colleagues under **Others → Team** after granting them private Site access. The first booking in a fresh database is HC0001. An existing database continues its own numbering. Overlapping reservations remain permitted with a warning.

## Files in this release

| Location | Contents |
| --- | --- |
| `app/`, `ui/`, `components/`, `hooks/` | Dashboard, routes, controls, staff workflows and printable records |
| `lib/`, `worker/` | Fleet rules, private access, payments, evidence, PDF generation, upload and deletion logic |
| `db/`, `drizzle/`, `.openai/` | Database schema, SQL migration history and binding manifest |
| `public/` | Vehicle artwork, local font, A4 rental agreement, home-screen icons, manifest, offline shell and service worker |
| `mobile/` | Android and iOS projects, bundled launcher, build and signing helpers. See [mobile release instructions](mobile/RELEASE.md) |
| `tests/`, `scripts/`, `vendor/` | Automated tests, build tooling, local database setup and vendored resources |
| `dist/` | Compiled Worker, assets and hosting metadata in the exported ZIP |

## Rollback

Restore the previously saved private version using the same bindings, URL and audience. The immediate predecessor of this release is version 6. It includes the earlier workspace selector, so use it only for emergency recovery. Redeploying source does not undo Live transactions or restore deleted media. Recheck sign-in, one existing booking and a protected attachment before reopening the desk to staff. Never roll back production by resetting D1 or clearing R2.
