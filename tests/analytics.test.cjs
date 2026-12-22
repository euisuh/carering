const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { Script } = require('node:vm');
const { test } = require('node:test');
const { CALL_HISTORY, DEMO_DATE, METRICS, daysBefore, callsBetween,
  periodCalls, summarize, trendDips, trendSignals, trendDescription, findCall } = require('../demo/call-data.js');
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
  assert.equal(findCall('2026-04-04T10:17'), findCall('2026-04-04'));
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
  assert.equal(gap.events[0].expectAbstain, true);
  const gapStart = trendSignals(gap.calls).findIndex(signal => signal.date === gap.events[0].start);
  assert.deepEqual(trendSignals(gap.calls).slice(gapStart, gapStart + 6).map(signal => signal.status),
    ['기록 부족', '기록 부족', '기록 부족', '기록 부족', '기록 부족', '정상']);
  const voice = data.find(series => series.scenario === 'latency');
  assert.equal(trendDips(voice.calls, { includeMetrics: true })[0].metrics[0].field, 'lat');
  const results = evaluateStudy(data);
  assert.equal(results.expectedEvents, 21);
  assert.ok(results.detectedEvents > 0 && results.meanDelayDays >= 0);
  assert.ok(results.precision > 0 && results.precision <= 1);
});

test('default benchmark output matches the published study', () => {
  const { generateStudy, evaluateStudy } = require('../scripts/generate-benchmark.cjs');
  const data = generateStudy();
  const defaults = evaluateStudy(data);
  assert.deepEqual(defaults, {
    persons: 30, expectedEvents: 21, detectedEvents: 20, expectedAbstentions: 3, eventsInAbstention: 3,
    falseAlerts: 17, repeatAlerts: 11, totalAlerts: 48, precision: 20 / 37, recall: 20 / 21,
    falseAlertsPer100NegativeCalls: 1.0918432883750804, meanDelayDays: 0.6,
  });
  const sensitive = evaluateStudy(data, { floorScale: 0.5, madMultiplier: 2 });
  assert.ok(sensitive.falseAlerts > defaults.falseAlerts);
  assert.equal(sensitive.eventsInAbstention, defaults.eventsInAbstention);
});

test('same-day calls are distinct and explanations use the supplied history', () => {
  const baseline = Array.from({ length: 5 }, (_, i) => ({
    date: daysBefore(DEMO_DATE, i + 1), time: '10:00', score: 78,
  }));
  const morning = { date: DEMO_DATE, time: '09:00', score: 78 };
  const evening = { date: DEMO_DATE, time: '18:00', score: 69 };
  const history = [evening, ...baseline, morning];
  const signals = trendSignals(history);
  assert.deepEqual(signals.slice(-2).map(({ id, status }) => [id, status]), [
    [DEMO_DATE + 'T09:00', '정상'], [DEMO_DATE + 'T18:00', '주의'],
  ]);
  assert.match(trendDescription([evening], history), /04-16 18:00 주의.*69점/);
  assert.doesNotMatch(trendDescription([morning], history), /주의/);
  assert.match(trendDescription([evening], [evening]), /기록이 부족/);
});

test('invalid records and fractional pauses cannot supply detector evidence', () => {
  const baseline = [1, 1, 1.7, 2.4, 2.4].map((lat, index) => ({
    date: daysBefore(DEMO_DATE, index + 1), lat, pau: 5,
  }));
  const signals = trendSignals([...baseline, null, { date: '2026-02-30', lat: 1 },
    { date: DEMO_DATE, lat: 3.1, pau: 8.5 }]);
  assert.equal(signals.length, 6);
  assert.equal(signals[0].status, '기록 부족');
  assert.deepEqual(signals.at(-1).metrics.map(({ field, near, flagged }) => [field, near, flagged]),
    [['lat', true, false]]);
});

test('date-only records on days with timed calls cannot supply detector evidence', () => {
  const prior = Array.from({ length: 4 }, (_, i) => ({
    date: daysBefore(DEMO_DATE, i + 1), score: 78,
  }));
  const ambiguous = { date: DEMO_DATE, score: 78 };
  const midnight = { date: DEMO_DATE, time: '00:00', score: 65 };
  assert.deepEqual(trendSignals([midnight, ambiguous, ...prior]).slice(-2).map(({ id, status }) =>
    [id, status]), [[DEMO_DATE, '기록 부족'], [DEMO_DATE + 'T00:00', '기록 부족']]);
  assert.match(trendDescription([null], prior), /기록이 부족/);
});

test('sustained decline still shows concern after the rolling baseline adapts', () => {
  const { generateStudy } = require('../scripts/generate-benchmark.cjs');
  const { calls, events } = generateStudy().find(({ scenario }) => scenario === 'sustained');
  const daySix = daysBefore(events[0].start, -6);
  const signal = trendSignals(calls).find(({ date }) => date === daySix);
  assert.equal(signal.status, '관심');
  const score = signal.metrics.find(({ field }) => field === 'score');
  assert.ok(score.referenceBaseline - score.value >= 6);
  assert.match(trendDescription(calls.filter(({ date }) => date === daySix), calls),
    new RegExp('관심.*기준선 ' + score.referenceBaseline + '점'));
});

test('dense same-day history uses the last seven valid observations per metric', () => {
  const prior = Array.from({ length: 720 }, (_, minute) => ({
    date: DEMO_DATE,
    time: String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0'),
    score: minute >= 713 ? 78 : 60,
    lat: minute % 2 === 0 ? 1.8 : null,
  }));
  const current = { date: DEMO_DATE, time: '12:00', score: 69, lat: 2.5 };
  const signals = trendSignals([current, ...prior.reverse()]);
  assert.deepEqual(signals.at(-1).metrics.map(({ field, baseline, flagged }) =>
    [field, baseline, flagged]), [['score', 78, true], ['lat', 1.8, true]]);
});

test('benchmark CLI uses explicit study dimensions and compares all detectors', () => {
  const run = (...args) => JSON.parse(execFileSync(process.execPath, ['scripts/generate-benchmark.cjs', ...args]));
  const calls = run('--persons', '2', '--days', '40');
  assert.deepEqual(calls.map(series => series.calls.length), [40, 40]);
  const results = run('--compare');
  assert.deepEqual(Object.entries(results).map(([name, result]) =>
    [name, result.detectedEvents, result.falseAlerts, result.repeatAlerts, result.totalAlerts]), [
    ['Median/MAD', 20, 17, 11, 48], ['CUSUM', 12, 8, 59, 79], ['EWMA', 21, 8, 27, 56],
  ]);
  for (const result of Object.values(results)) {
    assert.equal(result.eventsInAbstention, 3);
    assert.ok(result.meanDelayDays >= 0);
  }
});
