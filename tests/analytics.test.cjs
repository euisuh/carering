const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { Script, createContext, runInContext } = require('node:vm');
const { test } = require('node:test');
const { CALL_HISTORY, DEMO_DATE, METRICS, daysBefore, callsBetween,
  periodCalls, metricValues, summarize, trendDips, trendSignals, trendDescription, findCall,
  DEFAULT_REFRACTORY_DAYS, periodStart, validValue, callsOnDate, callExplanation, reportSummary } = require('../demo/call-data.js');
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
    assert.deepEqual(calls.map(call => call.status), trendSignals(calls).map(signal => signal.status));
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
  assert.equal(results.expectedEvents, 19);
  assert.ok(results.detectedEvents > 0 && results.meanDelayDays >= 0);
  assert.ok(results.precision > 0 && results.precision <= 1);
});

test('default benchmark output matches the published study', () => {
  const { generateStudy, evaluateStudy } = require('../scripts/generate-benchmark.cjs');
  const data = generateStudy();
  const defaults = evaluateStudy(data);
  assert.deepEqual(defaults, {
    persons: 30, expectedEvents: 19, detectedEvents: 16, expectedAbstentions: 2, eventsInAbstention: 2,
    falseAlerts: 18, repeatAlerts: 2, totalAlerts: 37, precision: 16 / 34, recall: 16 / 19,
    watchAlerts: 1, expectedWatchEvents: 2, detectedWatchEvents: 1, watchRecall: 1 / 2, missedEvents: 3,
    falseAlertsPer100NegativeCalls: 100 * 18 / 1650, meanDelayDays: 8 / 16,
    alertsPerDetectedEvent: 37 / 16,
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
    ['Median/MAD', 16, 18, 2, 37], ['CUSUM', 9, 6, 4, 19], ['EWMA', 11, 8, 4, 23],
  ]);
  const published = readFileSync('docs/trend-detection.md', 'utf8');
  const table = [
    ['Event precision', r => (100 * r.precision).toFixed(1) + '%'],
    ['Event recall', r => `${(100 * r.recall).toFixed(1)}% (${r.detectedEvents} of ${r.expectedEvents})`],
    ['Watch recall', r => r.watchRecall === null ? '—'
      : `${(100 * r.watchRecall).toFixed(1)}% (${r.detectedWatchEvents} of ${r.expectedWatchEvents})`],
    ['Events in abstention', r => `${r.eventsInAbstention} of ${r.expectedAbstentions}`],
    ['False alerts', r => r.falseAlerts],
    ['Repeat alerts', r => r.repeatAlerts],
    ['Total alerts', r => r.totalAlerts],
    ['Alerts per detected event', r => r.alertsPerDetectedEvent.toFixed(2)],
    ['False alerts per 100 unlabeled calls', r => r.falseAlertsPer100NegativeCalls.toFixed(2)],
    ['Mean delay among detected events', r => r.meanDelayDays.toFixed(2) + ' days'],
  ];
  for (const [label, format] of table) {
    assert.ok(published.includes('| ' + [label, ...Object.values(results).map(format)].join(' | ') + ' |'), label);
  }
  assert.deepEqual(run('--dataset', '--persons', '2', '--days', '40'),
    { schemaVersion: 2, seed: 7, persons: 2, days: 40, series: calls,
      config: { thresholds: { floorScale: 1, madMultiplier: 3 },
        detectors: { CUSUM: { k: 0.5, h: 1.5 }, EWMA: { λ: 0.4, h: 0.65 } },
        policy: { refractoryDays: DEFAULT_REFRACTORY_DAYS }, secondSeed: false } });
  for (const result of Object.values(results)) {
    assert.equal(result.eventsInAbstention, 2);
    assert.ok(result.meanDelayDays >= 0);
  }
  assert.equal(results.CUSUM.watchRecall, null);
  assert.equal(results.EWMA.watchRecall, null);
  const [header, first] = execFileSync(process.execPath,
    ['scripts/generate-benchmark.cjs', '--persons', '2', '--days', '40', '--format', 'csv'], { encoding: 'utf8' }).split('\n');
  assert.equal(header.split(',').at(-1), 'time');
  assert.equal(first.split(',').at(-1), calls[0].calls[0].time);
});

