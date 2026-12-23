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
          note: '',
        };
      });
      detect(calls).forEach(({ status }, index) => { calls[index].status = status; });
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
    const integer = (min, max) => min + Math.floor(random() * (max - min + 1));
    const dateAt = day => shiftDate('2026-05-01', -day);
    return Array.from({ length: persons }, (_, person) => {
      const scenario = scenarios[person % scenarios.length];
      const baseline = 74 + random() * 8;
      const latency = 1.5 + random() * 0.7;
      const speech = integer(100, 124);
      const pauses = integer(4, 7);
      const onset = Math.floor(days / 2) + integer(-3, 3);
      const duration = integer(10, 20);
      const end = Math.min(days - 1, onset + duration - 1);
      const secondDip = onset + integer(4, 8);
      const gap = integer(15, 17);
      const magnitude = 8 + random() * 7;
      const weakDip = 4.5 + random() * 0.5;
      const latencyRise = 0.4 + random() * 0.65;
      const speechDrop = integer(5, 16);
      const pauseRise = integer(2, 5);
      const correlated = random() < 0.5;
      const field = { latency: 'lat', speech: 'wpm', pauses: 'pau' }[scenario];
      const events = [];
      const calls = [];
      for (let day = 0; day < days; day++) {
        if (scenario === 'gap' && day >= onset - gap && day < onset) continue;
        const acute = ['single-dip', 'two-dips'].includes(scenario) && day === onset;
        const weak = scenario === 'two-dips' && day === secondDip;
        const active = day >= onset && day <= end;
        const drift = scenario === 'gradual' && active;
        const sustained = scenario === 'sustained' && active;
        const voiceEvent = field && day === onset;
        const date = dateAt(day);
        const noisy = scenario === 'noisy';
        const noise = (random() - 0.5) * (noisy ? 14 : 4);
        const weekdayEffect = scenario === 'weekday' && [0, 6].includes(new Date(date).getUTCDay()) ? -4 : 0;
        const expectAbstain = scenario === 'gap' && day === onset;
        const shift = drift ? Math.min(magnitude, day - onset + 1) : weak ? weakDip
          : acute || sustained || expectAbstain ? magnitude : 0;
        const latencyShift = voiceEvent && field === 'lat' ? latencyRise : correlated ? shift * 0.025 : 0;
        calls.push({
          date, time: '10:00', dur: '8m 00s', note: '',
          score: Math.round(baseline + noise + weekdayEffect - shift),
          lat: Number((latency + (random() - 0.5) * (noisy ? 0.8 : 0.3) + latencyShift).toFixed(2)),
          wpm: speech + integer(noisy ? -6 : -3, noisy ? 6 : 3) - (voiceEvent && field === 'wpm' ? speechDrop : 0),
          pau: pauses + integer(noisy ? -2 : -1, noisy ? 2 : 1) + (voiceEvent && field === 'pau' ? pauseRise : 0),
        });
        if (expectAbstain || acute || weak || voiceEvent || ((drift || sustained) && day === onset)) {
          events.push({ start: date, end: drift || sustained ? dateAt(end) : date,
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

  function comparisonSignals(signals, detector) {
    const update = comparators[detector];
    const limit = detector === 'CUSUM' ? 1.5 : 0.65;
    const state = {};
    return signals.map(signal => {
      if (!signal.metrics.length) return signal;
      // Track adverse residuals in floor units against the same rolling median.
      const cutoff = shiftDate(signal.date, 14);
      const metrics = signal.metrics.map(metric => {
        const { field, value, baseline } = metric;
        const { floor, direction } = rules[field];
        const prior = state[field];
        const previous = prior && prior.date >= cutoff ? prior.value : 0;
        const current = update(previous, direction * (value - baseline) / floor);
        state[field] = { date: signal.date, value: current };
        return { field, flagged: current >= limit };
      });
      return { ...signal, metrics, status: metrics.some(metric => metric.flagged) ? '주의' : '정상' };
    });
  }

  function studyCounts(dataset, getSignals) {
    let repeatAlerts = 0;
    let falseAlerts = 0;
    let negativeCalls = 0;
    let falseAlertsOnNegativeCalls = 0;
    let expectedEvents = 0;
    let expectedAbstentions = 0;
    let eventsInAbstention = 0;
    let detectedEvents = 0;
    let delayDays = 0;
    for (const { calls, events } of dataset) {
      const signals = getSignals(calls);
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
          detectedEvents++;
          delayDays += (Date.parse(flag.date) - Date.parse(event.start)) / 86_400_000;
        } else if (candidates.length) {
          repeatAlerts++;
        } else {
          falseAlerts++;
          if (!activeEvents.length) falseAlertsOnNegativeCalls++;
        }
      }
    }
    return { persons: dataset.length, expectedEvents, detectedEvents, expectedAbstentions,
      eventsInAbstention, falseAlerts, repeatAlerts, negativeCalls, falseAlertsOnNegativeCalls, delayDays };
  }

  function studyMetrics({ persons, expectedEvents, detectedEvents, expectedAbstentions, eventsInAbstention,
    falseAlerts, repeatAlerts, negativeCalls, falseAlertsOnNegativeCalls, delayDays }) {
    const totalAlerts = detectedEvents + falseAlerts + repeatAlerts;
    return {
      persons, expectedEvents, detectedEvents, expectedAbstentions, eventsInAbstention, falseAlerts,
      repeatAlerts, totalAlerts,
      precision: detectedEvents + falseAlerts ? detectedEvents / (detectedEvents + falseAlerts) : null,
      recall: expectedEvents ? detectedEvents / expectedEvents : null,
      falseAlertsPer100NegativeCalls: negativeCalls ? 100 * falseAlertsOnNegativeCalls / negativeCalls : null,
      meanDelayDays: detectedEvents ? delayDays / detectedEvents : null,
      alertsPerDetectedEvent: detectedEvents ? totalAlerts / detectedEvents : null,
    };
  }

  function evaluateStudy(dataset, thresholds, detector) {
    const getSignals = typeof detector === 'function' ? detector
      : detector ? calls => comparisonSignals(detect(calls), detector) : calls => detect(calls, thresholds);
    return studyMetrics(studyCounts(dataset, getSignals));
  }

  const comparisonDetectors = Object.keys(comparators);

  function* studyResults(dataset, { floorScale = 1, madMultiplier = 3 } = {}) {
    const groups = new Map();
    for (const series of dataset) {
      if (!groups.has(series.scenario)) groups.set(series.scenario, []);
      groups.get(series.scenario).push(series);
    }
    const totals = [undefined, undefined, ...comparisonDetectors].map(() => studyCounts([], null));
    for (const [scenario, group] of groups) {
      const defaults = new Map(group.map(({ calls }) => [calls, detect(calls)]));
      const defaultCounts = studyCounts(group, calls => defaults.get(calls));
      const counts = [
        defaultCounts,
        floorScale === 1 && madMultiplier === 3 ? defaultCounts
          : studyCounts(group, calls => detect(calls, { floorScale, madMultiplier })),
        ...comparisonDetectors.map(detector => studyCounts(group, calls => comparisonSignals(defaults.get(calls), detector))),
      ];
      counts.forEach((result, index) => {
        for (const key of Object.keys(result)) totals[index][key] += result[key];
      });
      yield [scenario, counts.map(studyMetrics)];
    }
    yield ['All scenarios', totals.map(studyMetrics)];
  }

  function exportStudy(seed, persons, days, series = generateStudy(seed, persons, days)) {
    return { schemaVersion: 1, seed, persons, days, series };
  }

  return { generateBenchmark, generateStudy, evaluateStudy, comparisonDetectors, studyResults, exportStudy };
})();

if (typeof module !== 'undefined') module.exports = benchmark;
