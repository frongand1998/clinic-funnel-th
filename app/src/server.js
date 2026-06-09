require("dotenv").config();

const path = require("node:path");
const express = require("express");
const { z } = require("zod");
const { config } = require("./config");
const { LEAD_STAGES } = require("./constants");
const {
  createLead,
  getRecentLeads,
  updateLeadStage,
  createAppointment,
  getDueFollowupJobs,
  markFollowupSent,
  markFollowupFailed,
  getDailyKpi,
} = require("./db");
const {
  verifyLineSignature,
  buildLineText,
  sendLineTextMessage,
  verifyLineIdToken,
} = require("./line");

const app = express();

app.use("/api/line/webhook", express.raw({ type: "application/json" }));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "..", "public")));

const leadSchema = z.object({
  full_name: z.string().min(2),
  phone: z.string().optional(),
  line_id: z.string().optional(),
  interest_service: z.string().min(2),
  budget_band: z.string().optional(),
  source: z.string().optional(),
  utm_source: z.string().optional(),
  utm_medium: z.string().optional(),
  utm_campaign: z.string().optional(),
  utm_content: z.string().optional(),
  consent_given: z.boolean(),
  consent_version: z.string().default("pdpa-v1"),
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "clinic-funnel-th",
    now: new Date().toISOString(),
  });
});

function getBearerToken(req) {
  const authHeader = String(req.get("authorization") || "");
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  return authHeader.slice(7).trim();
}

async function requireLineAdmin(req, res, next) {
  try {
    const idToken = getBearerToken(req);
    if (!idToken) {
      return res.status(401).json({ ok: false, error: "missing bearer token" });
    }

    const verified = await verifyLineIdToken(
      idToken,
      config.lineLoginChannelId,
    );
    if (!verified.ok) {
      return res.status(401).json({ ok: false, error: verified.reason });
    }

    const allowed = new Set(config.adminLineUserIds);
    if (allowed.size === 0) {
      return res
        .status(403)
        .json({ ok: false, error: "admin allowlist is empty" });
    }

    if (!allowed.has(verified.user.userId)) {
      return res.status(403).json({ ok: false, error: "not authorized" });
    }

    req.adminUser = verified.user;
    return next();
  } catch (error) {
    return res
      .status(500)
      .json({ ok: false, error: error.message || "admin_auth_failed" });
  }
}

app.post("/api/leads", async (req, res) => {
  const parsed = leadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, errors: parsed.error.issues });
  }

  if (!parsed.data.consent_given) {
    return res
      .status(400)
      .json({ ok: false, error: "PDPA consent is required" });
  }

  const lead = createLead(parsed.data);
  const lineDelivery = {
    attempted: Boolean(lead.line_id),
    ok: false,
    reason: null,
  };

  try {
    if (lead.line_id) {
      const text = buildLineText(
        "lead_ack",
        lead.interest_service,
        `${config.baseUrl}/book?lead_id=${lead.id}`,
      );
      const result = await sendLineTextMessage(
        config.lineChannelAccessToken,
        lead.line_id,
        text,
      );
      if (result.skipped) {
        lineDelivery.reason = result.reason;
      } else {
        lineDelivery.ok = true;
      }
    }
  } catch (error) {
    // Lead creation should not fail if LINE push fails.
    lineDelivery.reason = error.message;
    console.error(error);
  }

  return res.status(201).json({ ok: true, lead, line_delivery: lineDelivery });
});

app.get("/api/admin/config", (_req, res) => {
  return res.json({
    ok: true,
    liff_id: config.lineLiffId || null,
    login_channel_id: config.lineLoginChannelId || null,
  });
});

app.get("/api/admin/me", requireLineAdmin, (req, res) => {
  return res.json({ ok: true, admin: req.adminUser });
});

