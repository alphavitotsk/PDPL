import { neon } from "@neondatabase/serverless";
import { buildReport } from "./_report.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE = /^01[0125]\d{8}$/;
const ANSWER = new Set(["yes", "partial", "no", "unsure"]);
const ROLES = new Set(["both", "controller", "processor"]);
const FLAGS = ["sensitive", "children", "cloud", "mkt", "cctv", "web", "ai"];

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const normPhone = (v) => str(v, 40).replace(/[\s\-().]/g, "").replace(/^(\+|00)?20(?=1)/, "0");

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Emails each new lead to Alphavito through Resend, with the full report (contact, result, action plan,
// all answers) in the body and as an HTML attachment. Failures are logged, never shown to the visitor:
// the lead is already stored in Neon.
function shortHtml(lead) {
  const rows = [
    ["Source", lead.source === "download" ? "Report download" : "Review request"],
    ["Name", lead.name],
    ["Mobile", lead.phone],
    ["Email", lead.email],
    ["Company", lead.profile.company],
    ["Sector", lead.profile.sector],
    ["Records", lead.profile.records.toLocaleString("en-US")],
    ["Role", lead.profile.role],
    ["Readiness score", `${lead.score}%`],
    ["Open gaps", lead.gaps.length],
    ["Language", lead.lang === "ar" ? "Arabic" : "English"],
  ].filter(([, v]) => v !== "" && v != null);
  return `<h2>New PDPL Readiness Check lead</h2><table cellpadding="6" style="border-collapse:collapse">${rows
    .map(([k, v]) => `<tr><td style="color:#56626E">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`)
    .join("")}</table>`;
}

async function notify(lead) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  let subject = `PDPL lead: ${lead.name}${lead.profile.company ? ` (${lead.profile.company})` : ""} — ${lead.score}%`;
  let html, attachments;
  try {
    const rep = await buildReport(lead);
    subject = rep.subject;
    html = rep.html;
    const safe = lead.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || "lead";
    attachments = [{ filename: `PDPL-lead-report-${safe}.html`, content: Buffer.from(rep.attachmentHtml, "utf8").toString("base64") }];
  } catch (err) {
    console.error("lead report build failed, sending summary", err);
    html = shortHtml(lead);
  }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        from: process.env.LEAD_FROM || "PDPL Readiness Check <noreply@alphavito.com>",
        to: (process.env.LEAD_NOTIFY_TO || "pdpl@alphavito.com").split(",").map((x) => x.trim()),
        reply_to: lead.email || undefined,
        subject,
        html,
        attachments,
      }),
    });
    if (!r.ok) console.error("lead email failed", r.status, await r.text());
  } catch (err) {
    console.error("lead email failed", err);
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const b = req.body && typeof req.body === "object" ? req.body : {};
  // "contact": the review form (email required). "download": the report gate (mobile required).
  const source = b.source === "download" ? "download" : "contact";
  const name = str(b.name, 120);
  const email = str(b.email, 200);
  const phone = normPhone(b.phone);
  const valid =
    name && b.consent === true && (!email || EMAIL.test(email)) && (!phone || MOBILE.test(phone)) &&
    (source === "download" ? phone : email);
  if (!valid) {
    return res.status(400).json({ error: "invalid_input" });
  }

  const p = b.profile && typeof b.profile === "object" ? b.profile : {};
  const profile = {
    company: str(p.company, 200),
    sector: str(p.sector, 20),
    records: Math.max(0, Math.min(Number.parseInt(p.records, 10) || 0, 1e12)),
    role: ROLES.has(p.role) ? p.role : "both",
  };
  for (const f of FLAGS) profile[f] = p[f] === true;

  const answers = {};
  if (b.answers && typeof b.answers === "object") {
    for (const [k, v] of Object.entries(b.answers)) {
      if (/^q\d{1,3}$/.test(k) && ANSWER.has(v)) answers[k] = v;
    }
  }
  const gaps = Array.isArray(b.gaps) ? b.gaps.filter((g) => typeof g === "string" && /^q\d{1,3}$/.test(g)).slice(0, 100) : [];
  const score = Math.max(0, Math.min(100, Math.round(Number(b.score) || 0)));

  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql`
      INSERT INTO assessments (source, name, email, phone, company, sector, records, role, lang, score, gaps, profile, answers, consent, user_agent)
      VALUES (${source}, ${name}, ${email || null}, ${phone || null}, ${profile.company || null}, ${profile.sector}, ${profile.records},
              ${profile.role}, ${b.lang === "ar" ? "ar" : "en"}, ${score}, ${gaps}, ${JSON.stringify(profile)}::jsonb,
              ${JSON.stringify(answers)}::jsonb, true, ${str(req.headers["user-agent"], 300)})`;
  } catch (err) {
    console.error("submit failed", err);
    return res.status(500).json({ error: "server_error" });
  }
  await notify({ source, name, email, phone, profile, answers, score, gaps, lang: b.lang });
  return res.status(201).json({ ok: true });
}