test('multi-seed benchmark reproduces the published means, spread and bootstrap intervals', () => {
  const args = ['scripts/generate-benchmark.cjs', '--compare', '--seeds', '20'];
  const run = () => JSON.parse(execFileSync(process.execPath, args));
  const study = run();
  assert.deepEqual(run(), study);
  const { seed, seeds, persons, days, detectors } = study;
  assert.deepEqual([seed, seeds, persons, days], [0, 20, 30, 60]);
  const expected = { 'Median/MAD': [0.472, 0.889], CUSUM: [0.603, 0.424], EWMA: [0.573, 0.597] };
  const published = readFileSync('docs/trend-detection.md', 'utf8');
  const percent = n => (100 * n).toFixed(1) + '%';
  for (const [name, result] of Object.entries(detectors)) {
    const cells = Object.values(result).map(({ samples, mean, standardDeviation, confidenceInterval95 }, index) => {
      assert.equal(samples, 20);
      assert.ok(Math.abs(mean - expected[name][index]) < 0.0005);
      assert.ok(standardDeviation > 0);
      const [lower, upper] = confidenceInterval95;
      assert.ok(0 <= lower && lower < mean && mean < upper && upper <= 1);
      return `${percent(mean)} ± ${percent(standardDeviation)} [${percent(lower)}, ${percent(upper)}]`;
    });
    assert.ok(published.includes('| ' + [name, ...cells].join(' | ') + ' |'), name);
  }
  const mad = detectors['Median/MAD'];
  assert.ok(readFileSync('README.md', 'utf8').includes(
    `**${percent(mad.precision.mean)} mean event precision** and **${percent(mad.recall.mean)} mean event recall**`));
});

test('policy sweep scores cooldowns on the same seed range and reports efficient choices', () => {
  const sweep = JSON.parse(execFileSync(process.execPath, ['scripts/generate-benchmark.cjs', '--sweep-policy']));
  assert.deepEqual([sweep.seed, sweep.seeds, sweep.persons, sweep.days], [0, 20, 30, 60]);
  assert.deepEqual(Object.keys(sweep.cooldowns), ['0', '3', '7', '14']);
  assert.deepEqual(sweep.efficientCooldowns, [3, 7, 14]);
  assert.equal(sweep.cooldowns[0].totalAlerts.mean, 50);
  assert.equal(sweep.cooldowns[14].totalAlerts.mean, 27.25);
  assert.equal(sweep.cooldowns[0].missedEvents.mean, 2.1);
  assert.equal(sweep.cooldowns[14].missedEvents.mean, 6.1);
  assert.ok(sweep.cooldowns[14].meanDelayDays.mean > 0);
});

test('study seeds vary voice features, event timing, duration and gaps', () => {
  const { generateStudy, evaluateStudy } = require('../demo/benchmark-data.js');
  const byScenario = seed => Object.fromEntries(generateStudy(seed, 11, 60).map(series => [series.scenario, series]));
  const one = byScenario(7);
  const two = byScenario(8);
  const duration = ({ start, end }) => Date.parse(end) - Date.parse(start);
  assert.notEqual(duration(one.sustained.events[0]), duration(two.sustained.events[0]));
  assert.notEqual(one.gap.calls.length, two.gap.calls.length);
  const voice = ['latency', 'speech', 'pauses'];
  for (const scenario of voice) {
    const a = one[scenario];
    const b = two[scenario];
    const { field } = a.events[0];
    const before = ({ calls, events }) => calls.filter(call => call.date < events[0].start);
    const values = series => before(series).map(call => call[field]);
    const shift = series => series.calls.find(call => call.date === series.events[0].start)[field]
      - summarize(values(series)).average;
    assert.ok(new Set(values(a)).size > 1, field);
    assert.notEqual(summarize(values(a)).average, summarize(values(b)).average, field);
    assert.notEqual(shift(a), shift(b), field);
  }
  assert.ok(voice.some(scenario => one[scenario].events[0].start !== two[scenario].events[0].start));
  assert.equal(one['two-dips'].events[1].expect, 'watch');
  assert.equal(evaluateStudy([one['two-dips']]).recall, 1);
  assert.equal(evaluateStudy([one['two-dips']]).watchRecall, 0);
  const shortGap = generateStudy(9, 8, 40).at(-1);
  assert.ok(shortGap.calls.filter(call => call.date < shortGap.events[0].start).length >= 5);
  assert.ok(evaluateStudy(voice.map(scenario => one[scenario])).recall < 1);
});

