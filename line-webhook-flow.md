# LINE Webhook Flow (Thailand Clinic Funnel)

## Event flow
1. User submits landing page form.
2. Backend creates lead record and marks stage=new.
3. Backend sends push message via LINE Messaging API if user already connected.
4. Backend queues follow-up jobs (+10m, +24h, +72h).
5. Staff calls lead and updates stage.
6. On booking, backend cancels remaining follow-up jobs.

## Webhook endpoints
- `POST /api/line/webhook`
- `POST /api/leads`
- `POST /api/appointments`
- `POST /api/followups/run-due`

## Verify LINE signature
- Validate `x-line-signature` using channel secret.
- Reject invalid signature with 401.
- Log event ID for idempotency.

## Message templates (Thai)

### template: `lead_ack`
สวัสดีค่ะ ขอบคุณที่สนใจบริการ {{service_name}} ของเรา
ทีมงานได้รับข้อมูลแล้ว และจะติดต่อกลับโดยเร็วที่สุดค่ะ
หากสะดวก สามารถเลือกช่วงเวลานัดปรึกษาได้เลย: {{booking_link}}

### template: `reminder_10m`
ขออนุญาตติดตามนะคะ
หากต้องการประเมินเบื้องต้นสำหรับ {{service_name}} สามารถพิมพ์ "สนใจ" ได้ทันทีค่ะ

### template: `reminder_24h`
สวัสดีค่ะ ยังสนใจรับคำปรึกษา {{service_name}} อยู่ไหมคะ
จองคิววันนี้มีสิทธิ์รับโปรสำหรับเคสใหม่ค่ะ: {{booking_link}}

### template: `reminder_72h`
แจ้งเตือนสิทธิ์โปรเคสใหม่ใกล้หมดเขตค่ะ
หากต้องการให้ทีมงานโทรกลับ พิมพ์ "โทรกลับ" ได้เลย

## Scheduling logic
- When lead is created:
  - enqueue `reminder_10m` at now + 10 min
  - enqueue `reminder_24h` at now + 24 hr
  - enqueue `reminder_72h` at now + 72 hr
- When stage changes to booked/showed/won:
  - mark queued follow-up jobs as `cancelled`

## Stage transition rules
- `new` -> `contacted`
- `contacted` -> `booked`
- `booked` -> `showed` or `no-show`
- `showed` -> `won` or `lost`

## Minimal pseudo-code
```ts
if (leadCreated) {
  schedule('reminder_10m', now + 10 * MINUTE)
  schedule('reminder_24h', now + 24 * HOUR)
  schedule('reminder_72h', now + 72 * HOUR)
}

if (leadStage in ['booked', 'showed', 'won']) {
  cancelQueuedFollowups(leadId)
}
```
