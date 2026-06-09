let adminToken = null;

function setStatus(text, type) {
  const el = document.getElementById("status");
  if (!el) return;
  el.textContent = text || "";
  el.classList.remove("error", "success");
  if (type) el.classList.add(type);
}

function setAdminMeta(text) {
  const el = document.getElementById("admin-meta");
  if (!el) return;
  el.textContent = text;
}

function buildQuery(formData) {
  const params = new URLSearchParams();
  const stage = String(formData.get("stage") || "").trim();
  const date = String(formData.get("date") || "").trim();
  const limit = String(formData.get("limit") || "20").trim();

  params.set("limit", limit || "20");
  if (stage) params.set("stage", stage);
  if (date) params.set("date", date);
  return params.toString();
}

async function apiGet(path) {
  const response = await fetch(path, {
    headers: {
      Authorization: `Bearer ${adminToken}`,
    },
  });

  const data = await response.json();
  if (!response.ok || !data.ok) {
    throw new Error(data.error || "request_failed");
  }
  return data;
}

function renderLeads(leads) {
  const tbody = document.getElementById("leads-body");
  if (!tbody) return;

  if (!Array.isArray(leads) || leads.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7">ไม่พบข้อมูลตามเงื่อนไข</td></tr>';
    return;
  }

  tbody.innerHTML = leads
    .map((lead) => {
      return `
        <tr>
          <td>${lead.id ?? ""}</td>
          <td>${lead.full_name ?? ""}</td>
          <td>${lead.phone ?? ""}</td>
          <td>${lead.line_id ?? ""}</td>
          <td>${lead.interest_service ?? ""}</td>
          <td>${lead.stage ?? ""}</td>
          <td>${lead.created_at ?? ""}</td>
        </tr>
      `;
    })
    .join("");
}

async function loadLeadsFromForm(form) {
  if (!adminToken) {
    setStatus("ยังไม่ล็อกอิน LINE", "error");
    return;
  }

  const query = buildQuery(new FormData(form));
  setStatus("กำลังโหลดข้อมูล...", null);

  try {
    const data = await apiGet(`/api/admin/leads?${query}`);
    renderLeads(data.leads);
    setStatus(`โหลดสำเร็จ ${data.count} รายการ`, "success");
  } catch (error) {
    setStatus(`โหลดข้อมูลไม่สำเร็จ (${error.message})`, "error");
  }
}

async function initAdminAuth() {
  const loginBtn = document.getElementById("login-btn");
  const filtersForm = document.getElementById("filters-form");
  if (!loginBtn || !filtersForm) return;

  loginBtn.addEventListener("click", () => {
    if (!window.liff) {
      setStatus("ไม่พบ LIFF SDK", "error");
      return;
    }
    window.liff.login({});
  });

  filtersForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await loadLeadsFromForm(filtersForm);
  });

  try {
    const configResp = await fetch("/api/admin/config");
    const configData = await configResp.json();
    const liffId = configData.liff_id;

    if (!liffId) {
      setAdminMeta("ยังไม่ได้ตั้งค่า LINE_LIFF_ID ในระบบ");
      setStatus("กรุณาตั้งค่า LINE_LIFF_ID ก่อน", "error");
      return;
    }

    if (!window.liff) {
      setAdminMeta("โหลด LIFF SDK ไม่สำเร็จ");
      setStatus("โหลด LIFF SDK ไม่สำเร็จ", "error");
      return;
    }

    await window.liff.init({ liffId });

    if (!window.liff.isLoggedIn()) {
      setAdminMeta("ยังไม่ล็อกอิน LINE");
      setStatus("กดปุ่ม Login with LINE เพื่อเข้าสู่ระบบ", null);
      return;
    }

    adminToken = window.liff.getIDToken();
    if (!adminToken) {
      setAdminMeta("ไม่พบ ID token จาก LINE");
      setStatus("ไม่พบ ID token จาก LINE", "error");
      return;
    }

    const me = await apiGet("/api/admin/me");
    setAdminMeta(`ล็อกอินเป็น ${me.admin.name || me.admin.userId}`);
    setStatus("ยืนยันสิทธิ์แอดมินสำเร็จ", "success");
    await loadLeadsFromForm(filtersForm);
  } catch (error) {
    setAdminMeta("ไม่ได้รับสิทธิ์เข้าถึง");
    setStatus(`เข้าสู่ระบบไม่สำเร็จ (${error.message})`, "error");
  }
}

initAdminAuth();
