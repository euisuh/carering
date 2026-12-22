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

test('voice-only changes report flagged fields and April 14 is near its threshold', () => {
  const calls = Array.from({ length: 6 }, (_, index) => ({
    date: daysBefore(DEMO_DATE, 5 - index), score: 78, lat: 1.8, wpm: 112, pau: 5,
  }));
  Object.assign(calls[5], { lat: 2.4, wpm: 103, pau: 8 });
  const [flag] = trendDips(calls, { includeMetrics: true });
  assert.equal(flag.date, DEMO_DATE);
  assert.deepEqual(flag.metrics.map(metric => metric.field), ['lat', 'wpm', 'pau']);
  assert.equal(findCall('2026-04-14').status, '관심');
});

test('baseline excludes stale dates, duplicates and scores outside 0–100', () => {
  const history = Array.from({ length: 5 }, (_, index) => ({
    date: daysBefore(DEMO_DATE, index + 1), score: 78,
  }));
  const target = { date: DEMO_DATE, score: 69 };
  assert.equal(trendDips([...history, target]).length, 1);
  assert.deepEqual(trendDips([...history, history[0], target]), []);
  assert.deepEqual(trendDips([{ ...history[0], score: 101 }, ...history.slice(1), target]), []);
  assert.deepEqual(trendDips([...history, { ...target, score: -1 }]), []);
  assert.deepEqual(trendDips([...history, { ...target, date: '2026-05-10' }]), []);
});

test('period comparison uses earlier period averages and handles missing values', () => {
  const { previousPeriodCalls } = require('../demo/call-data.js');
  const previous = previousPeriodCalls('week');
  assert.deepEqual([previous[0].date, previous.at(-1).date], ['2026-04-06', '2026-04-12']);
  assert.deepEqual(summarize([81, null, 72], [78, 75]), { average: 76.5, delta: 0 });
  assert.deepEqual(summarize([78], []), { average: 78, delta: null });
});

test('seeded study reproduces labeled gaps, drift and voice-only events', () => {
  const { generateStudy, evaluateStudy } = require('../scripts/generate-benchmark.cjs');
  const data = generateStudy(7, 30, 60);
  assert.deepEqual(data, generateStudy(7, 30, 60));
  assert.notDeepEqual(data, generateStudy(8, 30, 60));
  const gap = data.find(series => series.scenario === 'gap');
  assert.deepEqual(trendDips(gap.calls), []);
  const voice = data.find(series => series.scenario === 'latency');
  assert.equal(trendDips(voice.calls, { includeMetrics: true })[0].metrics[0].field, 'lat');
  const results = evaluateStudy(data);
  assert.equal(results.expectedEvents, 21);
  assert.ok(results.detectedEvents > 0 && results.meanDelayDays >= 0);
  assert.ok(results.precision > 0 && results.precision <= 1);
});
