// Builds the internal lead report emailed to Alphavito on each submission.
// The question catalogue is read from public/index.html so it never drifts from the app.
import { readFileSync } from "node:fs";
import { join } from "node:path";

let CATALOG = null;
function grab(src, name, open, close) {
  const start = src.indexOf(`const ${name} = ${open}`);
  if (start < 0) throw new Error(`catalogue block ${name} not found`);
  let depth = 0;
  for (let i = src.indexOf(open, start); i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") { // skip string literals
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++;
      continue;
    }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return src.slice(src.indexOf(open, start), i + 1);
  }
  throw new Error(`catalogue block ${name} not closed`);
}
// The site's static files are served by the Git deployment; read its page for the catalogue.
const CATALOG_URL = process.env.CATALOG_URL || "https://pdpl-readiness-37bj8zk0f-alphavitotsk.vercel.app/index.html";
export async function catalog() {
  if (CATALOG) return CATALOG;
  let src;
  try { src = readFileSync(join(process.cwd(), "public", "index.html"), "utf8"); }
  catch {
    const r = await fetch(CATALOG_URL, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(`catalogue fetch ${r.status}`);
    src = await r.text();
  }
  const ev = (code) => new Function(`return (${code});`)();
  CATALOG = {
    sections: ev(grab(src, "SECTIONS", "[", "]")),
    questions: ev(grab(src, "QUESTIONS", "[", "]")),
    services: ev(grab(src, "SERVICES", "{", "}")),
  };
  return CATALOG;
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const VAL = { yes: 1, partial: 0.5, no: 0, unsure: 0 };
const ANS = { yes: "Yes", partial: "Partly", no: "No", unsure: "Not sure" };
const PR = { 3: "Critical", 2: "High", 1: "Medium" };
const WHEN = { 3: "Start now", 2: "Within 30 days", 1: "Within 90 days" };
const SECTORS = { health: "Healthcare", edu: "Education", hr: "HR, payroll and outsourcing", ecom: "E-commerce and retail", fin: "Finance (non-bank), insurance", re: "Real estate", prof: "Professional services", mfg: "Manufacturing and logistics", tech: "Technology and telecom", bank: "Bank (Central Bank–supervised)", other: "Other" };
const ROLE = { both: "Controller and processor", controller: "Controller only", processor: "Processor only" };
const FLAG = { sensitive: "Sensitive data", children: "Children’s data", cloud: "Cloud or systems outside Egypt", mkt: "Marketing messages", cctv: "CCTV in public-facing areas", web: "Website or app", ai: "AI or analytics" };

// Same rules as the app (ER Art. 19 fee bands, DPO categories).
function fee(n) { n = Math.max(0, Math.floor(+n || 0)); if (n <= 100000) return 0;
  if (n <= 1000000) return Math.ceil(n / 100000) * 100;
  if (n <= 2000000) return Math.ceil((n - 1000000) / 100000) * 5000;
  if (n <= 3000000) return 50000 + Math.ceil((n - 2000000) / 100000) * 10000;
  if (n <= 4000000) return 150000 + Math.ceil((n - 3000000) / 100000) * 15000;
  if (n <= 5000000) return 300000 + Math.ceil((n - 4000000) / 100000) * 20000;
  return 666666; }
const dpoCat = (n) => (n <= 100000 ? "C" : n <= 2000000 ? "B" : "A");

export async function analyse(profile, answers) {
  const { questions } = await catalog();
  const qs = questions.filter((q) => !q.when || q.when(profile));
  let W = 0, G = 0; const bySec = {};
  for (const q of qs) { const v = VAL[answers[q.id]] ?? 0; W += q.w; G += q.w * v; const b = (bySec[q.s] ||= { w: 0, g: 0 }); b.w += q.w; b.g += q.w * v; }
  const gaps = qs.filter((q) => (VAL[answers[q.id]] ?? 0) < 1)
    .sort((a, b) => b.w - a.w || (VAL[answers[a.id]] ?? 0) - (VAL[answers[b.id]] ?? 0));
  const n = profile.records, single = profile.role !== "both", f0 = fee(n);
  const lic = ["General licence" + (profile.sensitive ? " (covering sensitive data)" : "")];
  if (profile.cloud) lic.push("Cross-border transfer"); if (profile.cctv) lic.push("CCTV licence or permit"); if (profile.mkt) lic.push("E-marketing (EDM)");
  return { qs, score: W ? Math.round((G / W) * 100) : 0, bySec, gaps, fee: single ? Math.round(f0 / 2) : f0, single, dpo: dpoCat(n), lic,
    unanswered: qs.filter((q) => !answers[q.id]).length };
}

const cairo = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" }).format(d) + " (Cairo)";
const band = (s) => (s >= 85 ? "Ready" : s >= 60 ? "Nearly ready" : s >= 35 ? "Partly ready" : "Early stage");
const th = 'style="background:#0B1F3A;color:#fff;padding:6px 8px;text-align:left;border:1px solid #D7DFE8"';
const td = 'style="padding:6px 8px;border:1px solid #D7DFE8;vertical-align:top"';
const table = (head, rows) => `<table cellspacing="0" style="border-collapse:collapse;width:100%;margin:6px 0 18px;font-size:13px">${head ? `<tr>${head.map((h) => `<th ${th}>${esc(h)}</th>`).join("")}</tr>` : ""}${rows.map((r) => `<tr>${r.map((c, i) => `<td ${td}${!head && i === 0 ? ' width="34%"' : ""}>${c}</td>`).join("")}</tr>`).join("")}</table>`;

// Returns { subject, html, attachmentHtml } for one lead.
export async function buildReport(lead, when = new Date()) {
  const { sections, services } = await catalog();
  const r = await analyse(lead.profile, lead.answers);
  const p = lead.profile;
  const src = lead.source === "download" ? "Report download" : "Review request";
  const flags = Object.keys(FLAG).filter((k) => p[k]).map((k) => FLAG[k]);
  const contact = [
    ["Source", esc(src)], ["Received", esc(cairo(when))], ["Name", `<b>${esc(lead.name)}</b>`],
    ["Mobile", lead.phone ? `<a href="tel:${esc(lead.phone)}">${esc(lead.phone)}</a>` : ""],
    ["Email", lead.email ? `<a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a>` : ""],
    ["Company", esc(p.company)], ["Sector", esc(SECTORS[p.sector] || p.sector)],
    ["Personal data records", esc(p.records.toLocaleString("en-US"))], ["Role", esc(ROLE[p.role] || p.role)],
    ["Applies to them", esc(flags.join(", ") || "None ticked")], ["Report language", lead.lang === "ar" ? "Arabic" : "English"],
  ].filter(([, v]) => v !== "");
  const result = [
    ["Readiness score", `<b>${r.score}%</b> — ${esc(band(r.score))}`],
    ["Open gaps", `${r.gaps.length} of ${r.qs.length} questions${r.unanswered ? ` (${r.unanswered} unanswered)` : ""}`],
    ["Licences needed", esc(r.lic.join(", "))],
    ["General licence fee", r.fee ? `EGP ${r.fee.toLocaleString("en-US")} per year${r.single ? " (half rate: single role)" : ""}` : "Free (up to 100,000 records)"],
    ["DPO category", esc(r.dpo)],
  ];
  const secRows = sections.filter((s) => r.bySec[s.id]).map((s) => [esc(s.en), `${Math.round((r.bySec[s.id].g / r.bySec[s.id].w) * 100)}%`]);
  const svcCount = {};
  for (const q of r.gaps) svcCount[q.svc] = (svcCount[q.svc] || 0) + q.w;
  const svcRows = Object.entries(svcCount).sort((a, b) => b[1] - a[1])
    .map(([k]) => [esc(k), esc(services[k]?.en || ""), String(r.gaps.filter((q) => q.svc === k).length)]);
  const gapRows = r.gaps.map((q) => [esc(PR[q.w]), esc(WHEN[q.w]), `${esc(q.en)}<br><span style="color:#56626E">Answer: ${esc(ANS[lead.answers[q.id]] || "Not answered")}</span>`, esc(q.aen), `${esc(q.svc)} · ${esc(q.ref)}`]);
  const secName = Object.fromEntries(sections.map((s) => [s.id, s.en]));
  const ansRows = r.qs.map((q) => [esc(secName[q.s]), esc(q.en), `<b>${esc(ANS[lead.answers[q.id]] || "—")}</b>`]);

  const body = `<h2 style="margin:0 0 4px;color:#0B1F3A">New PDPL Readiness Check lead</h2>
<p style="margin:0 0 14px;color:#56626E">${esc(src)} on pdpl.alphavito.com. Call within one working day; the action plan below is what the visitor saw.</p>
<h3 style="color:#E03D00;margin:14px 0 4px">Contact</h3>${table(null, contact)}
<h3 style="color:#E03D00;margin:14px 0 4px">Result</h3>${table(null, result)}
<h3 style="color:#E03D00;margin:14px 0 4px">Services to propose</h3>${svcRows.length ? table(["Code", "Service", "Gaps"], svcRows) : "<p>No gaps.</p>"}
<h3 style="color:#E03D00;margin:14px 0 4px">Score by area</h3>${table(["Area", "Score"], secRows)}
<h3 style="color:#E03D00;margin:14px 0 4px">Action plan (${r.gaps.length} gaps)</h3>${gapRows.length ? table(["Priority", "Timing", "Question and answer", "Action", "Service · reference"], gapRows) : "<p>No gaps found.</p>"}
<h3 style="color:#E03D00;margin:14px 0 4px">All answers</h3>${table(["Area", "Question", "Answer"], ansRows)}
<p style="color:#56626E;font-size:12px">The visitor agreed that Alphavito stores these details to contact them about PDPL services. Full record in Neon (table assessments).</p>`;

  const html = `<div style="font-family:Arial,Tahoma,sans-serif;color:#14202C;max-width:900px;line-height:1.45">${body}</div>`;
  const attachmentHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>PDPL lead report — ${esc(lead.name)}</title></head><body style="margin:24px">${html}</body></html>`;
  const subject = `PDPL lead (${lead.source === "download" ? "report download" : "review request"}): ${lead.name}${p.company ? ` (${p.company})` : ""} — ${r.score}%`;
  return { subject, html, attachmentHtml, score: r.score };
}
