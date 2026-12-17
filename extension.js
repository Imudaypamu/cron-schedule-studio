'use strict';
const vscode = require('vscode');
const path = require('path');
const { parse, convert, lint } = require('./lib/cron');
const { scanText } = require('./lib/scan');
const { createPanel, findFiles, readText, relPath } = require('./lib/panel');

const VIEW = 'cronStudio.dashboard';
const SELECTOR = [{ scheme: 'file' }, { scheme: 'untitled' }];
const LANGS = new Set(['python', 'yaml', 'json', 'jsonc', 'terraform', 'hcl', 'java', 'kotlin', 'javascript', 'typescript', 'shellscript', 'plaintext', 'properties', 'toml', 'dockerfile', 'groovy', 'scala', 'go', 'csharp', 'crontab', 'markdown']);
let current = null;

function cfg() { return vscode.workspace.getConfiguration('cronStudio'); }
function tz() { const z = cfg().get('timeZone', 'UTC'); return z === 'local' ? Intl.DateTimeFormat().resolvedOptions().timeZone : z; }
function fmtDate(d, zone) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}
function zoneFor(s) { return s.kind === 'eventbridge' || s.kind === 'rate' ? 'UTC' : tz(); }

function analyze(expr, zone, n = 25) {
  const s = parse(expr);
  const z = zone || zoneFor(s);
  const runs = s.next(n, Date.now(), z);
  return { expr, kind: s.kind, description: s.describe(), zone: z, runs: runs.map((d) => +d), conversions: convert(s), lint: lint(s), perDay: s.kind === 'rate' ? 86400e3 / s.intervalMs : estimatePerDay(s, z) };
}
function estimatePerDay(s, z) { const from = Date.UTC(2024, 0, 1); const runs = s.next(5000, from, z).filter((d) => +d < from + 28 * 86400e3); return runs.length / 28; }

function scanDoc(doc) { if (!LANGS.has(doc.languageId) && !/crontab|\.cron$/i.test(doc.fileName)) return []; if (doc.lineCount > 20000) return []; return scanText(doc.getText(), doc.fileName); }

// ------------------------------------------------------------------ hover / codelens / diagnostics
const hoverProvider = {
  provideHover(doc, pos) {
    const hit = scanDoc(doc).find((x) => { const a = doc.positionAt(x.start); const b = doc.positionAt(x.end); return new vscode.Range(a, b).contains(pos); });
    if (!hit) return null;
    const md = new vscode.MarkdownString(undefined, true); md.isTrusted = true;
    try {
      const a = analyze(hit.expr, null, 6);
      md.appendMarkdown(`**⏱ ${a.description}**  \n\`${hit.expr}\` · ${a.kind === 'eventbridge' ? 'AWS EventBridge (UTC)' : a.kind === 'rate' ? 'AWS rate expression' : a.kind === 'quartz' ? 'Quartz / Spring' : 'Unix cron'} · ~${a.perDay >= 1 ? Math.round(a.perDay) + ' runs/day' : (a.perDay * 30).toFixed(1) + ' runs/month'}\n\n`);
      md.appendMarkdown(`**Next runs (${a.zone})**\n\n` + a.runs.map((t) => `- ${fmtDate(new Date(t), a.zone)}`).join('\n') + '\n\n');
      const c = a.conversions; const conv = [['Unix', c.unix], ['Quartz', c.quartz], ['EventBridge', c.eventbridge]].filter(([, v]) => v && v !== hit.expr);
      if (conv.length) md.appendMarkdown(conv.map(([k, v]) => `${k}: \`${v}\``).join(' · ') + '\n\n');
      a.lint.forEach((l) => md.appendMarkdown(`⚠️ **${l.title}**: ${l.detail}\n\n`));
      md.appendMarkdown(`[Open in Cron Studio](command:cronStudio.open?${encodeURIComponent(JSON.stringify([hit.expr]))})`);
    } catch (e) { md.appendMarkdown(`**Invalid schedule** \`${hit.expr}\`\n\n${e.message}`); }
    return new vscode.Hover(md, new vscode.Range(doc.positionAt(hit.start), doc.positionAt(hit.end)));
  }
};

