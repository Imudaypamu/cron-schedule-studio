/* Cron Studio dashboard */
(function () {
  const { h, clear, fmt, post, on, badge, hero, btn, kpis, card, empty, table } = UI;
  const app = document.getElementById('app');
  const INIT = window.__INITIAL__ || {};
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const ZONES = ['UTC', INIT.tz, 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'].filter((z, i, a) => z && a.indexOf(z) === i);
  const PRESETS = [
    ['Every 5 min', '*/5 * * * *'], ['Hourly', '0 * * * *'], ['Daily 02:00', '0 2 * * *'], ['Weekdays 08:30', '30 8 * * 1-5'], ['Mondays 07:00', '0 7 * * MON'], ['Monthly 1st', '0 3 1 * *'],
    ['EventBridge daily', 'cron(0 2 * * ? *)'], ['EventBridge weekdays /4h', 'cron(0 0/4 ? * MON-FRI *)'], ['EventBridge month-end', 'cron(0 9 L * ? *)'], ['rate(15 minutes)', 'rate(15 minutes)'],
    ['Quartz every 30s', '0/30 * * * * ?'], ['Quartz 1st Monday', '0 0 9 ? * 2#1']
  ];
  const KIND = { unix: 'Unix cron', quartz: 'Quartz / Spring', eventbridge: 'AWS EventBridge', rate: 'AWS rate()' };
  let expr = INIT.expr || UI.getState('expr', '0 2 * * *');
  let zone = UI.getState('zone', null);
  let analysis = null; let ws = null; let tabsApi = null; let scanning = false;

  on('analysis', (a) => { analysis = a; if (tabsApi && tabsApi.active === 'builder') renderBuilderBody(); });
  on('workspace', (w) => { ws = w; scanning = false; if (tabsApi && tabsApi.active === 'workspace') tabsApi.select('workspace'); });
  on('focus', (f) => { expr = f.expr; UI.setState('expr', expr); if (tabsApi) tabsApi.select('builder'); request(); });
  on('showTab', (t) => tabsApi && tabsApi.select(t.tab));

  function request() { post('analyze', { expr, zone }); }
  function zoneLabel(z) { return z === 'UTC' ? 'UTC' : z; }
  function fmtRun(t, z) { return new Intl.DateTimeFormat('en-GB', { timeZone: z, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(t)); }
  function rel(t) { const d = t - Date.now(); if (d < 0) return 'past'; if (d < 3600e3) return 'in ' + Math.max(1, Math.round(d / 60e3)) + ' min'; if (d < 86400e3 * 2) return 'in ' + (d / 3600e3).toFixed(1) + ' h'; return 'in ' + Math.round(d / 86400e3) + ' days'; }
  function wall(t, z) { const o = {}; new Intl.DateTimeFormat('en-US', { timeZone: z, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t)).forEach((p) => { o[p.type] = p.value; }); return { dow: (['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) + 6) % 7, hour: +o.hour % 24 }; }

  function render() {
    clear(app);
    app.appendChild(hero({ icon: '⏱', title: 'Cron Studio', subtitle: 'Understand, build and audit schedules: Unix cron, Quartz, AWS EventBridge cron() and rate()', meta: [`Time zone: ${INIT.tz}`],
      actions: [btn('⟳ Scan workspace', () => { scanning = true; post('scan'); tabsApi.select('workspace'); }, { kind: 'primary' })] }));
    const host = h('div'); app.appendChild(host);
    tabsApi = UI.tabs(host, [
      { id: 'builder', label: 'Expression lab', render: renderBuilder },
      { id: 'workspace', label: 'Workspace schedules', count: ws ? ws.jobs.length : undefined, render: renderWorkspace }
    ], { key: 'main', active: INIT.tab || undefined });
  }

  // ------------------------------------------------------------------ builder
  let bodyEl = null;
  function renderBuilder(el) {
    const input = h('input', { class: 'input mono', value: expr, style: { fontSize: '16px', padding: '10px 12px', flex: 1 }, 'aria-label': 'Schedule expression', spellcheck: 'false' });
    let t = null;
    input.addEventListener('input', () => { expr = input.value.trim(); UI.setState('expr', expr); clearTimeout(t); t = setTimeout(request, 200); });
    const zsel = h('select', { class: 'input', onchange: (e) => { zone = e.target.value === 'auto' ? null : e.target.value; UI.setState('zone', zone); request(); } },
      h('option', { value: 'auto', selected: !zone }, 'Auto (UTC for AWS)'), ZONES.map((z) => h('option', { value: z, selected: zone === z }, z)));
    const presets = h('div', { class: 'row wrap mt-12', style: { gap: '6px' } }, PRESETS.map(([l, e]) => btn(l, () => { expr = e; input.value = e; UI.setState('expr', e); request(); }, { sm: true })));
    el.appendChild(h('div', { class: 'grid' }, card('Schedule expression', [h('div', { class: 'row' }, input, zsel), presets], { span: 12 })));
    bodyEl = h('div'); el.appendChild(bodyEl);
    if (analysis && analysis.expr === expr) renderBuilderBody(); else { bodyEl.appendChild(h('div', { class: 'boot' }, h('span', { class: 'spinner' }))); request(); }
  }

  function renderBuilderBody() {
    if (!bodyEl) return;
    clear(bodyEl);
    const a = analysis;
    if (a.error) { bodyEl.appendChild(h('div', { class: 'callout critical' }, badge('critical', 'Invalid'), h('div', null, h('b', null, a.expr || '(empty)'), h('div', { class: 'muted mt-8' }, a.error)))); return; }
    const runs = a.runs;
    const gaps = runs.slice(1).map((r, i) => r - runs[i]);
    bodyEl.appendChild(h('div', { class: 'callout info' }, h('div', { style: { fontSize: '22px' } }, '⏱'), h('div', null, h('div', { style: { fontSize: '17px', fontWeight: 700 } }, a.description), h('div', { class: 'muted mt-8' }, `${KIND[a.kind]} · evaluated in ${zoneLabel(a.zone)}${a.kind === 'eventbridge' || a.kind === 'rate' ? ' (EventBridge schedules are always UTC)' : ''}`))));
    bodyEl.appendChild(kpis([
      { label: 'Next run', value: runs.length ? rel(runs[0]) : '—', foot: runs.length ? fmtRun(runs[0], a.zone) : 'no upcoming runs' },
      { label: 'Runs per day', value: a.perDay >= 1 ? fmt.num(a.perDay, a.perDay % 1 ? 1 : 0) : fmt.num(a.perDay * 30, 1) + '/mo', foot: a.perDay >= 1 ? `≈ ${fmt.compact(Math.round(a.perDay * 30))} per month` : 'averaged over 4 weeks' },
      { label: 'Shortest gap', value: gaps.length ? fmt.ms(Math.min(...gaps)) : '—', foot: gaps.length ? 'longest ' + fmt.ms(Math.max(...gaps)) : '' },
      { label: 'Warnings', value: String(a.lint.length), status: a.lint.some((l) => l.severity === 'serious') ? 'serious' : a.lint.length ? 'warning' : 'good', foot: a.lint.length ? a.lint[0].title : 'no issues' }
    ]));
    const grid = h('div', { class: 'grid' }); bodyEl.appendChild(grid);
    // heatmap: next 14 days, day x hour
    const rows = []; const cols = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
    const values = []; const start = new Date();
    const dayKey = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: a.zone, weekday: 'short', day: '2-digit', month: 'short' }).format(new Date(t));
    for (let d = 0; d < 14; d++) { rows.push(dayKey(+start + d * 86400e3)); values.push(new Array(24).fill(0)); }
    const dense = runs.length >= 25 && runs[runs.length - 1] - runs[0] < 14 * 86400e3;
    runs.forEach((r) => { const i = rows.indexOf(dayKey(r)); if (i >= 0) values[i][wall(r, a.zone).hour]++; });
    grid.appendChild(card('Upcoming runs heatmap', Charts.heatmap({ rows, cols, values }, { valueLabel: 'Runs', labelWidth: 96, showValues: true, ariaLabel: 'Runs per hour for the next 14 days' }), { span: 8, hint: dense ? `first ${runs.length} runs shown · hour of day (${zoneLabel(a.zone)})` : `hour of day (${zoneLabel(a.zone)})` }));
    const conv = a.conversions || {};
    const convList = h('div', { class: 'stack' }, [['Unix crontab', conv.unix], ['Quartz / Spring', conv.quartz], ['AWS EventBridge', conv.eventbridge]].map(([k, v]) => h('div', null,
      h('div', { class: 'subtle', style: { fontSize: '11.5px', fontWeight: 600, textTransform: 'uppercase' } }, k),
      v ? h('div', { class: 'row', style: { gap: '6px' } }, h('code', { style: { flex: 1 } }, v), btn('Copy', () => UI.copy(v), { sm: true }), btn('Insert', () => post('insert', { text: v }), { sm: true })) : h('div', { class: 'muted' }, 'not expressible in this dialect'))));
    grid.appendChild(card('Dialect conversions', convList, { span: 4 }));
    grid.appendChild(card(`Next ${runs.length} runs`, table(runs.map((r, i) => ({ i: i + 1, t: r, gap: i ? r - runs[i - 1] : null })), [
      { key: 'i', label: '#', num: true }, { key: 't', label: `Run time (${zoneLabel(a.zone)})`, fmt: (v) => fmtRun(v, a.zone) },
      { key: 'rel', label: 'When', sortable: false, render: (r) => h('span', { class: 'muted' }, rel(r.t)) },
      { key: 'gap', label: 'Gap from previous', num: true, fmt: (v) => v === null ? '—' : fmt.ms(v) },
      ...(a.zone !== 'UTC' ? [{ key: 'utc', label: 'UTC', sortable: false, render: (r) => h('span', { class: 'muted mono' }, new Date(r.t).toISOString().replace('T', ' ').slice(0, 16)) }] : [])
    ], { search: false, pageSize: 25 }), { span: 8, flush: true }));
    grid.appendChild(card('Checks', UI.findingsList(a.lint, { emptyTitle: 'Looks good', emptyText: 'No risky patterns in this schedule.' }), { span: 4 }));
  }

  // ------------------------------------------------------------------ workspace
  function renderWorkspace(el) {
    if (!ws) {
      if (!scanning) { scanning = true; post('scan'); }
      el.appendChild(h('div', { class: 'boot' }, h('span', { class: 'spinner' }), h('div', { class: 'mt-8' }, 'Scanning workspace for schedules…')));
      return;
    }
    const jobs = ws.jobs; const ok = jobs.filter((j) => !j.error);
    if (!jobs.length) { el.appendChild(empty('⏱', 'No schedules found', 'Cron Studio looks for Airflow schedule=, EventBridge cron()/rate(), Terraform/CloudFormation, GitHub Actions, Kubernetes CronJobs, Spring @Scheduled and crontab files.')); return; }
    const weekRuns = ok.reduce((s, j) => s + j.week.length, 0);
    // collisions: same minute with >= 3 jobs in the next 7 days
    const byMinute = new Map(); ok.forEach((j) => j.week.forEach((t) => { const k = Math.floor(t / 60e3); byMinute.set(k, (byMinute.get(k) || []).concat(j.name)); }));
    const hot = [...byMinute.entries()].filter(([, v]) => new Set(v).size >= 3).sort((a, b) => b[1].length - a[1].length);
    el.appendChild(kpis([
      { label: 'Schedules', value: fmt.num(jobs.length), foot: `in ${new Set(jobs.map((j) => j.rel)).size} files · ${ws.files} scanned` },
      { label: 'Invalid', value: fmt.num(jobs.length - ok.length), status: jobs.length - ok.length ? 'critical' : 'good', foot: jobs.length - ok.length ? 'fix before deploy' : 'all expressions parse' },
      { label: 'Runs next 7 days', value: fmt.compact(weekRuns), foot: `${fmt.num(weekRuns / 7, 0)} per day on average` },
      { label: 'Peak minutes', value: fmt.num(hot.length), status: hot.length ? 'warning' : 'good', foot: hot.length ? `${new Set(hot[0][1]).size} jobs at ${new Date(hot[0][0] * 60e3).toISOString().slice(11, 16)} UTC` : 'no 3+ job collisions' },
      { label: 'Warnings', value: fmt.num(ok.reduce((s, j) => s + j.lint.filter((l) => l.severity !== 'info').length, 0)), foot: 'from schedule checks' }
    ]));
    const grid = h('div', { class: 'grid' }); el.appendChild(grid);
    const vals = DAYS.map(() => new Array(24).fill(0));
    ok.forEach((j) => j.week.forEach((t) => { const w = wall(t, ws.tz); vals[w.dow][w.hour]++; }));
    grid.appendChild(card('Weekly load (all schedules)', Charts.heatmap({ rows: DAYS, cols: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')), values: vals }, { valueLabel: 'Runs', labelWidth: 44, ariaLabel: 'Runs by weekday and hour' }), { span: 8, hint: `next 7 days · ${ws.tz}` }));
    const src = {}; jobs.forEach((j) => { src[j.source] = (src[j.source] || 0) + 1; });
    grid.appendChild(card('By source', Charts.donut(Object.entries(src).map(([label, value]) => ({ label, value })), { valueLabel: 'Schedules', fmt: fmt.num, centerLabel: 'schedules' }), { span: 4 }));
    const day0 = Date.now();
    const items = []; ok.slice(0, 40).forEach((j) => j.week.filter((t) => t < day0 + 86400e3).forEach((t) => items.push({ lane: j.name, start: t, end: t + 5 * 60e3, label: j.name, color: 'var(--s1)', detail: j.description })));
    if (items.length) grid.appendChild(card('Next 24 hours', Charts.timeline(items, { start: day0, end: day0 + 86400e3, labelWidth: 150, tfmt: (ms) => '+' + Math.round(ms / 3600e3) + 'h' }), { span: 12, hint: 'each mark is one run (5-minute width for visibility)' }));
    grid.appendChild(card('All schedules', table(jobs, [
      { key: 'name', label: 'Job', render: (r) => h('div', null, h('div', { style: { fontWeight: 600 } }, r.name), h('div', { class: 'subtle mono' }, `${r.rel}:${r.line + 1}`)) },
      { key: 'expr', label: 'Expression', render: (r) => h('code', null, r.expr) },
      { key: 'description', label: 'Meaning', render: (r) => r.error ? badge('critical', r.error) : h('span', null, r.description) },
      { key: 'source', label: 'Source', render: (r) => h('span', { class: 'pill' }, r.source) },
      { key: 'next', label: 'Next run', num: true, sortValue: (r) => r.next || Infinity, render: (r) => r.next ? h('span', { title: fmtRun(r.next, r.zone) }, rel(r.next)) : '—' },
      { key: 'weekN', label: 'Runs / 7d', num: true, sortValue: (r) => r.week ? r.week.length : -1, render: (r) => r.week ? fmt.num(r.week.length) : '—' },
      { key: 'lint', label: 'Checks', sortValue: (r) => r.lint ? r.lint.length : 99, render: (r) => r.lint && r.lint.length ? badge(r.lint.some((l) => l.severity === 'serious') ? 'serious' : 'warning', r.lint[0].title) : r.error ? '' : badge('good', 'OK') }
    ], { onRowClick: (r) => post('openFile', { file: r.file, line: r.line, column: r.col }), placeholder: 'Filter schedules…' }), { span: 12, flush: true, tools: [btn('⟳ Rescan', () => { ws = null; scanning = true; post('scan'); tabsApi.select('workspace'); }, { sm: true })] }));
    if (hot.length) grid.appendChild(card('Collisions (3+ jobs in the same minute)', UI.findingsList(hot.slice(0, 8).map(([k, v]) => ({ severity: 'warning', title: `${new Set(v).size} jobs at ${new Date(k * 60e3).toISOString().replace('T', ' ').slice(0, 16)} UTC`, detail: [...new Set(v)].join(', '), fix: 'Stagger start minutes to reduce cluster and warehouse contention.' }))), { span: 12 }));
  }

  render();
  post('ready');
})();
