const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { config } = require("./config");
const { TERMINAL_FOLLOWUP_STAGES } = require("./constants");

const dbDir = path.dirname(config.dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");

db.exec(`
create table if not exists clinics (
  id integer primary key autoincrement,
  name text not null,
  line_oa_id text,
  timezone text not null default 'Asia/Bangkok',
  created_at text not null default (datetime('now'))
);

create table if not exists campaigns (
  id integer primary key autoincrement,
  clinic_id integer not null,
  name text not null,
  source text not null,
  medium text,
  objective text,
  start_date text,
  end_date text,
  created_at text not null default (datetime('now')),
  foreign key (clinic_id) references clinics(id) on delete cascade
);

create table if not exists leads (
  id integer primary key autoincrement,
  clinic_id integer not null,
  campaign_id integer,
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
  consent_given integer not null default 0,
  consent_version text,
  consent_at text,
  first_contact_at text,
  booked_at text,
  showed_at text,
  won_at text,
  lost_reason text,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now')),
  foreign key (clinic_id) references clinics(id) on delete cascade,
  foreign key (campaign_id) references campaigns(id) on delete set null
);

create table if not exists lead_activities (
  id integer primary key autoincrement,
  lead_id integer not null,
  activity_type text not null,
  activity_at text not null default (datetime('now')),
  actor text,
  notes text,
  foreign key (lead_id) references leads(id) on delete cascade
);

create table if not exists appointments (
  id integer primary key autoincrement,
  lead_id integer not null,
  clinic_id integer not null,
  scheduled_at text not null,
  status text not null default 'booked',
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now')),
  foreign key (lead_id) references leads(id) on delete cascade,
  foreign key (clinic_id) references clinics(id) on delete cascade
);

create table if not exists followup_jobs (
  id integer primary key autoincrement,
  lead_id integer not null,
  channel text not null default 'line',
  template_key text not null,
  send_at text not null,
  status text not null default 'queued',
  error_message text,
  created_at text not null default (datetime('now')),
  sent_at text,
  foreign key (lead_id) references leads(id) on delete cascade
);

create table if not exists ad_spend_daily (
  id integer primary key autoincrement,
  clinic_id integer not null,
  campaign_id integer,
  spend_date text not null,
  spend_thb real not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,
  created_at text not null default (datetime('now')),
  unique (clinic_id, campaign_id, spend_date),
  foreign key (clinic_id) references clinics(id) on delete cascade,
  foreign key (campaign_id) references campaigns(id) on delete set null
);

create index if not exists idx_leads_clinic_stage on leads(clinic_id, stage);
create index if not exists idx_leads_created_at on leads(created_at);
create index if not exists idx_followup_jobs_due on followup_jobs(status, send_at);
`);

const nowSql = `datetime('now')`;

function seedClinic() {
  const existing = db.prepare("select id from clinics limit 1").get();
  if (existing) {
    return existing.id;
  }
  const result = db
    .prepare("insert into clinics (name) values (?)")
    .run(config.defaultClinicName);
  return Number(result.lastInsertRowid);
}

const defaultClinicId = seedClinic();

function createLead(input) {
  const stmt = db.prepare(`
    insert into leads (
      clinic_id, full_name, phone, line_id, interest_service, budget_band,
      source, utm_source, utm_medium, utm_campaign, utm_content,
      consent_given, consent_version, consent_at
    ) values (
      @clinic_id, @full_name, @phone, @line_id, @interest_service, @budget_band,
      @source, @utm_source, @utm_medium, @utm_campaign, @utm_content,
      @consent_given, @consent_version, @consent_at
    )
  `);

  const result = stmt.run({
    clinic_id: input.clinic_id || defaultClinicId,
    full_name: input.full_name,
    phone: input.phone || null,
    line_id: input.line_id || null,
    interest_service: input.interest_service,
    budget_band: input.budget_band || null,
    source: input.source || "landing_page",
    utm_source: input.utm_source || null,
    utm_medium: input.utm_medium || null,
    utm_campaign: input.utm_campaign || null,
    utm_content: input.utm_content || null,
    consent_given: input.consent_given ? 1 : 0,
    consent_version: input.consent_version || null,
    consent_at: input.consent_given ? new Date().toISOString() : null,
  });

  const leadId = Number(result.lastInsertRowid);
  addLeadActivity(leadId, "lead_created", "system", "Lead captured from form");
  enqueueDefaultFollowups(leadId);
  return getLeadById(leadId);
}

function getLeadById(leadId) {
  return db.prepare("select * from leads where id = ?").get(leadId);
}

function getRecentLeads(options = 20) {
  // Backward compatible: allow calling with a number limit.
  const input =
    typeof options === "number" ? { limit: options } : options || {};

  const limit = Number.isInteger(input.limit)
    ? Math.max(1, Math.min(input.limit, 200))
    : 20;

  const where = [];
  const params = [];

  if (input.stage) {
    where.push("stage = ?");
    params.push(input.stage);
  }

  if (input.date) {
    where.push("date(created_at) = date(?)");
    params.push(input.date);
  }

  const whereSql = where.length > 0 ? `where ${where.join(" and ")}` : "";
  return db
    .prepare(`select * from leads ${whereSql} order by id desc limit ?`)
    .all(...params, limit);
}

function addLeadActivity(leadId, activityType, actor = "system", notes = null) {
  db.prepare(
    `insert into lead_activities (lead_id, activity_type, actor, notes) values (?, ?, ?, ?)`,
  ).run(leadId, activityType, actor, notes);
}

function enqueueDefaultFollowups(leadId) {
  const enqueue = db.prepare(
    `insert into followup_jobs (lead_id, template_key, send_at) values (?, ?, ?)`,
  );

  const now = Date.now();
  const tenMin = new Date(now + 10 * 60 * 1000).toISOString();
  const twentyFourHours = new Date(now + 24 * 60 * 60 * 1000).toISOString();
  const seventyTwoHours = new Date(now + 72 * 60 * 60 * 1000).toISOString();

  const tx = db.transaction(() => {
    enqueue.run(leadId, "reminder_10m", tenMin);
    enqueue.run(leadId, "reminder_24h", twentyFourHours);
    enqueue.run(leadId, "reminder_72h", seventyTwoHours);
  });

  tx();
}

function updateLeadStage(leadId, stage, actor = "staff", notes = null) {
  const lead = getLeadById(leadId);
  if (!lead) {
    return null;
  }

  const stageFieldMap = {
    contacted: "first_contact_at",
    booked: "booked_at",
    showed: "showed_at",
    won: "won_at",
  };

  db.prepare(
    "update leads set stage = ?, updated_at = datetime('now') where id = ?",
  ).run(stage, leadId);

  const field = stageFieldMap[stage];
  if (field) {
    db.prepare(
      `update leads set ${field} = ${nowSql}, updated_at = datetime('now') where id = ?`,
    ).run(leadId);
  }

  if (TERMINAL_FOLLOWUP_STAGES.has(stage)) {
    db.prepare(
      "update followup_jobs set status = 'cancelled' where lead_id = ? and status = 'queued'",
    ).run(leadId);
  }

  addLeadActivity(leadId, "stage_changed", actor, notes || `Stage -> ${stage}`);
  return getLeadById(leadId);
}

function createAppointment(input) {
  const lead = getLeadById(input.lead_id);
  if (!lead) {
    return null;
  }

  const result = db
    .prepare(
      `insert into appointments (lead_id, clinic_id, scheduled_at, status) values (?, ?, ?, 'booked')`,
    )
    .run(input.lead_id, lead.clinic_id, input.scheduled_at);

  updateLeadStage(
    input.lead_id,
    "booked",
    input.actor || "staff",
    "Appointment booked",
  );
  addLeadActivity(
    input.lead_id,
    "appointment_created",
    input.actor || "staff",
    input.scheduled_at,
  );

  return db
    .prepare("select * from appointments where id = ?")
    .get(Number(result.lastInsertRowid));
}

function getDueFollowupJobs(limit = 100) {
  return db
    .prepare(
      `
      select j.*, l.full_name, l.line_id, l.interest_service
      from followup_jobs j
      join leads l on l.id = j.lead_id
      where j.status = 'queued' and j.send_at <= datetime('now')
      order by j.send_at asc
      limit ?
      `,
    )
    .all(limit);
}

function markFollowupSent(jobId) {
  db.prepare(
    "update followup_jobs set status = 'sent', sent_at = datetime('now') where id = ?",
  ).run(jobId);
}

function markFollowupFailed(jobId, errorMessage) {
  db.prepare(
    "update followup_jobs set status = 'failed', error_message = ? where id = ?",
  ).run(errorMessage, jobId);
}

function getDailyKpi(date) {
  const leadStats = db
    .prepare(
      `
      select
        count(*) as leads,
        sum(case when first_contact_at is not null then 1 else 0 end) as contacted,
        sum(case when booked_at is not null then 1 else 0 end) as booked,
        sum(case when showed_at is not null then 1 else 0 end) as showed,
        sum(case when won_at is not null then 1 else 0 end) as won
      from leads
      where date(created_at) = date(?)
      `,
    )
    .get(date);

  const spendStats = db
    .prepare(
      `select coalesce(sum(spend_thb), 0) as spend_thb, coalesce(sum(impressions), 0) as impressions,
              coalesce(sum(clicks), 0) as clicks
       from ad_spend_daily
       where spend_date = date(?)`,
    )
    .get(date);

  const leads = Number(leadStats.leads || 0);
  const booked = Number(leadStats.booked || 0);
  const contacted = Number(leadStats.contacted || 0);
  const showed = Number(leadStats.showed || 0);
  const won = Number(leadStats.won || 0);
  const spend = Number(spendStats.spend_thb || 0);

  const cpl = leads > 0 ? spend / leads : 0;
  const cpb = booked > 0 ? spend / booked : 0;

  return {
    date,
    spend_thb: spend,
    impressions: Number(spendStats.impressions || 0),
    clicks: Number(spendStats.clicks || 0),
    leads,
    contacted,
    booked,
    showed,
    won,
    cpl_thb: Number(cpl.toFixed(2)),
    cpb_thb: Number(cpb.toFixed(2)),
    contact_rate_pct:
      leads > 0 ? Number(((contacted / leads) * 100).toFixed(2)) : 0,
    booking_rate_pct:
      leads > 0 ? Number(((booked / leads) * 100).toFixed(2)) : 0,
    showup_rate_pct:
      booked > 0 ? Number(((showed / booked) * 100).toFixed(2)) : 0,
    win_rate_pct: showed > 0 ? Number(((won / showed) * 100).toFixed(2)) : 0,
  };
}

function addAdSpendDaily(input) {
  db.prepare(
    `
    insert into ad_spend_daily (clinic_id, spend_date, spend_thb, impressions, clicks)
    values (?, date(?), ?, ?, ?)
    on conflict(clinic_id, campaign_id, spend_date) do nothing
    `,
  ).run(
    input.clinic_id || defaultClinicId,
    input.spend_date,
    input.spend_thb,
    input.impressions,
    input.clicks,
  );
}

module.exports = {
  createLead,
  getLeadById,
  getRecentLeads,
  updateLeadStage,
  createAppointment,
  getDueFollowupJobs,
  markFollowupSent,
  markFollowupFailed,
  getDailyKpi,
  addAdSpendDaily,
};
