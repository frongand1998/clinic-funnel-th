# Clinic Funnel TH App

Runnable MVP for Thailand clinic lead funnel:

- Thai landing page
- Lead capture API
- LINE acknowledgement and follow-up runner
- Appointment booking endpoint
- Daily KPI endpoint

## Prerequisites

- Node.js 20+

## Setup

1. Copy `.env.example` to `.env`.
2. Fill LINE credentials if available.
3. Install dependencies.
4. Start server.

```bash
cp .env.example .env
npm install
npm run dev
```

Open: `http://localhost:8080`

## API endpoints

- `GET /api/health`
- `GET /api/admin/config`
- `GET /api/admin/me` (requires LINE ID token)
- `GET /api/admin/leads?limit=20&stage=new&date=YYYY-MM-DD` (requires LINE ID token)
- `POST /api/leads`
- `POST /api/leads/:leadId/stage`
- `POST /api/appointments`
- `POST /api/followups/run-due`
- `POST /api/line/test-push`
- `GET /api/kpi/daily?date=YYYY-MM-DD`
- `POST /api/line/webhook`

## Sample API payloads

Create lead:

```json
{
  "full_name": "สมชาย ใจดี",
  "phone": "0812345678",
  "line_id": "U1234567890",
  "interest_service": "จัดฟันใส",
  "budget_band": "30,000 - 60,000",
  "consent_given": true,
  "consent_version": "pdpa-v1"
}
```

Admin page:

```bash
http://localhost:8080/admin
```

Admin leads API (requires Authorization: Bearer <LINE_ID_TOKEN>):

```bash
curl "http://localhost:8080/api/admin/leads?limit=20&stage=new&date=2026-06-09" \
  -H "Authorization: Bearer <LINE_ID_TOKEN>"
```

Update stage:

```json
{
  "stage": "contacted",
  "actor": "staff",
  "notes": "Called and confirmed interest"
}
```

Create appointment:

```json
{
  "lead_id": 1,
  "scheduled_at": "2026-06-09T09:30:00.000Z",
  "actor": "staff"
}
```

Run due follow-ups:

```bash
curl -X POST http://localhost:8080/api/followups/run-due
```

Test LINE push directly:

```bash
curl -X POST http://localhost:8080/api/line/test-push \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "text": "ทดสอบส่งข้อความจากระบบ"
  }'
```

## Notes

- Database file is stored at `app/data/clinic-funnel.db`.
- If LINE credentials are missing, follow-up sending is skipped or marked failed safely.
- This MVP does not provide medical advice and only supports marketing/booking workflow.

## Admin setup (LINE account)

1. Create LINE Login channel and LIFF app in LINE Developers.
2. Add these values in `.env`:

- `LINE_LOGIN_CHANNEL_ID`
- `LINE_LIFF_ID`
- `ADMIN_LINE_USER_IDS` (comma-separated LINE userId allowlist)

3. Restart server.
4. Open `/admin` and login with LINE.
