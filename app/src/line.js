const crypto = require("node:crypto");

const templates = {
  lead_ack: (serviceName, bookingLink) =>
    `ขอบคุณที่สนใจบริการ ${serviceName} ค่ะ\nทีมงานได้รับข้อมูลเรียบร้อยแล้ว และจะรีบติดต่อกลับโดยเร็วที่สุด\nหากต้องการล็อกคิวปรึกษาเบื้องต้น เลือกเวลาได้ที่ ${bookingLink}`,
  reminder_10m: (serviceName) =>
    `ขออนุญาตติดตามนะคะ หากต้องการประเมินเบื้องต้นสำหรับ ${serviceName} พิมพ์ สนใจ ได้ทันทีค่ะ`,
  reminder_24h: (serviceName, bookingLink) =>
    `ยังสนใจรับคำปรึกษา ${serviceName} อยู่ไหมคะ\nจองคิววันนี้มีสิทธิ์โปรเคสใหม่: ${bookingLink}`,
  reminder_72h: () =>
    "แจ้งเตือนสิทธิ์โปรเคสใหม่ใกล้หมดเขตค่ะ หากต้องการให้ทีมงานโทรกลับ พิมพ์ โทรกลับ ได้เลย",
};

function isLikelyLineUserId(userId) {
  return /^U[0-9A-Za-z]{32}$/.test(String(userId || ""));
}

function verifyLineSignature(rawBody, lineSignature, channelSecret) {
  if (!channelSecret || !lineSignature) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", channelSecret)
    .update(rawBody)
    .digest("base64");
  return crypto.timingSafeEqual(
    Buffer.from(expected),
    Buffer.from(lineSignature),
  );
}

function buildLineText(templateKey, interestService, bookingLink) {
  const serviceName = interestService || "บริการที่สนใจ";
  const fn = templates[templateKey];
  if (!fn) {
    return null;
  }
  if (templateKey === "lead_ack" || templateKey === "reminder_24h") {
    return fn(serviceName, bookingLink);
  }
  return fn(serviceName);
}

async function sendLineTextMessage(channelAccessToken, userId, text) {
  if (!channelAccessToken || !userId || !text) {
    return { skipped: true, reason: "missing_access_token_or_user_or_text" };
  }

  if (!isLikelyLineUserId(userId)) {
    return { skipped: true, reason: "invalid_user_id_format" };
  }

  if (String(channelAccessToken).length < 20) {
    return { skipped: true, reason: "invalid_access_token_format" };
  }

  const response = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${channelAccessToken}`,
    },
    body: JSON.stringify({
      to: userId,
      messages: [{ type: "text", text }],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`LINE push failed: ${response.status} ${body}`);
  }

  return { ok: true };
}

async function verifyLineIdToken(idToken, channelId) {
  if (!idToken || !channelId) {
    return { ok: false, reason: "missing_id_token_or_channel_id" };
  }

  const body = new URLSearchParams({
    id_token: idToken,
    client_id: channelId,
  });

  const response = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    return {
      ok: false,
      reason: `line_id_token_verify_failed: ${response.status} ${errorBody}`,
    };
  }

  const data = await response.json();
  if (!data.sub) {
    return { ok: false, reason: "line_id_token_missing_sub" };
  }

  return {
    ok: true,
    user: {
      userId: data.sub,
      name: data.name || null,
      picture: data.picture || null,
      email: data.email || null,
    },
  };
}

module.exports = {
  verifyLineSignature,
  buildLineText,
  sendLineTextMessage,
  isLikelyLineUserId,
  verifyLineIdToken,
};
