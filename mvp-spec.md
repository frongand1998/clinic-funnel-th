# MVP Spec: Clinic Funnel Thailand

## Product objective
Increase qualified consultation bookings for one clinic service line (dental recommended first).

## Primary user roles
- Admin: owner/manager sees KPI and pipeline.
- Staff: calls leads, updates stages, books appointments.
- Lead (prospect): submits form, chats on LINE, books consult.

## Core funnel stages
1. Ad click
2. Landing page view
3. Lead submit
4. First contact completed
5. Appointment booked
6. Show-up
7. Treatment closed (optional for ROI reporting)

## MVP features (must-have)
1. Thai landing page
- Offer-focused single page
- Lead form with PDPA consent
- CTA to add LINE OA

2. Lead ingestion
- Create lead record from form submit
- Save UTM fields and source campaign
- Trigger instant staff notification

3. LINE auto-follow-up
- Instant acknowledgement message
- Reminder sequence at +10 min, +24 hr, +72 hr if no booking
- Stop reminder sequence when appointment is booked

4. CRM-lite pipeline
- Stages: new, contacted, booked, no-show, showed, won, lost
- Notes field for call outcomes
- Follow-up task date

5. KPI dashboard data export
- Daily leads
- Contact rate
- Booking rate
- Show-up rate
- Cost per lead
- Cost per booking

## Non-goals for MVP
- Multi-branch support
- Complex doctor schedule optimization
- E-sign and payment gateway
- AI chatbot with NLP

## Acceptance criteria
- Staff receives lead alert within 30 seconds after submit.
- Lead receives first LINE response in less than 10 seconds.
- Reminder flow can be paused automatically on booking.
- Dashboard can display weekly booking and show-up metrics.
- All form entries store consent timestamp and policy version.

## Tech notes
- Keep forms short (5 fields max before submit).
- Use webhook signature verification for LINE events.
- Use idempotency key on lead creation to avoid duplicates.
