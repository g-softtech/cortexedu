# CortexEdu Admissions Notification Scheduler

Standalone Cloudflare Worker that triggers `POST https://api.thecortexsystems.com/api/v1/internal/admissions/notifications/process` every 15 minutes (`*/15 * * * *`).

## Setup & Deployment

```bash
cd infrastructure/cloudflare/admissions-notification-scheduler
npx wrangler login
npx wrangler secret put CRON_SECRET
npx wrangler deploy
```

`CRON_SECRET` must match the `CRON_SECRET` configured in `cortexedu-api` Vercel environment variables.

## Local Scheduled-Event Testing

```bash
npx wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"
```

## Logs

```bash
npx wrangler tail
```
