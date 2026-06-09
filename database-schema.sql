-- Clinic Funnel Thailand (PostgreSQL)
-- Minimal schema for lead capture, follow-up, and funnel KPI.

create table if not exists clinics (
  id bigserial primary key,
  name text not null,
  line_oa_id text,
  timezone text not null default 'Asia/Bangkok',
  created_at timestamptz not null default now()
);

create table if not exists campaigns (
  id bigserial primary key,
  clinic_id bigint not null references clinics(id) on delete cascade,
  name text not null,
  source text not null,
  medium text,
  objective text,
  start_date date,
  end_date date,
  created_at timestamptz not null default now()
);

create table if not exists leads (
  id bigserial primary key,
  clinic_id bigint not null references clinics(id) on delete cascade,
  campaign_id bigint references campaigns(id) on delete set null,
  full_name text not null,
  phone text,
  line_id text,
  interest_service text not null,
  budget_band text,
  stage text not null default 'new',
  source text not null,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  consent_given boolean not null default false,
  consent_version text,
  consent_at timestamptz,
  first_contact_at timestamptz,
  booked_at timestamptz,
  showed_at timestamptz,
  won_at timestamptz,
  lost_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists lead_activities (
  id bigserial primary key,
  lead_id bigint not null references leads(id) on delete cascade,
  activity_type text not null,
  activity_at timestamptz not null default now(),
  actor text,
  notes text
);

create table if not exists appointments (
  id bigserial primary key,
  lead_id bigint not null references leads(id) on delete cascade,
  clinic_id bigint not null references clinics(id) on delete cascade,
  scheduled_at timestamptz not null,
  status text not null default 'booked',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists followup_jobs (
  id bigserial primary key,
  lead_id bigint not null references leads(id) on delete cascade,
  channel text not null default 'line',
  template_key text not null,
  send_at timestamptz not null,
  status text not null default 'queued',
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table if not exists ad_spend_daily (
  id bigserial primary key,
  clinic_id bigint not null references clinics(id) on delete cascade,
  campaign_id bigint references campaigns(id) on delete set null,
  spend_date date not null,
  spend_thb numeric(12,2) not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,
  created_at timestamptz not null default now(),
  unique (clinic_id, campaign_id, spend_date)
);

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_leads_updated_at on leads;
create trigger trg_leads_updated_at
before update on leads
for each row execute function set_updated_at();

drop trigger if exists trg_appointments_updated_at on appointments;
create trigger trg_appointments_updated_at
before update on appointments
for each row execute function set_updated_at();

create index if not exists idx_leads_clinic_stage on leads(clinic_id, stage);
create index if not exists idx_leads_created_at on leads(created_at);
create index if not exists idx_activities_lead on lead_activities(lead_id, activity_at);
create index if not exists idx_followup_jobs_due on followup_jobs(status, send_at);

-- Optional view for weekly KPI rollup.
create or replace view v_weekly_funnel_kpi as
select
  l.clinic_id,
  date_trunc('week', l.created_at)::date as week_start,
  count(*) as leads,
  count(*) filter (where l.first_contact_at is not null) as contacted,
  count(*) filter (where l.booked_at is not null) as booked,
  count(*) filter (where l.showed_at is not null) as showed,
  count(*) filter (where l.won_at is not null) as won
from leads l
group by 1, 2;
