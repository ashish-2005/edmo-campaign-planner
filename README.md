<<<<<<< HEAD
# edmo-campaign-planner
=======
# EDMO 360 Campaign Planner

A full-stack campaign planning slice for **Connected University** (fictional institution, `example.edu` addresses). A Marketing user can turn an event brief into channel recommendations, draft assets, compliance-checked approvals, and a simulated launch with a full audit log.

## Setup (4 commands)

```bash
npm --prefix server install
npm --prefix client install
npm --prefix server run dev
npm --prefix client run dev
```

- API runs on `http://localhost:3001` (SQLite database stored at `server/data/edmo.sqlite`).
- Frontend runs on `http://localhost:5173` (proxies `/api` to `localhost:3001`).

### Demo Accounts

| Name | Email | Password | Role | Access |
| --- | --- | --- | --- | --- |
| Maya Patel | `maya.patel@example.edu` | `password123` | `marketing` | Full access to planner & API |
| Jordan Lee | `jordan.lee@example.edu` | `password123` | `admissions_advisor` | Blocked in UI and API (`403`) |

### Optional LLM Provider

By default the server uses the offline `TemplateTextGenerator`. To enable the optional OpenAI-compatible `LlmTextGenerator`, copy `server/.env.example` to `server/.env` and set `LLM_API_KEY` (never commit keys):

```env
LLM_API_KEY=your-api-key-here
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```

## Architecture Sketch

```text
React + Vite + Tailwind (client/)
        │  JWT Bearer auth (/api/*)
        ▼
Express 5 API (server/src/app.ts)
  ├── auth.ts         (JWT verification + Marketing role guard)
  ├── checks.ts       (Server-side char limits, forbidden promises, email consent)
  ├── generator/      (TextGenerator interface → TemplateTextGenerator | LlmTextGenerator)
  └── db.ts           (SQLite via better-sqlite3 + audit logging)
```

## Data Model

- **`users`**: `id`, `email`, `name`, `role` (`marketing` | `admissions_advisor`), `password_hash`, `created_at`
- **`campaigns`**: `id`, `event_type`, `program`, `title`, `date_time`, `audience`, `registration_goal`, `paid_budget`, `status` (`brief` | `recommended` | `plan_approved` | `launched`), `created_by`, `created_at`, `updated_at`, `launched_at`
- **`recommendations`**: `id`, `campaign_id`, `channel`, `label`, `audience`, `reason`, `budget`, `cost_per_registration`, `selected`
- **`assets`**: `id`, `campaign_id`, `recommendation_id`, `channel`, `kind` (`ad_copy` | `landing_page` | `registration_form`), `title`, `content_json`, `status` (`draft` | `approved`), `provider`, `version`, `updated_at`, `approved_at`, `approved_by`
- **`audit_logs`**: `id`, `campaign_id`, `user_id`, `user_email`, `user_name`, `user_role`, `action`, `details`, `created_at`

## Key Decisions

1. **Server-side enforcement**: Role checks (`403`), compliance checks (`422`), and launch approval gates (`409`) are enforced in Express, not only in the UI.
2. **Edit resets approval**: Any edit or regeneration sets an asset back to `draft`, forcing re-validation before launch.
3. **Pluggable text generation**: Both `TemplateTextGenerator` (offline default) and `LlmTextGenerator` (env-configured, falls back cleanly) implement the same `TextGenerator` interface.
4. **SQLite persistence**: All briefs, recommendations, assets, and audit logs survive page reloads and server restarts via `better-sqlite3`.

## Running Tests

```bash
npm --prefix server test
```

Includes 9 integration tests (`vitest` + `supertest`) covering unauthenticated `401`, advisor role `403`, recommendation count & empty-plan gate, Google Search headline/description limits, forbidden admission/outcome promises, missing email-consent checkbox, edit-resets-draft, launch gate, and audit logging.

## What I Would Build Next

- Natural-language chat panel ("Plan a webinar for the Online MBA on Jan 14 with $4,000") with explicit confirmation buttons before approvals and launch.
- Real channel preview cards (Google Search SERP preview, Meta/LinkedIn feed mockups).
- Deployment scripts and Postgres adapter for multi-instance production hosting.
- Multi-user approval workflows (e.g., legal/compliance reviewer role).

## AI Coding Tools Used

This project was built with assistance from Antigravity to scaffold the Express 5 + SQLite backend, React + Tailwind frontend, compliance checks, and Vitest test suite, all reviewed against the assignment specification.
>>>>>>> e5207e6 (Initial commit)
