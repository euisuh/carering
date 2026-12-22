const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { Script } = require('node:vm');
const { test } = require('node:test');
const { CALL_HISTORY, DEMO_DATE, METRICS, daysBefore, callsBetween,
  periodCalls, summarize, trendDips, findCall } = require('../demo/call-data.js');
const { generateBenchmark } = require('../scripts/generate-benchmark.cjs');

test('week plots Monday through snapshot day with the recorded values', () => {
  const calls = periodCalls('week', [...CALL_HISTORY, { date: '2026-04-17', score: 100 }]);
  assert.deepEqual(calls.map(call => call.date), ['2026-04-13', '2026-04-14', '2026-04-15', DEMO_DATE]);
  const expected = [[76.5, -3], [1.875, 0.1], [111.25, -4], [5.25, 1]];
  Object.values(METRICS).forEach(({ field }, index) => {
    const { average, delta } = summarize(calls.map(call => call[field]));
    assert.ok(Math.abs(average - expected[index][0]) < 1e-10);
    assert.equal(delta, expected[index][1]);
  });
});

test('month and quarter use date cutoffs and preserve recorded scores', () => {
  const calls = [...CALL_HISTORY, { date: '2026-02-01', score: 80 }];
  assert.equal(periodCalls('month', calls).some(call => call.date === '2026-02-01'), false);
  assert.equal(periodCalls('quarter', calls)[0].date, '2026-02-01');
  assert.equal(periodCalls('month', calls).find(call => call.date === '2026-04-07').score, 80);
  assert.equal(callsBetween(calls, daysBefore(DEMO_DATE, 13), DEMO_DATE).length, 14);
  assert.deepEqual(summarize([]), { average: null, delta: null });
  assert.deepEqual(summarize([78]), { average: 78, delta: null });
});

test('detail resolves distinct records and rejects missing and unknown dates', () => {
  assert.equal(findCall('2026-04-04').status, '주의');
  assert.equal(findCall('2026-04-13').score, 81);
  assert.equal(findCall('2026-04-17'), undefined);
  assert.equal(findCall(null), undefined);
  assert.equal(new Set(CALL_HISTORY.map(call => call.date)).size, CALL_HISTORY.length);
});

test('rolling baseline flags the April dip without using future observations', () => {
  assert.deepEqual(trendDips(CALL_HISTORY), [{ date: '2026-04-04', score: 69, baseline: 77 }]);
  const earlyCalls = callsBetween(CALL_HISTORY, '2026-03-28', '2026-04-04');
  assert.deepEqual(trendDips(earlyCalls), trendDips(CALL_HISTORY));
  assert.deepEqual(trendDips(earlyCalls.slice(1)), []);
});

test('synthetic benchmark matches its labeled stable and isolated-dip cases', () => {
  for (const { calls, expectedDipDates } of generateBenchmark()) {
    assert.deepEqual(trendDips(calls).map(flag => flag.date), expectedDipDates);
  }
});

test('demo inline scripts parse', () => {
  for (const file of ['demo/app.html', 'demo/call_detail.html']) {
    const html = readFileSync(file, 'utf8');
    for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      assert.doesNotThrow(() => new Script(script, { filename: file }));
    }
  }
});