class Lens {
  constructor() { this.emitter = new vscode.EventEmitter(); this.onDidChangeCodeLenses = this.emitter.event; }
  provideCodeLenses(doc) {
    if (!cfg().get('codeLens', true)) return [];
    return scanDoc(doc).map((x) => {
      const range = new vscode.Range(doc.positionAt(x.start), doc.positionAt(x.end));
      let title;
      try { const a = analyze(x.expr, null, 1); title = `⏱ ${a.description} · next ${a.runs.length ? fmtDate(new Date(a.runs[0]), a.zone) + ' ' + (a.zone === 'UTC' ? 'UTC' : '') : '—'}`; }
      catch (e) { title = `⚠ Invalid schedule: ${e.message}`; }
      return new vscode.CodeLens(range, { title: title.trim(), command: 'cronStudio.open', arguments: [x.expr] });
    });
  }
}

function refreshDiagnostics(doc, coll) {
  if (!cfg().get('diagnostics', true)) { coll.delete(doc.uri); return; }
  const diags = [];
  for (const x of scanDoc(doc)) {
    const range = new vscode.Range(doc.positionAt(x.start), doc.positionAt(x.end));
    try {
      const s = parse(x.expr);
      lint(s).filter((l) => l.severity !== 'info').forEach((l) => { const d = new vscode.Diagnostic(range, `${l.title}: ${l.detail}`, vscode.DiagnosticSeverity.Information); d.source = 'Cron Studio'; diags.push(d); });
    } catch (e) { const d = new vscode.Diagnostic(range, `Invalid schedule: ${e.message}`, vscode.DiagnosticSeverity.Warning); d.source = 'Cron Studio'; diags.push(d); }
  }
  coll.set(doc.uri, diags);
}

// ------------------------------------------------------------------ workspace scan
async function scanWorkspace() {
  const files = await findFiles('**/*.{py,yml,yaml,tf,json,java,kt,js,ts,sh,cron,toml,properties,scala,go,cs}', undefined, cfg().get('maxFiles', 3000));
  const jobs = [];
  await Promise.all(files.map(async (uri) => {
    let text; try { text = await readText(uri); } catch (_) { return; }
    if (text.length > 2e6) return;
    for (const x of scanText(text, uri.fsPath)) {
      const base = { file: uri.fsPath, rel: relPath(uri), line: x.line, col: x.col, source: x.source, name: x.name || path.basename(uri.fsPath), expr: x.expr };
      try {
        const s = parse(x.expr); const zone = zoneFor(s);
        const from = Date.now();
        const week = s.next(3000, from, zone).filter((d) => +d < from + 7 * 86400e3).map((d) => +d);
        jobs.push({ ...base, kind: s.kind, description: s.describe(), zone, next: week.slice(0, 1)[0] || (s.next(1, from, zone)[0] || null), week, lint: lint(s) });
      } catch (e) { jobs.push({ ...base, error: e.message }); }
    }
  }));
  jobs.sort((a, b) => (a.next || Infinity) - (b.next || Infinity));
  return { jobs, files: files.length, tz: tz(), scannedAt: Date.now() };
}

function show(context, expr, tab) {
  const { panel, reused, post } = createPanel(context, {
    viewType: VIEW, title: 'Cron Studio', script: 'app.js',
    initial: { expr: expr || null, tz: tz(), tab: tab || null },
    onMessage: async (msg, _p, postMsg) => {
      const p = msg.payload || {};
      if (msg.type === 'analyze') {
        try { postMsg('analysis', analyze(p.expr, p.zone || null, 25)); } catch (e) { postMsg('analysis', { expr: p.expr, error: e.message }); }
      } else if (msg.type === 'scan') { postMsg('workspace', await scanWorkspace()); }
      else if (msg.type === 'insert') {
        const ed = vscode.window.visibleTextEditors.find((e) => e.document.uri.scheme !== 'output');
        if (!ed) { vscode.env.clipboard.writeText(p.text); vscode.window.showInformationMessage('No editor open; copied to clipboard.'); return; }
        await ed.edit((b) => ed.selections.forEach((s) => b.replace(s, p.text)));
      }
    }
  });
  if (!reused) { current = { panel, post }; panel.onDidDispose(() => { current = null; }); }
  else { if (expr) post('focus', { expr }); if (tab) post('showTab', { tab }); }
}