test('grouped benchmark sums raw counts and supports contributed detectors', () => {
  const { generateStudy, evaluateStudy, studyResults, comparisonDetectors } = require('../demo/benchmark-data.js');
  const data = generateStudy(7, 13, 60);
  const thresholds = { floorScale: 0.5, madMultiplier: 2 };
  const groups = [...studyResults(data, thresholds)];
  for (const [name, actual] of groups) {
    const series = name === 'All scenarios' ? data : data.filter(person => person.scenario === name);
    assert.deepEqual(actual, [evaluateStudy(series), evaluateStudy(series, thresholds),
      evaluateStudy(series, { ...thresholds, refractoryDays: DEFAULT_REFRACTORY_DAYS }),
      ...comparisonDetectors.map(detector => evaluateStudy(series, undefined, detector))]);
  }
  assert.deepEqual(evaluateStudy(data, undefined, trendSignals), evaluateStudy(data));
  assert.equal(evaluateStudy(data, undefined, () => []).recall, 0);
});

test('period summaries reject invalid timestamps and skip invalid metrics independently', () => {
  const calls = periodCalls('week', [
    { date: DEMO_DATE, time: '09:00', score: 75, pau: 2.5 },
    { date: DEMO_DATE, time: '25:00', score: 101, lat: 10 },
    { date: DEMO_DATE, time: '14:00', score: 101, lat: 2, pau: 3 },
    { date: DEMO_DATE, score: -1, lat: -1, wpm: Infinity },
    null,
  ]);
  assert.equal(calls.length, 3);
  assert.deepEqual(metricValues(calls, 'score'), [75]);
  assert.deepEqual(metricValues(calls, 'lat'), [2]);
  assert.deepEqual(metricValues(calls, 'pau'), [3]);
  assert.deepEqual(metricValues(calls, 'wpm'), []);
});

test('benchmark worker computes both seed summaries from local scripts', () => {
  let response;
  const scope = createContext({
    importScripts: (...files) => files.forEach(file => runInContext(readFileSync('demo/' + file, 'utf8'), scope)),
    self: { postMessage: data => { response = JSON.parse(JSON.stringify(data)); } },
  });
  runInContext(readFileSync('demo/benchmark-worker.js', 'utf8'), scope);
  const { generateStudy, studyResults } = require('../demo/benchmark-data.js');
  const thresholds = { floorScale: 0.5, madMultiplier: 2 };
  scope.self.onmessage({ data: { seed: 0xffffffff, persons: 11, days: 40, thresholds, secondSeed: true } });
  assert.deepEqual(response.primary, [...studyResults(generateStudy(0xffffffff, 11, 40), thresholds)]);
  assert.deepEqual(response.secondary, [...studyResults(generateStudy(0, 11, 40), thresholds)]);
});

test('CUSUM keeps metric state across a missing value and resets after a long gap', () => {
  const { evaluateStudy } = require('../demo/benchmark-data.js');
  const at = day => daysBefore('2026-05-01', -day);
  const call = (day, lat) => ({ date: at(day), lat, score: 75 });
  const calls = [...Array.from({ length: 5 }, (_, day) => call(day, 1)),
    call(5, 2.1), call(6, null), call(7, 1.4), call(8, 2.1),
    ...Array.from({ length: 5 }, (_, day) => call(day + 25, 1)), call(30, 2)];
  const events = [7, 30].map(day => ({ start: at(day), end: at(day), field: 'lat' }));
  const result = evaluateStudy([{ calls, events }], undefined, 'CUSUM');
  assert.equal(result.detectedEvents, 1);
  assert.equal(result.falseAlerts, 0);
  assert.equal(result.totalAlerts, 1);
});

