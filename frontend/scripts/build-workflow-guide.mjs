/**
 * Builds docs/DP-FleetCore-Workflow-Guide.pdf from the screenshots + manifest written by
 * tests/e2e/workflow-guide.spec.ts.
 *
 *   GUIDE_OUT=<folder> npx playwright test workflow-guide
 *   node scripts/build-workflow-guide.mjs <folder> [out.pdf]
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const dir = process.argv[2] ?? 'test-results/workflow-guide';
const out = path.resolve(process.argv[3] ?? '../docs/DP-FleetCore-Workflow-Guide.pdf');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const img = (f) => `data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;

const sections = [];
for (const s of manifest.shots) {
  let sec = sections.find((x) => x.name === s.section);
  if (!sec) sections.push((sec = { name: s.section, shots: [] }));
  sec.shots.push(s);
}
const date = new Date(manifest.generatedAt).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

let n = 0;
const body = sections.map((sec) => `
  <section class="sec">
    <h2>${esc(sec.name)}</h2>
    ${sec.shots.map((s) => `
      <figure class="${s.mobile ? 'mobile' : ''}">
        <div class="cap"><span class="num">${++n}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.caption)}</p></div></div>
        <img src="${img(s.file)}" />
      </figure>`).join('')}
  </section>`).join('');

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm 13mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  .cover { height: 260mm; display: flex; flex-direction: column; justify-content: center; page-break-after: always; }
  .cover .brand { font-size: 11pt; letter-spacing: .14em; text-transform: uppercase; color: #2563eb; font-weight: 700; }
  .cover h1 { font-size: 30pt; margin: 8px 0 6px; line-height: 1.15; }
  .cover .sub { font-size: 13pt; color: #475569; max-width: 150mm; }
  .cover .meta { margin-top: 28px; color: #64748b; font-size: 10pt; }
  .toc { page-break-after: always; }
  .toc h2, .sec h2 { font-size: 17pt; border-bottom: 2px solid #2563eb; padding-bottom: 4px; margin: 0 0 12px; }
  .toc ol { padding-left: 0; list-style: none; }
  .toc li { padding: 6px 0; border-bottom: 1px solid #e2e8f0; font-size: 11.5pt; }
  .toc li span { color: #64748b; font-size: 10pt; }
  .flow { margin-top: 18px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 9.5pt; }
  .flow b { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 6px; padding: 3px 8px; font-weight: 600; }
  .sec { page-break-before: always; }
  figure { margin: 0 0 14px; page-break-inside: avoid; }
  .cap { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 6px; }
  .num { flex: none; width: 22px; height: 22px; border-radius: 50%; background: #2563eb; color: #fff; font-size: 9.5pt; font-weight: 700; display: flex; align-items: center; justify-content: center; margin-top: 2px; }
  h3 { margin: 0; font-size: 12pt; }
  .cap p { margin: 2px 0 0; color: #334155; }
  figure img { width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; max-height: 175mm; object-fit: contain; object-position: top; }
  figure.mobile { display: inline-block; width: 48.5%; vertical-align: top; margin-right: 2%; }
  figure.mobile:nth-of-type(2n) { margin-right: 0; }
  figure.mobile img { max-height: 150mm; }
</style></head><body>
  <div class="cover">
    <div class="brand">DP FleetCore · Dulan Progiciels</div>
    <h1>Workflow Guide</h1>
    <div class="sub">How a trucking company goes from requesting access to dispatching jobs, running the driver app, billing and timesheets — step by step, with screenshots of the real application.</div>
    <div class="flow">${['Request access', 'Approval', 'Activation', 'Setup', 'Dispatch', 'Driver app', 'Billing', 'Timesheets', 'Go live'].map((x) => `<b>${x}</b>`).join(' → ')}</div>
    <div class="meta">Generated ${esc(date)} from an automated end-to-end run · ${manifest.shots.length} screens</div>
  </div>
  <div class="toc"><h2>Contents</h2><ol>${sections.map((s) => `<li>${esc(s.name)} <span>— ${s.shots.map((x) => esc(x.title)).join(', ')}</span></li>`).join('')}</ol></div>
  ${body}
</body></html>`;

if (process.env.GUIDE_HTML) fs.writeFileSync(process.env.GUIDE_HTML, html);
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({
  path: out, format: 'A4', printBackground: true, displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: '<div style="font-size:8px;width:100%;padding:0 13mm;color:#94a3b8;display:flex;justify-content:space-between"><span>DP FleetCore — Workflow Guide</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
  margin: { top: '14mm', bottom: '16mm', left: '13mm', right: '13mm' },
});
await browser.close();
console.log(`Wrote ${out} (${manifest.shots.length} screenshots, ${manifest.problems.length} problems recorded)`);
