const benchmark = (() => {
  const { daysBefore: shiftDate, trendSignals: detect, TREND_RULES: rules } = typeof module === 'undefined'
    ? { daysBefore, trendSignals, TREND_RULES } : require('./call-data.js');

  function generateBenchmark() {
    return [
      { id: 'stable', dip: false },
      { id: 'single-dip', dip: true },
    ].map(({ id, dip }) => {
      const calls = Array.from({ length: 12 }, (_, index) => {
        const dropped = dip && index === 8;
        return {
          date: shiftDate('2026-05-01', -index),
          time: '10:00',
          dur: '8m 00s',
          score: dropped ? 68 : 76 + index % 3,
          lat: dropped ? 2.4 : 1.8,
          wpm: dropped ? 104 : 112,
          pau: dropped ? 8 : 5,
          status: dropped ? '주의' : '정상',
          note: '',
        };
      });
      return { id, calls, expectedDipDates: dip ? [calls[8].date] : [] };
    });
  }

  function generateStudy(seed = 7, persons = 30, days = 60) {
    let state = seed >>> 0;
    function random() {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 2 ** 32;
    }

    const scenarios = ['stable', 'single-dip', 'two-dips', 'noisy', 'gradual', 'sustained',
      'weekday', 'gap', 'latency', 'speech', 'pauses'];
    const onset = Math.floor(days / 2);
    return Array.from({ length: persons }, (_, person) => {
      const scenario = scenarios[person % scenarios.length];
      const baseline = 74 + random() * 8;
      const events = [];
      const calls = [];
      for (let day = 0; day < days; day++) {
        if (scenario === 'gap' && day >= onset - 15 && day < onset) continue;
        const acute = scenario === 'single-dip' && day === onset
          || scenario === 'two-dips' && [onset, onset + 5].includes(day);
        const active = day >= onset;
        const drift = scenario === 'gradual' && active;
        const sustained = scenario === 'sustained' && active;
        const field = { latency: 'lat', speech: 'wpm', pauses: 'pau' }[scenario];
        const voiceEvent = field && day === onset;
        const date = shiftDate('2026-05-01', -day);
        const noise = (random() - 0.5) * (scenario === 'noisy' ? 14 : 4);
        const weekdayEffect = scenario === 'weekday' && [0, 6].includes(new Date(date).getUTCDay()) ? -4 : 0;
        const expectAbstain = scenario === 'gap' && day === onset;
        const shift = drift ? Math.min(15, day - onset + 1) : acute || sustained
          || expectAbstain ? 13 : 0;
        calls.push({
          date, time: '10:00', dur: '8m 00s', note: '',
          score: Math.round(baseline + noise + weekdayEffect - shift),
          lat: voiceEvent && field === 'lat' ? 2.8 : 1.8,
          wpm: voiceEvent && field === 'wpm' ? 97 : 112,
          pau: voiceEvent && field === 'pau' ? 10 : 5,
        });
        if (expectAbstain || acute || voiceEvent || ((drift || sustained) && day === onset)) {
          events.push({ start: date, end: drift || sustained ? shiftDate('2026-05-01', 1 - days) : date,
            field: voiceEvent ? field : 'score', ...(expectAbstain ? { expectAbstain } : {}) });
        }
      }
      return { id: person + 1, scenario, calls, events };
    });
  }

  const comparators = {
    CUSUM: (previous, change) => Math.max(0, previous + change - 0.5),
    EWMA: (previous, change) => 0.6 * previous + 0.4 * change,
  };

  function comparisonSignals(calls, detector) {
    const update = comparators[detector];
    const limit = detector === 'CUSUM' ? 1.5 : 0.65;
    let state = {};
    return detect(calls).map(signal => {
      if (!signal.metrics.length) {
        state = {};
        return signal;
      }
      // Track adverse residuals in floor units against the same rolling median.
      const next = {};
      const metrics = signal.metrics.map(metric => {
        const { field, value, baseline } = metric;
        const { floor, direction } = rules[field];
        next[field] = update(state[field] ?? 0, direction * (value - baseline) / floor);
        return { field, flagged: next[field] >= limit };
      });
      state = next;
      return { ...signal, metrics, status: metrics.some(metric => metric.flagged) ? '주의' : '정상' };
    });
  }

  function evaluateStudy(dataset, thresholds, detector) {
    let repeatAlerts = 0;
    let falseAlerts = 0;
    let negativeCalls = 0;
    let falseAlertsOnNegativeCalls = 0;
    let expectedEvents = 0;
    let expectedAbstentions = 0;
    let eventsInAbstention = 0;
    const delays = [];
    for (const { calls, events } of dataset) {
      const signals = detector ? comparisonSignals(calls, detector) : detect(calls, thresholds);
      const flags = signals.filter(signal => signal.status === '주의');
      expectedEvents += events.filter(event => !event.expectAbstain).length;
      for (const event of events.filter(event => event.expectAbstain)) {
        expectedAbstentions++;
        if (signals.some(signal => signal.date === event.start && signal.status === '기록 부족')) eventsInAbstention++;
      }
      negativeCalls += calls.filter(call => !events.some(event => event.start <= call.date && call.date <= event.end)).length;
      const matched = new Set();
      for (const flag of flags) {
        const activeEvents = events.filter(event => event.start <= flag.date && flag.date <= event.end);
        const candidates = activeEvents.filter(event => !event.expectAbstain
          && flag.metrics.some(metric => metric.flagged && metric.field === event.field));
        const event = candidates.find(candidate => !matched.has(candidate));
        if (event) {
          matched.add(event);
          delays.push((Date.parse(flag.date) - Date.parse(event.start)) / 86_400_000);
        } else if (candidates.length) {
          repeatAlerts++;
        } else {
          falseAlerts++;
          if (!activeEvents.length) falseAlertsOnNegativeCalls++;
        }
      }
    }
    return {
      persons: dataset.length, expectedEvents, detectedEvents: delays.length, expectedAbstentions, eventsInAbstention, falseAlerts,
      repeatAlerts, totalAlerts: delays.length + falseAlerts + repeatAlerts,
      precision: delays.length + falseAlerts ? delays.length / (delays.length + falseAlerts) : null,
      recall: expectedEvents ? delays.length / expectedEvents : null,
      falseAlertsPer100NegativeCalls: negativeCalls ? 100 * falseAlertsOnNegativeCalls / negativeCalls : null,
      meanDelayDays: delays.length ? delays.reduce((sum, delay) => sum + delay, 0) / delays.length : null,
    };
  }

  return { generateBenchmark, generateStudy, evaluateStudy, comparisonDetectors: Object.keys(comparators) };
})();

if (typeof module !== 'undefined') module.exports = benchmark;