test('CUSUM and EWMA restart at zero after each metric alert', () => {
  const { evaluateStudy, comparisonDetectors } = require('../demo/benchmark-data.js');
  const at = day => daysBefore('2026-05-01', -day);
  const calls = [1, 1, 1, 1, 1, 2.3, 1.6].map((lat, day) => ({ date: at(day), lat }));
  const events = [{ start: at(5), end: at(6), field: 'lat' }];
  for (const detector of comparisonDetectors) {
    const result = evaluateStudy([{ calls, events }], undefined, detector);
    assert.equal(result.detectedEvents, 1, detector);
    assert.equal(result.repeatAlerts, 0, detector);
    assert.equal(result.totalAlerts, 1, detector);
  }
});

test('seeded schedules allow partial quiet-hour deferral', () => {
  const { generateStudy, evaluateStudy } = require('../demo/benchmark-data.js');
  const data = generateStudy();
  assert.deepEqual(data, generateStudy(7));
  assert.notEqual(data[0].calls[0].time, generateStudy(8)[0].calls[0].time);
  assert.ok(data.every(({ calls }) => calls.every(({ time }) => /^(09|10|14|15|19|20):[0-5]\d$/.test(time))));
  const options = { refractoryDays: 0 };
  const unrestricted = evaluateStudy(data, options);
  const restricted = evaluateStudy(data, { ...options, quietStart: '09:00', quietEnd: '11:00' });
  assert.equal(restricted.totalAlerts, unrestricted.totalAlerts);
  assert.equal(restricted.detectedEvents, unrestricted.detectedEvents);
  assert.ok(restricted.meanDelayDays > unrestricted.meanDelayDays);
  assert.throws(() => evaluateStudy(data, { fields: [] }), /Select at least one metric/);
});

test('family policy defers alerts and applies cooldown per metric without changing severity', () => {
  const at = day => daysBefore('2026-05-01', -day);
  const calls = Array.from({ length: 5 }, (_, day) => ({ date: at(day), score: 80, lat: 1 }));
  calls.push({ date: at(5), time: '22:00', score: 60, lat: 1 },
    { date: at(6), time: '06:00', score: 60, lat: 1 },
    { date: at(7), score: 60, lat: 2 },
    { date: at(9), score: 50, lat: 1 });
  const tail = options => trendSignals(calls, options).slice(5);
  assert.deepEqual(tail().map(signal => signal.status), Array(4).fill('주의'));
  assert.deepEqual(tail({ refractoryDays: 0 }).map(signal => signal.status), Array(4).fill('주의'));
  const replay = tail({ quietStart: '22:00', quietEnd: '06:00' });
  assert.deepEqual(replay.map(signal => signal.status), Array(4).fill('주의'));
  assert.deepEqual(replay[2].metrics.filter(metric => metric.notify).map(metric => metric.field), ['lat']);
  assert.equal(tail({ fields: ['score'] })[2].status, '주의');
  assert.deepEqual(tail().map(signal => signal.notify), [true, false, true, true]);
  assert.deepEqual(replay.map(signal => signal.notify), [true, false, true, true]);
  assert.equal(replay[0].severity, 'flagged');
  assert.equal(replay[0].deliverAt, at(6) + 'T06:00');
  assert.equal(replay[1].deliverAt, null);

  const { replayPolicy } = require('../demo/benchmark-data.js');
  const event = { start: at(5), end: at(5), field: 'score' };
  const { alerts, missed } = replayPolicy({ calls, events: [event] }, {},
    { quietStart: '22:00', quietEnd: '06:00', fields: ['score'] });
  assert.deepEqual(alerts.map(signal => signal.date), [at(5), at(9)]);
  assert.deepEqual(alerts.map(signal => signal.deliverAt), [at(6) + 'T06:00', at(9)]);
  assert.deepEqual(missed, []);
  const { evaluateStudy } = require('../demo/benchmark-data.js');
  const quiet = { quietStart: '22:00', quietEnd: '06:00', fields: ['score'] };
  assert.equal(evaluateStudy([{ calls: calls.slice(0, 6), events: [event] }], quiet).meanDelayDays, 8 / 24);
  const recovered = [...calls.slice(0, 6), { date: at(6), time: '10:00', score: 80 }];
  assert.equal(evaluateStudy([{ calls: recovered, events: [event] }], quiet).recall, 1);
});

