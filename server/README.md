# Portfolio API (SQLite)

Express API that serves the portfolio content and powers the admin console at `/admin`.
Data lives in a single SQLite file (`better-sqlite3`, WAL mode).

## Local setup

```bash
cd server
cp .env.example .env          # fill in JWT_SECRET and the ADMIN_* values
npm install
npm start                     # creates data/portfolio.db, seeds content, creates the admin
npm test                      # integration tests against a throwaway database
```

On first start an empty database is seeded from `db/seedContent.json`, and an admin account is
created from `ADMIN_USERNAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Remove `ADMIN_PASSWORD` afterwards.

## Production (Render, Railway, Fly…)

SQLite needs a **persistent disk**. Without one, the database and uploads are wiped on every
deploy or restart.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `JWT_SECRET` | 48+ random bytes, e.g. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `DB_PATH` | a file on the persistent disk, e.g. `/var/data/portfolio.db` |
| `UPLOADS_DIR` | a folder on the same disk, e.g. `/var/data/uploads` |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first boot only |
| `GMAIL_USER`, `GMAIL_PASS`, `RECEIVER_EMAIL` | optional, for contact-form emails |

The server refuses to start in production without a strong `JWT_SECRET`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run admin` | Create or reset the admin from the `ADMIN_*` env vars; unlocks it and signs out every session. Add `-- --remove-others` to delete any other admin accounts. |
| `npm run seed` | Reset all portfolio content to `db/seedContent.json` (messages and admins are kept). |
| `npm run import:pg` | One-time copy of content and messages from the old PostgreSQL database (`DATABASE_URL`). Needs `npm install --no-save pg`. Never imports admin accounts; skips the hero unless `--include-intro`; flags suspicious links. |

## Security model

- **No sign-up route.** Admins exist only through the environment or `npm run admin` on the server.
- **Sessions:** HS256 JWTs (2 h) bound to issuer/audience and to a per-user `token_version`; logout,
  password change and `npm run admin` revoke every outstanding token. The console also signs out after 30 min idle.
- **Login:** bcrypt (cost 12), timing-equalised for unknown users, 10 attempts / 15 min per IP, and
  the account locks for 15 min after 5 failures.
- **Input:** every admin field is whitelisted, type- and length-checked; links must be `/path` or
  `http(s)`; `javascript:`, `data:` and `.onion` links are rejected.
- **Uploads:** extension + MIME + file signature must agree; random filenames; served with `nosniff` and a sandbox CSP.
- **Audit log:** every sign-in attempt and admin write is recorded with IP and shown under *Security* in the console.
- **Headers:** Helmet (strict CSP for the JSON API, HSTS in production), locked-down CORS, rate limits.
