const path = require("node:path");

const config = {
  port: Number(process.env.PORT || 8080),
  baseUrl: process.env.BASE_URL || "http://localhost:8080",
  lineChannelSecret: process.env.LINE_CHANNEL_SECRET || "",
  lineChannelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || "",
  lineLoginChannelId: process.env.LINE_LOGIN_CHANNEL_ID || "",
  lineLiffId: process.env.LINE_LIFF_ID || "",
  adminLineUserIds: String(process.env.ADMIN_LINE_USER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
  defaultClinicName: process.env.DEFAULT_CLINIC_NAME || "Demo Dental Bangkok",
  dbPath: path.join(__dirname, "..", "data", "clinic-funnel.db"),
};

module.exports = { config };