test('contributed detector receives isolated data and must use real ordered calls and fields', () => {
  const { evaluateStudy } = require('../demo/benchmark-data.js');
  const date = '2026-05-01';
  const calls = ['09:00', '10:00'].map(time => ({ date, time, score: 78, extra: { value: 1 } }));
  const data = [{ calls, events: [{ start: date, end: date, field: 'score' }] }];
  const flag = (id, field = 'score') => ({ id, date, status: '주의', metrics: [{ field, flagged: true }] });
  const first = flag(date + 'T09:00');
  const second = flag(date + 'T10:00');
  assert.equal(evaluateStudy(data, undefined, copy => {
    copy[0].extra.value = 2;
    copy.pop();
    return [first];
  }).recall, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].extra.value, 1);
  for (const signals of [[flag(date + 'T11:00')], [flag(first.id, 'unknown')],
    [second, first], [first, first], [flag(undefined)]]) {
    assert.throws(() => evaluateStudy(data, undefined, () => signals), /Invalid detector signal/);
  }
  for (const status of ['정상', '기록 부족', '관심']) {
    assert.throws(() => evaluateStudy(data, undefined, () => [{ ...first, status }]), /Status must match metric evidence/);
  }
  const watch = { ...first, status: '관심', metrics: [{ field: 'score', flagged: false, near: true }] };
  const watchData = [{ calls, events: [{ start: date, end: date, field: 'score', expect: 'watch' }] }];
  assert.equal(evaluateStudy(watchData, undefined, () => [watch]).watchRecall, 1);
  assert.throws(() => evaluateStudy(watchData, undefined, () => [{ ...watch, status: '정상' }]),
    /Status must match metric evidence/);
});


test('contributed detector predictions are frozen before later observations', () => {
  const { evaluateStudy } = require('../demo/benchmark-data.js');
  const calls = [{ date: '2026-05-01', score: 80 }, { date: '2026-05-02', score: 60 }];
  const events = [{ start: calls[0].date, end: calls[0].date, field: 'score' }];
  const lengths = [];
  const detector = history => {
    lengths.push(history.length);
    return history.length < 2 ? [] : [{ date: history[0].date, status: '주의',
      metrics: [{ field: 'score', flagged: true }] }];
  };
  const prefix = evaluateStudy([{ calls: calls.slice(0, 1), events }], undefined, detector);
  const full = evaluateStudy([{ calls: [...calls].reverse(), events }], undefined, detector);
  assert.equal(prefix.detectedEvents, 0);
  assert.equal(full.detectedEvents, prefix.detectedEvents);
  assert.deepEqual(lengths, [1, 1, 2]);
});

test('comparators honor selected fields in the playground and direct scoring', () => {
  const { evaluateStudy, studyResults, comparisonDetectors } = require('../demo/benchmark-data.js');
  const calls = Array.from({ length: 6 }, (_, day) => ({
    date: daysBefore('2026-05-01', -day), score: 80, pau: day === 5 ? 15 : 5,
  }));
  const data = [{ scenario: 'pauses', calls, events: [{ start: calls[5].date, end: calls[5].date, field: 'pau' }] }];
  const policy = { fields: ['score'] };
  const results = [...studyResults(data, {}, policy)].at(-1)[1];
  assert.equal(results[2].detectedEvents, 0);
  for (const [index, detector] of comparisonDetectors.entries()) {
    assert.equal(evaluateStudy(data, undefined, detector).detectedEvents, 1);
    assert.equal(results[index + 3].detectedEvents, 0);
    assert.deepEqual(results[index + 3], evaluateStudy(data, policy, detector));
  }
});

