'use strict';
const fs = require('fs');
const path = require('path');
const { test, run, assert } = require('./harness');
const { parse, convert, lint } = require('../lib/cron');
const { scanText } = require('../lib/scan');
const iso = (d) => d.toISOString().slice(0, 16);
const FROM = '2024-01-01T00:00:00Z'; // Monday

test('unix basics and descriptions', () => {
  const s = parse('30 2 * * *');
  assert.strictEqual(s.kind, 'unix');
  assert.deepStrictEqual(s.next(2, FROM).map(iso), ['2024-01-01T02:30', '2024-01-02T02:30']);
  assert.strictEqual(s.describe(), 'At 02:30');
  assert.strictEqual(parse('*/15 9-17 * * 1-5').describe(), 'Every 15 minutes, between 09:00 and 17:59, on weekdays');
  assert.strictEqual(parse('0 7 * * MON').next(1, FROM).map(iso)[0], '2024-01-01T07:00');
  assert.strictEqual(parse('@daily').describe(), 'At 00:00');
});

test('unix dom/dow OR semantics', () => {
  const runs = parse('0 0 13 * 5').next(4, FROM).map(iso);
  assert.deepStrictEqual(runs, ['2024-01-05T00:00', '2024-01-12T00:00', '2024-01-13T00:00', '2024-01-19T00:00']);
});

test('eventbridge cron with L, ranges and ?', () => {
  const s = parse('cron(0 9 L 3,6,9,12 ? *)');
  assert.strictEqual(s.kind, 'eventbridge');
  assert.deepStrictEqual(s.next(2, FROM).map(iso), ['2024-03-31T09:00', '2024-06-30T09:00']);
  const t = parse('cron(15 0/4 ? * MON-FRI *)');
  assert.deepStrictEqual(t.next(3, '2024-01-05T22:00:00Z').map(iso), ['2024-01-08T00:15', '2024-01-08T04:15', '2024-01-08T08:15']);
  assert.throws(() => parse('cron(0 9 1 * MON *)'), /must be "\?"/);
});

test('quartz seconds, nth weekday and W', () => {
  const s = parse('0 0 12 ? * 2#1');
  assert.strictEqual(s.kind, 'quartz');
  assert.strictEqual(iso(s.next(1, FROM)[0]), '2024-01-01T12:00');
  assert.strictEqual(iso(parse('0 0 12 ? * 6L').next(1, FROM)[0]), '2024-01-26T12:00');
  assert.strictEqual(iso(parse('0 0 8 15W * ?').next(1, '2024-06-01T00:00:00Z')[0]), '2024-06-14T08:00'); // 15th is Saturday
  assert.strictEqual(parse('*/10 * * * * ?').next(3, FROM).length, 3);
});

test('rate expressions and validation', () => {
  const r = parse('rate(6 hours)');
  assert.strictEqual(r.kind, 'rate');
  assert.strictEqual(r.next(2, FROM)[1] - r.next(2, FROM)[0], 6 * 3600e3);
  assert.throws(() => parse('rate(1 hours)'));
  assert.throws(() => parse('61 * * * *'), /out of range/);
});

test('time zones', () => {
  const s = parse('0 9 * * *');
  assert.strictEqual(iso(s.next(1, FROM, 'America/New_York')[0]), '2024-01-01T14:00');
  assert.strictEqual(iso(s.next(1, '2024-07-01T00:00:00Z', 'America/New_York')[0]), '2024-07-01T13:00');
});

test('conversion and lint', () => {
  const c = convert(parse('30 2 * * 1-5'));
  assert.strictEqual(c.eventbridge, 'cron(30 2 ? * 2-6 *)');
  assert.strictEqual(c.quartz, '0 30 2 ? * 2-6');
  assert.strictEqual(convert(parse('cron(0 2 * * ? *)')).unix, '0 2 * * *');
  assert.ok(lint(parse('* * * * *')).some((l) => /every minute/.test(l.title)));
  assert.ok(lint(parse('0 6 28-31 * *')).some((l) => /short months/.test(l.title)));
});

test('workspace scanner finds schedules across formats', () => {
  const dir = path.join(__dirname, '..', 'samples');
  const all = fs.readdirSync(dir).flatMap((f) => scanText(fs.readFileSync(path.join(dir, f), 'utf8'), f).map((x) => ({ ...x, file: f })));
  const exprs = all.map((x) => x.expr);
  for (const e of ['30 2 * * *', '5 * * * *', 'cron(0 2 * * ? *)', 'rate(6 hours)', '0 3 * * *', '*/15 9-17 * * 1-5', '0 1 * * 0']) assert.ok(exprs.includes(e), 'missing ' + e + ' in ' + JSON.stringify(exprs));
  assert.strictEqual(all.find((x) => x.expr === '30 2 * * *').name, 'sales_daily_load');
  assert.strictEqual(all.find((x) => x.expr === 'rate(6 hours)').name, 'crawler-refresh');
  all.forEach((x) => parse(x.expr));
});

run();