app.get("/api/admin/leads", requireLineAdmin, (req, res) => {
  const limitRaw = Number.parseInt(String(req.query.limit || "20"), 10);
  const limit = Number.isInteger(limitRaw)
    ? Math.max(1, Math.min(limitRaw, 200))
    : 20;

  const stageRaw =
    typeof req.query.stage === "string" ? String(req.query.stage).trim() : "";
  const stage = stageRaw.length > 0 ? stageRaw : null;
  if (stage && !LEAD_STAGES.has(stage)) {
    return res.status(400).json({ ok: false, error: "invalid stage" });
  }

  const dateRaw =
    typeof req.query.date === "string" ? String(req.query.date).trim() : "";
  const date = dateRaw.length > 0 ? dateRaw : null;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res
      .status(400)
      .json({ ok: false, error: "invalid date format (YYYY-MM-DD)" });
  }

  const leads = getRecentLeads({ limit, stage, date });
  return res.json({ ok: true, count: leads.length, leads });
});

app.post("/api/leads/:leadId/stage", (req, res) => {
  const leadId = Number(req.params.leadId);
  const stage = String(req.body.stage || "").trim();
  const actor = String(req.body.actor || "staff");
  const notes = typeof req.body.notes === "string" ? req.body.notes : null;

  if (!Number.isInteger(leadId) || leadId <= 0) {
    return res.status(400).json({ ok: false, error: "invalid lead id" });
  }

  if (!LEAD_STAGES.has(stage)) {
    return res.status(400).json({ ok: false, error: "invalid stage" });
  }

  const lead = updateLeadStage(leadId, stage, actor, notes);
  if (!lead) {
    return res.status(404).json({ ok: false, error: "lead not found" });
  }

  return res.json({ ok: true, lead });
});

const appointmentSchema = z.object({
  lead_id: z.number().int().positive(),
  scheduled_at: z.string().datetime(),
  actor: z.string().optional(),
});

const lineTestPushSchema = z.object({
  user_id: z.string().min(1),
  text: z.string().min(1).max(500).optional(),
});

app.post("/api/appointments", (req, res) => {
  const parsed = appointmentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, errors: parsed.error.issues });
  }

  const appointment = createAppointment(parsed.data);
  if (!appointment) {
    return res.status(404).json({ ok: false, error: "lead not found" });
  }

  return res.status(201).json({ ok: true, appointment });
});

app.post("/api/followups/run-due", async (_req, res) => {
  const jobs = getDueFollowupJobs(100);
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const job of jobs) {
    const message = buildLineText(
      job.template_key,
      job.interest_service,
      `${config.baseUrl}/book?lead_id=${job.lead_id}`,
    );

    try {
      const result = await sendLineTextMessage(
        config.lineChannelAccessToken,
        job.line_id,
        message,
      );
      if (result.skipped) {
        skipped += 1;
        markFollowupFailed(job.id, result.reason);
      } else {
        sent += 1;
        markFollowupSent(job.id);
      }
    } catch (error) {
      failed += 1;
      markFollowupFailed(job.id, error.message);
    }
  }

  return res.json({ ok: true, due: jobs.length, sent, failed, skipped });
});

app.post("/api/line/test-push", async (req, res) => {
  const parsed = lineTestPushSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, errors: parsed.error.issues });
  }

  const payload = parsed.data;
  const text =
    payload.text ||
    `LINE test message from clinic-funnel-th (${new Date().toISOString()})`;

  try {
    const result = await sendLineTextMessage(
      config.lineChannelAccessToken,
      payload.user_id,
      text,
    );
    if (result.skipped) {
      return res.status(400).json({ ok: false, reason: result.reason });
    }
    return res.json({ ok: true, sent: true });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.get("/api/kpi/daily", (req, res) => {
  const date =
    typeof req.query.date === "string" && req.query.date.trim().length > 0
      ? req.query.date
      : new Date().toISOString().slice(0, 10);

  const kpi = getDailyKpi(date);
  return res.json({ ok: true, kpi });
});

app.post("/api/line/webhook", (req, res) => {
  const lineSignature = req.get("x-line-signature") || "";
  const rawBody = req.body;

  const isValid = verifyLineSignature(
    rawBody,
    lineSignature,
    config.lineChannelSecret,
  );
  if (!isValid) {
    return res.status(401).json({ ok: false, error: "invalid signature" });
  }

  return res.json({ ok: true });
});

app.get("/admin", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "admin.html"));
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

app.listen(config.port, () => {
  console.log(`Clinic Funnel app listening on http://localhost:${config.port}`);
});
