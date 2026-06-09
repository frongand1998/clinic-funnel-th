function getUtmParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    utm_source: params.get("utm_source") || undefined,
    utm_medium: params.get("utm_medium") || undefined,
    utm_campaign: params.get("utm_campaign") || undefined,
    utm_content: params.get("utm_content") || undefined,
  };
}

function normalizeFormPayload(form) {
  const data = new FormData(form);
  return {
    full_name: String(data.get("full_name") || "").trim(),
    phone: String(data.get("phone") || "").trim() || undefined,
    line_id: String(data.get("line_id") || "").trim() || undefined,
    interest_service: String(data.get("interest_service") || "").trim(),
    budget_band: String(data.get("budget_band") || "").trim() || undefined,
    consent_given: data.get("consent_given") === "on",
    consent_version: "pdpa-v1",
    source: "landing_page",
    ...getUtmParams(),
  };
}

async function submitLead(payload) {
  const response = await fetch("/api/leads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (!response.ok || !data.ok) {
    const err = data.error || "ไม่สามารถส่งข้อมูลได้ในขณะนี้";
    throw new Error(err);
  }

  return data;
}

function setMessage(element, text, type) {
  element.textContent = text;
  element.classList.remove("error", "success");
  if (type) {
    element.classList.add(type);
  }
}

function initLeadForm() {
  const form = document.getElementById("clinic-lead-form");
  const message = document.getElementById("form-message");
  if (!form || !message) {
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    setMessage(message, "กำลังส่งข้อมูล...", null);

    try {
      const payload = normalizeFormPayload(form);
      if (
        !payload.full_name ||
        !payload.interest_service ||
        !payload.consent_given
      ) {
        throw new Error("กรุณากรอกข้อมูลให้ครบและยอมรับนโยบายความเป็นส่วนตัว");
      }
      const result = await submitLead(payload);
      form.reset();

      if (!result.line_delivery?.attempted) {
        setMessage(
          message,
          "ส่งข้อมูลเรียบร้อยแล้ว ทีมงานจะติดต่อกลับโดยเร็วที่สุด",
          "success",
        );
        return;
      }

      if (result.line_delivery?.ok) {
        setMessage(
          message,
          "ส่งข้อมูลเรียบร้อยแล้ว และส่งข้อความ LINE สำเร็จ",
          "success",
        );
        return;
      }

      setMessage(
        message,
        `ส่งข้อมูลสำเร็จ แต่ส่ง LINE ไม่สำเร็จ (${result.line_delivery?.reason || "unknown"})`,
        "error",
      );
    } catch (error) {
      setMessage(message, error.message || "เกิดข้อผิดพลาด", "error");
    }
  });
}

initLeadForm();