const PRESETS = [
  ['Every 5 minutes', '*/5 * * * *'], ['Every hour at :00', '0 * * * *'], ['Daily at 02:00', '0 2 * * *'], ['Weekdays at 08:30', '30 8 * * 1-5'], ['Every Monday 07:00', '0 7 * * 1'],
  ['First day of month 03:00', '0 3 1 * *'], ['EventBridge: daily 02:00 UTC', 'cron(0 2 * * ? *)'], ['EventBridge: weekdays every 4h', 'cron(0 0/4 ? * MON-FRI *)'],
  ['EventBridge: last day of month', 'cron(0 9 L * ? *)'], ['EventBridge: rate 15 minutes', 'rate(15 minutes)'], ['Quartz: every 30 seconds', '0/30 * * * * ?'], ['Quartz: first Monday 09:00', '0 0 9 ? * 2#1']
];

function activate(context) {
  const coll = vscode.languages.createDiagnosticCollection('cronStudio');
  const lens = new Lens();
  const refresh = (doc) => refreshDiagnostics(doc, coll);
  vscode.workspace.textDocuments.forEach(refresh);
  let timer = null;
  context.subscriptions.push(coll,
    vscode.languages.registerHoverProvider(SELECTOR, hoverProvider),
    vscode.languages.registerCodeLensProvider(SELECTOR, lens),
    vscode.workspace.onDidOpenTextDocument(refresh),
    vscode.workspace.onDidChangeTextDocument((e) => { clearTimeout(timer); timer = setTimeout(() => refresh(e.document), 400); }),
    vscode.workspace.onDidCloseTextDocument((d) => coll.delete(d.uri)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('cronStudio')) { lens.emitter.fire(); vscode.workspace.textDocuments.forEach(refresh); } }),
    vscode.commands.registerCommand('cronStudio.open', (expr) => {
      const ed = vscode.window.activeTextEditor;
      if (!expr && ed && !ed.selection.isEmpty) expr = ed.document.getText(ed.selection).trim().replace(/^["']|["']$/g, '');
      show(context, typeof expr === 'string' ? expr : null);
    }),
    vscode.commands.registerCommand('cronStudio.workspace', () => show(context, null, 'workspace')),
    vscode.commands.registerCommand('cronStudio.insert', async () => {
      const pick = await vscode.window.showQuickPick(PRESETS.map(([label, expr]) => ({ label, description: expr, detail: (() => { try { return parse(expr).describe(); } catch (_) { return ''; } })(), expr })), { placeHolder: 'Insert a schedule expression', matchOnDescription: true });
      if (!pick) return;
      const ed = vscode.window.activeTextEditor;
      if (ed) await ed.edit((b) => ed.selections.forEach((s) => b.replace(s, pick.expr))); else vscode.env.clipboard.writeText(pick.expr);
    }),
    vscode.commands.registerCommand('cronStudio.explain', async () => {
      const ed = vscode.window.activeTextEditor;
      const sel = ed && !ed.selection.isEmpty ? ed.document.getText(ed.selection) : '';
      const expr = (sel || await vscode.window.showInputBox({ prompt: 'Cron, Quartz, cron(...) or rate(...) expression', placeHolder: '0 2 * * *' }) || '').trim().replace(/^["']|["']$/g, '');
      if (!expr) return;
      try { const a = analyze(expr, null, 3); vscode.window.showInformationMessage(`⏱ ${a.description} · next: ${a.runs.map((t) => fmtDate(new Date(t), a.zone)).join(' | ')} (${a.zone})`, 'Open in Cron Studio').then((c) => { if (c) vscode.commands.executeCommand('cronStudio.open', expr); }); }
      catch (e) { vscode.window.showErrorMessage(`Invalid schedule: ${e.message}`); }
    })
  );
  return { analyze, scanWorkspace };
}
function deactivate() {}
module.exports = { activate, deactivate };
