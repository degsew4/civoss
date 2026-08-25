import { formatBytes, CATEGORY_COLORS } from "./i18n";

export default function printPdfReport({ t, lang, stats, score, cleanedBytes, files }) {
  const dir = lang === "he" ? "rtl" : "ltr";
  const now = new Date().toLocaleString(lang === "he" ? "he-IL" : "en-US");
  const scoreColor = score >= 80 ? "#10B981" : score >= 55 ? "#F59E0B" : "#EF4444";
  const cats = Object.entries(stats.byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(...cats.map(([, v]) => v), 1);
  const topFiles = files.filter((f) => f.safety === "safe").sort((a, b) => b.size - a.size).slice(0, 10);

  const catRows = cats.map(([k, v]) => `
    <div style="display:flex;align-items:center;gap:8px;margin:6px 0;">
      <span style="width:90px;font-size:12px;font-weight:600;">${t.categories[k] || k}</span>
      <div style="flex:1;background:#F1F5F9;border-radius:6px;height:14px;overflow:hidden;">
        <div style="width:${Math.round((v / maxCat) * 100)}%;height:100%;background:${CATEGORY_COLORS[k]};"></div>
      </div>
      <span style="width:80px;font-size:11px;font-family:monospace;text-align:end;">${formatBytes(v)}</span>
    </div>`).join("");

  const fileRows = topFiles.map((f) => `
    <tr>
      <td style="padding:5px 8px;border-bottom:1px solid #E2E8F0;font-size:11px;">${f.name}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #E2E8F0;font-size:10px;font-family:monospace;direction:ltr;">${f.path}</td>
      <td style="padding:5px 8px;border-bottom:1px solid #E2E8F0;font-size:11px;font-family:monospace;white-space:nowrap;">${formatBytes(f.size)}</td>
    </tr>`).join("");

  const html = `<!DOCTYPE html><html dir="${dir}" lang="${lang}"><head><meta charset="utf-8"><title>${t.report.title}</title>
  <style>@media print { .no-print { display:none; } } body{font-family:'Rubik','Heebo',Arial,sans-serif;color:#0F172A;margin:28px;}</style></head>
  <body>
    <div class="no-print" style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:10px;margin-bottom:16px;font-size:13px;">${t.report.printHint}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #2563EB;padding-bottom:12px;">
      <div>
        <h1 style="margin:0;font-size:24px;">${t.report.title}</h1>
        <p style="margin:4px 0 0;font-size:12px;color:#64748B;">${t.report.generated}: ${now}</p>
      </div>
      <div style="text-align:center;">
        <div style="width:74px;height:74px;border-radius:50%;border:6px solid ${scoreColor};display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;font-family:monospace;">${score}</div>
        <p style="margin:4px 0 0;font-size:11px;color:#64748B;">${t.report.scoreLabel}</p>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0;">
      ${[[t.report.totalScanned, stats.totalFiles.toLocaleString()], [t.report.totalSize, formatBytes(stats.totalSize)],
         [t.report.cleaned, formatBytes(cleanedBytes)], [t.report.potential, formatBytes(stats.reclaimable)]]
        .map(([label, val]) => `<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:10px;">
          <p style="margin:0;font-size:10px;color:#64748B;text-transform:uppercase;">${label}</p>
          <p style="margin:4px 0 0;font-size:17px;font-weight:800;font-family:monospace;">${val}</p></div>`).join("")}
    </div>
    <h2 style="font-size:15px;margin:16px 0 6px;">${t.report.breakdown}</h2>
    ${catRows}
    ${topFiles.length ? `<h2 style="font-size:15px;margin:18px 0 6px;">${t.report.topFiles}</h2>
    <table style="width:100%;border-collapse:collapse;"><tbody>${fileRows}</tbody></table>` : ""}
    <p style="margin-top:20px;font-size:11px;color:#10B981;font-weight:600;">🔒 ${t.report.privacyNote}</p>
  </body></html>`;

  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  setTimeout(() => w.print(), 400);
  return true;
}
