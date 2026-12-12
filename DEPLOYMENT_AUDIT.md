# StudyDesk deployment audit

## Scope

The uploaded project was inspected across its Django backend, React/Vite frontend, migrations, management command, dependency files, and Render Blueprint. Existing frontend screens/styles, Django models, serializers, business views, URL patterns, JWT flows, and migration files were retained.

## Changes made

- Made Django read `DJANGO_SECRET_KEY` and the legacy `SECRET_KEY` name, while refusing an insecure production fallback.
- Required `DATABASE_URL` when `DEBUG=False`; SQLite remains the local-development default.
- Added Render host detection and environment-driven CORS/CSRF origins.
- Kept `STATIC_ROOT` and WhiteNoise static-file storage configured.
- Added the missing database-aware `/api/health/` endpoint referenced by Render.
- Made `seed_seats` support the documented `--with-history` option.
- Added a production-safe `seed_seats --production` mode that creates missing seats only, preserves existing seat edits/assignments, and does not create demo accounts. It disables the known demo passwords if those old demo users exist; it does not delete users or reservations.
- Updated Render Blueprint commands, environment variables, frontend API URL, and README deployment steps.
- Expanded `.gitignore` to avoid committing local databases, environments, collected static files, and secrets.

## Checks performed

- Python source syntax compilation: PASS (`compileall`).
- JavaScript syntax checks for Vite config and API client: PASS (`node --check`).
- Render Blueprint YAML parsing: PASS.
- Confirmed existing migration files were retained and no model files were changed.
- Confirmed no `.env`, SQLite database, or private key file was included in the output package.

## Checks not completed in this environment

The audit environment could not reach the Python or npm package registries. Therefore these could not be executed here: Django `manage.py check`, migration consistency checks, Django unit tests, `collectstatic`, `npm ci`, and the Vite production build. Render must run these using its build environment. The package is configuration-reviewed and syntax-checked, but a successful live deployment has not been observed.

## Important production notes

- Configure a persistent PostgreSQL database and set `DATABASE_URL`; production settings intentionally fail fast if it is missing.
- Set `DJANGO_SECRET_KEY`, `ALLOWED_HOSTS`, and the exact frontend `CORS_ALLOWED_ORIGINS` in Render.
- Create the first librarian account securely through Django admin; the production seed does not create public demo credentials.
- The included Blueprint uses Render's Free Postgres plan for low-cost testing. Render documents that Free Postgres databases expire after 30 days; upgrade the database or use another persistent database before storing important user data.
- If the existing Render SQLite database contains data, switching to PostgreSQL does not automatically copy that data. Export/import it separately if it must be retained.
