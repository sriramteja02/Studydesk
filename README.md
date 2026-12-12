# StudyDesk

React + Vite frontend and Django REST Framework backend for library seat discovery, reservations, check-in, and librarian management. Existing application routes and workflows are retained.

## Local development (Windows PowerShell)

**Terminal 1 — backend**
```powershell
cd backend
python -m venv env
.\env\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_seats --with-history
python manage.py runserver 8000
```

**Terminal 2 — frontend**
```powershell
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000. Local demo accounts: `Ishaan / secret123` (postgraduate student) and `Meher / secret123` (librarian). These accounts are created only by the local development seed command.

## Render deployment

The included `render.yaml` describes a Django API, React static site, and PostgreSQL database. Review service names and plans before applying the Blueprint. If configuring the existing services manually:

- Backend Root Directory: `backend`
- Backend Build Command: `pip install -r requirements.txt && python manage.py collectstatic --noinput`
- Backend Start Command: `python manage.py migrate --noinput && python manage.py seed_seats --production && gunicorn config.wsgi:application --bind 0.0.0.0:$PORT`
- Health Check Path: `/api/health/`
- Frontend Root Directory: `frontend`
- Frontend Build Command: `npm ci && npm run build`
- Frontend Publish Directory: `dist`

Set these backend environment variables in Render:

- `DEBUG=False`
- `DJANGO_SECRET_KEY` = a newly generated secret (do not commit it)
- `ALLOWED_HOSTS` = `.onrender.com` (also include any custom domain)
- `DATABASE_URL` = the Internal Database URL of your Render PostgreSQL database
- `CORS_ALLOWED_ORIGINS` = the exact deployed frontend origin, e.g. `https://studydesk-web.onrender.com`

Set this frontend build environment variable:

- `VITE_API_BASE_URL` = the backend URL, e.g. `https://studydesk-api-l165.onrender.com`

For a manually created service named `studydesk-api-l165`, make sure the actual frontend origin matches the value in `CORS_ALLOWED_ORIGINS`. The `.onrender.com` host entry allows Render subdomains; add your custom hostname explicitly.

Production seeding uses `seed_seats --production`: it creates missing seat records only, does not reset existing seat assignments/settings, does not create publicly guessable demo accounts, and disables the known demo passwords if those demo accounts were created by an earlier deployment. Existing user and reservation records are not deleted. Create the first librarian account through Django admin by creating a user and setting their `UserProfile.user_type` to `librarian`.

Do not use SQLite as the production database on Render unless you also configure and manage persistent storage. The production settings intentionally require `DATABASE_URL`.