test('EWMA credits an exact boundary and excludes invalid timestamps from scoring', () => {
  const { evaluateStudy } = require('../demo/benchmark-data.js');
  const calls = [1.47, 1.49, 1.50, 1.51, 1.53, 1.40, 2.53].map((lat, day) =>
    ({ date: daysBefore('2026-05-01', -day), lat }));
  const evaluate = calls => evaluateStudy([{ calls, events: [] }], undefined, 'EWMA');
  const valid = evaluate(calls);
  assert.equal(valid.falseAlerts, 1);
  assert.equal(valid.falseAlertsPer100NegativeCalls, 100 / 7);
  assert.deepEqual(evaluate([...calls, { date: '2026-02-30', lat: 10 }]), valid);
});

test('versioned scenario library exposes recurring, intermittent and microphone cases', () => {
  const { generateStudy, evaluateStudy, scenarioLibrary } = require('../demo/benchmark-data.js');
  const published = JSON.parse(execFileSync(process.execPath, ['scripts/generate-benchmark.cjs', '--list-scenarios']));
  assert.deepEqual(published, scenarioLibrary);
  assert.equal(published.version, 1);
  const data = generateStudy(7, 14);
  assert.deepEqual(data.map(series => series.scenario), Object.keys(published.scenarios));
  const recurring = data.find(series => series.scenario === 'recurring');
  assert.equal(recurring.events.length, 2);
  assert.ok(recurring.events.every(event => event.field === 'score' && event.start === event.end));
  const short = evaluateStudy([recurring], { refractoryDays: 0 });
  const long = evaluateStudy([recurring], { refractoryDays: 14 });
  assert.equal(short.detectedEvents, 2);
  assert.ok(short.falseAlerts > 0);
  assert.ok(long.missedEvents > short.missedEvents);
  const intermittent = data.find(series => series.scenario === 'intermittent');
  assert.ok(intermittent.calls.length < 60);
  assert.ok(new Set(intermittent.calls.map(call => call.time.slice(0, 2))).size > 2);
  const microphone = data.find(series => series.scenario === 'microphone');
  assert.deepEqual(microphone.events, []);
  assert.ok(evaluateStudy([microphone]).falseAlerts > 0);
});

test('date links resolve to the latest call that day and exact ids stay unique', () => {
  const extra = { date: '2026-04-04', time: '18:00', dur: '5m 00s', score: 70, lat: 2, wpm: 110, pau: 5, note: '', id: '2026-04-04T18:00' };
  CALL_HISTORY.push(extra);
  try {
    assert.equal(findCall('2026-04-04'), extra);
    assert.equal(findCall('2026-04-04T10:17').score, 69);
    assert.equal(callsOnDate('2026-04-04').length, 2);
  } finally { CALL_HISTORY.pop(); }
});

test('call explanation lists the metric, baseline and threshold behind the badge', () => {
  const [score] = callExplanation(findCall('2026-04-04'));
  assert.equal(score.text.startsWith('감정 점수 69점 (기준선 77점)'), true);
  assert.equal(score.threshold, 6);
  assert.deepEqual(callExplanation(findCall('2026-04-13')), []);
  assert.ok(callExplanation(findCall('2026-04-04')).some(metric => metric.field === 'pau'));
});

test('report helpers are exported and summarize the peak', () => {
  assert.equal(periodStart('week'), '2026-04-13');
  assert.equal(validValue(101, 'score'), false);
  assert.equal(validValue(1.5, 'pau'), false);
  assert.match(reportSummary(periodCalls('week'), true), /^최고 감정 점수 81점 \(2026-04-13\)\. /);
  assert.doesNotMatch(reportSummary(periodCalls('month'), false), /최고 감정 점수/);
});

test('trendSignals rejects invalid options', () => {
  for (const bad of [{ refractoryDays: -1 }, { refractoryDays: 1.5 }, { refractoryDays: 'x' }, { floorScale: 0 },
    { madMultiplier: NaN }, { floorScale: '2' }, { quietStart: '22:00' }, { quietEnd: '06:00' }, { quietStart: '25:00', quietEnd: '06:00' }]) {
    assert.throws(() => trendSignals(CALL_HISTORY, bad), RangeError, JSON.stringify(bad));
  }
  assert.doesNotThrow(() => trendSignals(CALL_HISTORY, { quietStart: '22:00', quietEnd: '06:00', refractoryDays: 0 }));
  assert.equal(DEFAULT_REFRACTORY_DAYS, 3);
});

