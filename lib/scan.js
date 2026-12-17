'use strict';
/** Find schedule expressions in source/config files (Airflow, EventBridge, Terraform, CloudFormation, SAM/Serverless, GitHub Actions, Kubernetes, Spring, crontab, Glue). */

const Q = `["'\`]`;
const PATTERNS = [
  { source: 'EventBridge', re: /(cron\([^)\n]{9,80}\)|rate\(\s*\d+\s+(?:minutes?|hours?|days?)\s*\))/g },
  { source: 'Airflow', re: new RegExp(`\\bschedule(?:_interval)?\\s*=\\s*${Q}([^"'\`\\n]+)${Q}`, 'g'), group: 1 },
  { source: 'GitHub Actions', re: /-\s*cron\s*:\s*["']([^"'\n]+)["']/g, group: 1 },
  { source: 'Kubernetes / YAML', re: /^\s*schedule\s*:\s*["']?([^"'\n#]+?)["']?\s*(?:#.*)?$/gm, group: 1 },
  { source: 'Spring', re: /@Scheduled\s*\(\s*cron\s*=\s*"([^"]+)"/g, group: 1 },
  { source: 'Python', re: /\b(?:CronTrigger\.from_crontab|croniter|crontab)\s*\(\s*["']([^"']+)["']/g, group: 1 },
  { source: 'Config', re: /["']?(?:cron|cron_expression|schedule_expression|ScheduleExpression|Schedule)["']?\s*[:=]\s*["']([^"'\n]{9,80})["']/g, group: 1 },
  { source: 'crontab', re: /^\s*((?:@(?:yearly|annually|monthly|weekly|daily|midnight|hourly))|(?:[\d*,/\-A-Za-z?#LW]+\s+){4}[\d*,/\-A-Za-z?#LW]+)\s+(?=\S)/gm, group: 1, files: /(crontab|\.cron)$/i }
];
const LOOKS_CRON = /^(@\w+|cron\(.+\)|rate\(.+\)|([\d*?,/\-A-Za-z#LW]+\s+){4,6}[\d*?,/\-A-Za-z#LW]+)$/;
const AIRFLOW_PRESETS = { '@once': null, '@continuous': null, None: null };

function lineCol(text, idx) {
  let line = 0; let last = -1;
  for (let i = text.indexOf('\n'); i !== -1 && i < idx; i = text.indexOf('\n', i + 1)) { line++; last = i; }
  return { line, col: idx - last - 1 };
}

/** @returns {{expr:string,start:number,end:number,line:number,col:number,source:string,name?:string}[]} */
function scanText(text, fileName = '') {
  const found = new Map();
  for (const p of PATTERNS) {
    if (p.files && !p.files.test(fileName)) continue;
    p.re.lastIndex = 0; let m;
    while ((m = p.re.exec(text))) {
      const expr = (p.group ? m[p.group] : m[1]).trim();
      if (!expr || expr in AIRFLOW_PRESETS || !LOOKS_CRON.test(expr)) continue;
      const start = m.index + m[0].indexOf(expr);
      if ([...found.values()].some((f) => start >= f.start && start < f.end)) continue;
      const lc = lineCol(text, start);
      found.set(start, { expr, start, end: start + expr.length, line: lc.line, col: lc.col, source: p.source, name: guessName(text, start) });
    }
  }
  return [...found.values()].sort((a, b) => a.start - b.start);
}

/** Best-effort job name near the expression (dag_id, resource name, job key). */
function guessName(text, idx) {
  const before = text.slice(Math.max(0, idx - 600), idx);
  const pats = [/dag_id\s*=\s*["']([^"']+)["']/g, /DAG\(\s*["']([^"']+)["']/g, /resource\s+"[^"]+"\s+"([^"]+)"/g, /^\s{0,4}([A-Za-z][\w-]+):\s*$/gm, /name\s*[:=]\s*["']?([\w.-]+)["']?/g, /def\s+(\w+)\s*\(/g];
  let best = null; let bestPos = -1;
  for (const re of pats) { let m; while ((m = re.exec(before))) if (m.index > bestPos) { bestPos = m.index; best = m[1]; } }
  if (!best) { const after = text.slice(idx, idx + 400).match(/dag_id\s*=\s*["']([^"']+)["']|def\s+(\w+)\s*\(/); if (after) best = after[1] || after[2]; }
  return best;
}

module.exports = { scanText, LOOKS_CRON };
