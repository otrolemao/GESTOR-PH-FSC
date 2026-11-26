# Initial import setup

## Verified

- `figma make verify-bootstrap` succeeded: dependency installation and the
  supervised Express development server passed.
- Installation uses `npm ci` with the existing lockfile. Development uses the
  existing nodemon dependency, watches `api` and `public`, and respects `PORT`.
- No required sandbox credentials were identified. The application uses its
  existing in-memory MongoDB fallback when `MONGODB_URI` is absent; records are
  temporary and may be lost on restart.
- The dependency lifecycle includes mongodb-memory-server's postinstall binary
  download. Development logs confirmed MongoDB and the simulator started.
- Installation reported two moderate dependency vulnerabilities. Dependencies
  and the lockfile were left unchanged under the setup-only scope.

## Deployment blocker — confirmation required

`figma make verify-deploy` failed because `.figma/make/deploy` is missing.
There is no production build or deployable static output: `public/index.html`
depends on the Express `/api` routes and MongoDB. Publishing `public` alone
would break core application behavior. No misleading static deployment script
or adapter configuration was created.

`figma make verify-deploy-preview` initially reported the missing script.
Following the unsupported-runtime rule,
`figma make verify-deploy-preview --skip` returned `state: skipped`.

Before deployment setup can continue, confirm a hosting approach:

1. Keep the existing Vercel routing and deploy Express there with a managed
   MongoDB instance (`MONGODB_URI` is required by the existing Vercel code).
   This does not establish Figma Make publishing verification.
2. Separately authorize adapting the app to a supported Figma deployment
   runtime. This exceeds initial-import, setup-only changes.

Production deploy verification has **not** succeeded; initial setup is not
fully complete. Application source, dependencies, and Vercel configuration
remain unchanged.
