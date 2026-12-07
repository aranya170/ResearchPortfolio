# Portfolio API (PostgreSQL)

Express API that serves the portfolio content and powers the admin console at `/admin`.

- **Production:** a [Neon](https://neon.tech) PostgreSQL database (free tier), so the server can run on
  Render's free plan, which keeps no files between restarts. Uploaded images are stored in the database too.
- **Local development and tests:** [PGlite](https://pglite.dev), an embedded PostgreSQL in `server/data/pglite`;
  nothing to install, same SQL as production.

## Local setup

```bash
cd server
cp .env.example .env          # fill in JWT_SECRET and the ADMIN_* values
npm install
npm start                     # creates data/pglite, seeds content, creates the admin
npm test                      # integration tests against a throwaway database
```

On first start an empty database is seeded from `db/seedContent.json`, the images in `public/uploads` are
copied into the database, and an admin account is created from `ADMIN_USERNAME` / `ADMIN_EMAIL` /
`ADMIN_PASSWORD`. Remove `ADMIN_PASSWORD` afterwards.

## Production on Render (free) + Neon (free)

1. **Neon:** create a **new** project (region closest to Singapore) and copy its connection string
   (`postgresql://…neon.tech/…?sslmode=require`). Don't reuse an old project whose password has leaked.
2. **Render:** New → **Blueprint** → this repository. `render.yaml` defines the service; Render generates
   `JWT_SECRET` and asks for the rest:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | the Neon connection string from step 1 |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first boot only; 12+ character password |
| `RESEND_API_KEY`, `RECEIVER_EMAIL` | optional, for contact-form emails. Render's free plan blocks SMTP, so use a free [Resend](https://resend.com) API key; `RECEIVER_EMAIL` must be the email your Resend account uses. |

3. After the first successful deploy, delete `ADMIN_PASSWORD` in Render → Environment.

Free Render instances sleep after ~15 minutes without traffic; the first request afterwards takes 30–60 s.
The website renders its bundled content meanwhile and swaps in live data when the API answers.

The server refuses to start in production without a strong `JWT_SECRET`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run admin` | Create or reset the admin from the `ADMIN_*` env vars; unlocks it and signs out every session. Add `-- --remove-others` to delete any other admin accounts. Uses Neon when `DATABASE_URL` is set. |
| `npm run seed` | Reset all portfolio content to `db/seedContent.json` (messages, uploads and admins are kept). |

## Security model

- **No sign-up route.** Admins exist only through the environment or `npm run admin`.
- **Sessions:** HS256 JWTs (2 h) bound to issuer/audience and to a per-user `token_version`; logout,
  password change and `npm run admin` revoke every outstanding token. The console also signs out after 30 min idle.
- **Login:** bcrypt (cost 12), timing-equalised for unknown users, 10 attempts / 15 min per IP, and
  the account locks for 15 min after 5 failures.
- **Input:** every admin field is whitelisted, type- and length-checked; links must be `/path` or
  `http(s)`; `javascript:`, `data:` and `.onion` links are rejected.
- **Uploads:** 10 MB max; extension + MIME + file signature must agree; random names; served with `nosniff` and a sandbox CSP.
- **Audit log:** every sign-in attempt and admin write is recorded with IP and shown under *Security* in the console.
- **Headers:** Helmet (strict CSP for the JSON API, HSTS in production), locked-down CORS, rate limits.