test('emergency classifier: tuning and adversarial sets exact, held-out set reported', () => {
  const { classifyEmergency } = require('../demo/emergency.js');
  const { loadDataset, evaluate } = require('../scripts/eval-emergency.cjs');
  const rows = loadDataset();
  const run = split => evaluate(rows.filter(r => r.split === split), classifyEmergency);
  for (const split of ['tuning', 'adversarial']) assert.deepEqual(run(split).errors, [], split);
  const held = run('heldout');
  console.log(`emergency classifier held-out (n=${held.n}): recall ${held.stats.emergency.recall.toFixed(2)}, precision ${held.stats.emergency.precision.toFixed(2)}`);
  // Floors sit just under the measured held-out scores (0.73 / 0.80); raise them only with new held-out data.
  assert.ok(held.stats.emergency.recall >= 0.7, 'held-out emergency recall');
  assert.ok(held.stats.emergency.precision >= 0.75, 'held-out emergency precision');
  assert.equal(classifyEmergency(null).emergency, false);
});

test('emergency classifier: reviewer regressions', () => {
  const { classifyEmergency: c } = require('../demo/emergency.js');
  for (const t of ['한참 동안 쓰러져 있었어', '오랫동안 넘어져 있었어요', '밤새 방안 쓰러져 있었어', '살려주세요', '도와주세요']) assert.equal(c(t).emergency, true, t);
  for (const t of ['도와주셔서 감사해요', '살려주셔서 고마워요', '아들이 이사 도와주고 갔어', '도와줘서 고마워', '안 쓰러졌어']) assert.equal(c(t).emergency, false, t);
  assert.deepEqual([c('쓰러지면 어떡하지').emergency, c('쓰러지면 어떡하지').concern], [false, true]);
  assert.deepEqual([c('넘어졌어요. 괜찮아요').emergency, c('넘어졌어요. 괜찮아요').concern], [false, true]);
});

test('emergency dataset: schema valid, ids unique', () => {
  const { loadDataset } = require('../scripts/eval-emergency.cjs');
  const rows = loadDataset();
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  for (const r of rows) {
    assert.ok(['emergency', 'concern', 'benign'].includes(r.label), r.id);
    assert.ok(['tuning', 'heldout', 'adversarial'].includes(r.split), r.id);
    assert.ok(r.text && r.case, r.id);
  }
});

test('escalation confirms, alerts the guardian, retries, then escalates', () => {
  const { escalate } = require('../demo/emergency.js');
  const run = events => events.reduce((state, event) => escalate(state, event), undefined);
  assert.deepEqual(run(['emergency']), { step: 'confirming', retries: 0 });
  assert.deepEqual(run(['emergency', 'timeout', 'timeout', 'timeout', 'timeout', 'reset']), { step: 'idle', retries: 0 });
  assert.equal(run(['emergency', 'senior_ok']).step, 'resolved');
  assert.deepEqual(run(['emergency', 'timeout']), { step: 'guardian_alerted', retries: 0 });
  assert.equal(run(['emergency', 'timeout', 'guardian_ack']).step, 'resolved');
  assert.deepEqual(run(['emergency', 'timeout', 'timeout', 'timeout']), { step: 'guardian_alerted', retries: 2 });
  assert.equal(run(['emergency', 'timeout', 'timeout', 'timeout', 'timeout']).step, 'escalated');
  assert.equal(run(['emergency', 'timeout', 'timeout', 'timeout', 'timeout', 'guardian_ack']).step, 'escalated');
  assert.equal(run(['senior_ok']).step, 'idle');
  assert.equal(run(['emergency', 'timeout', 'senior_ok']).step, 'resolved');
  assert.equal(run(['emergency', 'senior_ok', 'emergency']).step, 'confirming');
  assert.throws(() => escalate(undefined, 'bogus'), RangeError);
  assert.throws(() => escalate({ step: 'resolved', retries: 0 }, 'bogus'), RangeError);
});
