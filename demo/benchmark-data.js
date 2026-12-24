const benchmark = (() => {
  const { DEFAULT_REFRACTORY_DAYS: defaultCooldown, daysBefore: shiftDate, trendSignals: detect, TREND_RULES: rules, validCall: validTimestamp, callId: timestampId } = typeof module === 'undefined'
    ? { DEFAULT_REFRACTORY_DAYS, daysBefore, trendSignals, TREND_RULES, validCall, callId } : require('./call-data.js');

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

  const scenarioLibrary = {
    version: 1,
    scenarios: {
      stable: 'Stable baseline',
      'single-dip': 'One acute score drop',
      'two-dips': 'Acute score drop followed by a watch-level drop',
      noisy: 'Wider measurement noise',
      gradual: 'Gradual score decline',
      sustained: 'Sustained score decline',
      weekday: 'Recurring weekend variation',
      gap: 'Insufficient records after a long gap',
      latency: 'Response latency increase',
      speech: 'Speech rate decrease',
      pauses: 'Pause count increase',
      recurring: 'Two distinct score drops after a pre-event false alarm',
      intermittent: 'Missed and irregularly timed calls',
      microphone: 'Unlabeled microphone-related pause count shift',
    },
  };

  function generateStudy(seed = 7, persons = 30, days = 60) {
    let state = seed >>> 0;
    // Use a separate stream so schedule changes leave the event and metric draws intact.
    let scheduleState = (seed ^ 0x9e3779b9) >>> 0;
    function scheduleRandom() {
      scheduleState = (Math.imul(1664525, scheduleState) + 1013904223) >>> 0;
      return scheduleState / 2 ** 32;
    }
    function random() {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 2 ** 32;
    }

    const scenarios = Object.keys(scenarioLibrary.scenarios);
    const integer = (min, max) => min + Math.floor(random() * (max - min + 1));
    const dateAt = day => shiftDate('2026-05-01', -day);
    return Array.from({ length: persons }, (_, person) => {
      const scenario = scenarios[person % scenarios.length];
      const routineHour = [9, 14, 19][Math.floor(scheduleRandom() * 3)];
      const baseline = 74 + random() * 8;
      const latency = 1.5 + random() * 0.7;
      const speech = integer(100, 124);
      const pauses = integer(4, 7);
      const onset = Math.floor(days / 2) + integer(-3, 3);
      const duration = integer(10, 20);
      const end = Math.min(days - 1, onset + duration - 1);
      const secondDip = onset + integer(4, 8);
      const gap = Math.min(integer(15, 17), onset - 5);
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
        const minute = Math.floor(scheduleRandom() * 90);
        const hour = scenario === 'intermittent' ? [9, 14, 19][Math.floor(scheduleRandom() * 3)] : routineHour;
        if (scenario === 'intermittent' && scheduleRandom() < 0.25) continue;
        if (scenario === 'gap' && day >= onset - gap && day < onset) continue;
        const recurring = scenario === 'recurring';
        const acute = (['single-dip', 'two-dips'].includes(scenario) || recurring) && day === onset
          || recurring && day === secondDip;
        const preEventNoise = recurring && day === onset - 3;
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
          : acute || sustained || expectAbstain ? magnitude : preEventNoise ? 10 : 0;
        const latencyShift = voiceEvent && field === 'lat' ? latencyRise : correlated ? shift * 0.025 : 0;
        calls.push({
          date, time: String(hour + Math.floor(minute / 60)).padStart(2, '0')
            + ':' + String(minute % 60).padStart(2, '0'), dur: '8m 00s', note: '',
          score: Math.round(baseline + noise + weekdayEffect - shift),
          lat: Number((latency + (random() - 0.5) * (noisy ? 0.8 : 0.3) + latencyShift).toFixed(2)),
          wpm: speech + integer(noisy ? -6 : -3, noisy ? 6 : 3) - (voiceEvent && field === 'wpm' ? speechDrop : 0),
          pau: pauses + integer(noisy ? -2 : -1, noisy ? 2 : 1) + (voiceEvent && field === 'pau' ? pauseRise : 0)
            + (scenario === 'microphone' && day >= onset ? 4 : 0),
        });
        if (expectAbstain || acute || weak || voiceEvent || ((drift || sustained) && day === onset)) {
          events.push({ start: date, end: drift || sustained ? dateAt(end) : date,
            field: voiceEvent ? field : 'score', ...(expectAbstain ? { expectAbstain } : {}), ...(weak ? { expect: 'watch' } : {}) });
        }
      }
      return { id: person + 1, scenario, calls, events };
    });
  }

  const detectors = { CUSUM: { k: 0.5, h: 1.5 }, EWMA: { λ: 0.4, h: 0.65 } };
  const comparisonDetectors = Object.keys(detectors);

  function comparisonSignals(signals, detector) {
    const config = detectors[detector];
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
        const change = direction * (value - baseline);
        // Accumulate CUSUM in metric units at fixed precision, avoiding rounded floor-unit ratios.
        const scale = 1e8;
        const cusum = detector === 'CUSUM';
        const current = cusum
          ? Math.max(0, previous + Math.round(change * scale) - Math.round(config.k * floor * scale))
          : (1 - config.λ) * previous + config.λ * change / floor;
        const limit = cusum ? Math.round(config.h * floor * scale) : config.h;
        const flagged = Number(current.toFixed(10)) >= limit;
        state[field] = { date: signal.date, value: flagged ? 0 : current };
        return { field, flagged, notify: flagged };
      });
      const notify = metrics.some(metric => metric.notify);
      return { ...signal, metrics, notify, deliverAt: notify ? signal.id : null, status: notify ? '주의' : '정상' };
    });
  }

  function studyCounts(dataset, getSignals, onReplay) {
    let repeatAlerts = 0;
    let falseAlerts = 0;
    let negativeCalls = 0;
    let falseAlertsOnNegativeCalls = 0;
    let expectedEvents = 0;
    let expectedAbstentions = 0;
    let eventsInAbstention = 0;
    let detectedEvents = 0;
    let delayDays = 0;
    let expectedWatchEvents = 0;
    let detectedWatchEvents = 0;
    let watchAlerts = 0;
    for (const { calls, events } of dataset) {
      const validCalls = calls.filter(validTimestamp);
      const signals = getSignals(calls);
      const flags = signals.filter(signal => signal.notify).sort((a, b) => a.deliverAt.localeCompare(b.deliverAt));
      const watchEvents = events.filter(event => event.expect === 'watch');
      expectedEvents += events.filter(event => !event.expectAbstain && event.expect !== 'watch').length;
      expectedWatchEvents += watchEvents.length;
      detectedWatchEvents += watchEvents.filter(event => signals.some(signal =>
        ['주의', '관심'].includes(signal.status) && event.start <= signal.date && signal.date <= event.end
        && signal.metrics.some(metric => metric.field === event.field && (metric.flagged || metric.near)))).length;
      for (const event of events.filter(event => event.expectAbstain)) {
        expectedAbstentions++;
        if (signals.some(signal => signal.date === event.start && signal.status === '기록 부족')) eventsInAbstention++;
      }
      negativeCalls += validCalls.filter(call => !events.some(event => event.start <= call.date && call.date <= event.end)).length;
      const matched = new Set();
      for (const flag of flags) {
        const activeEvents = events.filter(event => event.start <= flag.date && flag.date <= event.end);
        const candidates = activeEvents.filter(event => !event.expectAbstain && event.expect !== 'watch'
          && flag.metrics.some(metric => metric.notify && metric.field === event.field));
        const event = candidates.find(candidate => !matched.has(candidate));
        if (event) {
          matched.add(event);
          detectedEvents++;
          const localTime = id => Date.parse(id + (id.includes('T') ? 'Z' : 'T00:00Z'));
          delayDays += (Date.parse(flag.date) - Date.parse(event.start)
            + localTime(flag.deliverAt) - localTime(flag.id)) / 86_400_000;
        } else if (candidates.length) {
          repeatAlerts++;
        } else if (activeEvents.some(event => event.expect === 'watch')
          && flag.metrics.filter(metric => metric.notify).every(metric =>
            activeEvents.some(event => event.expect === 'watch' && event.field === metric.field))) {
          watchAlerts++;
        } else {
          falseAlerts++;
          if (!activeEvents.length) falseAlertsOnNegativeCalls++;
        }
      }
      onReplay?.(flags, events.filter(event => !event.expectAbstain && event.expect !== 'watch' && !matched.has(event)));
    }
    return { persons: dataset.length, expectedEvents, detectedEvents, expectedAbstentions,
      eventsInAbstention, falseAlerts, repeatAlerts, negativeCalls, falseAlertsOnNegativeCalls, delayDays,
      expectedWatchEvents, detectedWatchEvents, watchAlerts };
  }

  function studyMetrics({ persons, expectedEvents, detectedEvents, expectedAbstentions, eventsInAbstention,
    falseAlerts, repeatAlerts, negativeCalls, falseAlertsOnNegativeCalls, delayDays,
    expectedWatchEvents, detectedWatchEvents, watchAlerts }, supportsWatch = true) {
    const totalAlerts = detectedEvents + falseAlerts + repeatAlerts + watchAlerts;
    return {
      persons, expectedEvents, detectedEvents, expectedAbstentions, eventsInAbstention, falseAlerts,
      repeatAlerts, totalAlerts, watchAlerts, expectedWatchEvents, detectedWatchEvents,
      missedEvents: expectedEvents - detectedEvents,
      watchRecall: supportsWatch && expectedWatchEvents ? detectedWatchEvents / expectedWatchEvents : null,
      precision: detectedEvents + falseAlerts ? detectedEvents / (detectedEvents + falseAlerts) : null,
      recall: expectedEvents ? detectedEvents / expectedEvents : null,
      falseAlertsPer100NegativeCalls: negativeCalls ? 100 * falseAlertsOnNegativeCalls / negativeCalls : null,
      meanDelayDays: detectedEvents ? delayDays / detectedEvents : null,
      alertsPerDetectedEvent: detectedEvents ? totalAlerts / detectedEvents : null,
    };
  }

  function contributedSignals(calls, detector) {
    const ordered = calls.filter(validTimestamp).sort((a, b) => timestampId(a).localeCompare(timestampId(b)));
    const history = [];
    return ordered.flatMap((call, index) => {
      history.push(call);
      const id = timestampId(call);
      if (ordered[index + 1] && timestampId(ordered[index + 1]) === id) return [];
      return validateContributed(history, detector).filter(signal => signal.id === id);
    });
  }

  function validateContributed(calls, detector) {
    const byDate = new Map();
    const remaining = new Map();
    for (const call of calls) {
      const id = timestampId(call);
      byDate.set(call.date, byDate.has(call.date) ? null : id);
      remaining.set(id, (remaining.get(id) ?? 0) + 1);
    }

    const signals = detector(structuredClone(calls));
    if (!Array.isArray(signals)) throw new TypeError('Detector must return an array of signals.');
    let previous = '';
    return signals.map(signal => {
      const id = signal?.id ?? byDate.get(signal?.date);
      if (!remaining.get(id) || id < previous || id.slice(0, 10) !== signal.date
        || !['주의', '관심', '정상', '기록 부족'].includes(signal.status)
        || !Array.isArray(signal.metrics) || signal.metrics.some(metric =>
          !Object.hasOwn(rules, metric?.field) || typeof metric.flagged !== 'boolean'
          || (metric.notify !== undefined && (typeof metric.notify !== 'boolean' || (metric.notify && !metric.flagged)))
          || (metric.near !== undefined && typeof metric.near !== 'boolean'))) {
        throw new TypeError('Invalid detector signal. Use existing call IDs, known metrics and chronological order.');
      }
      const status = signal.metrics.some(metric => metric.flagged) ? '주의'
        : signal.metrics.some(metric => metric.near) ? '관심' : signal.metrics.length ? '정상' : '기록 부족';
      if (signal.status !== status) throw new TypeError('Invalid detector signal. Status must match metric evidence.');
      remaining.set(id, remaining.get(id) - 1);
      previous = id;
      const metrics = signal.metrics.map(metric => ({ ...metric, notify: metric.flagged && (metric.notify ?? true) }));
      const notify = metrics.some(metric => metric.notify);
      const deliverAt = signal.deliverAt ?? id;
      const [date, time] = typeof deliverAt === 'string' ? deliverAt.split('T') : [];
      if (notify && (!validTimestamp({ date, time }) || timestampId({ date, time }) !== deliverAt || deliverAt < id)) {
        throw new TypeError('Invalid detector signal. Delivery must occur at or after the call.');
      }
      return { ...signal, id, metrics, notify, deliverAt: notify ? deliverAt : null };
    });
  }

  function evaluateStudy(dataset, thresholds, detector) {
    const getSignals = typeof detector === 'function' ? calls => contributedSignals(calls, detector)
      : detector ? calls => comparisonSignals(detect(calls, { fields: thresholds?.fields, refractoryDays: 0 }), detector) : calls => detect(calls, thresholds);
    return studyMetrics(studyCounts(dataset, getSignals), typeof detector !== 'string');
  }

  function* studyResults(dataset, { floorScale = 1, madMultiplier = 3 } = {}, policy = { refractoryDays: defaultCooldown }) {
    const groups = new Map();
    for (const series of dataset) {
      if (!groups.has(series.scenario)) groups.set(series.scenario, []);
      groups.get(series.scenario).push(series);
    }
    const totals = [undefined, undefined, undefined, ...comparisonDetectors].map(() => studyCounts([], null));
    for (const [scenario, group] of groups) {
      const defaults = new Map(group.map(({ calls }) => [calls, detect(calls)]));
      const comparison = policy.fields
        ? new Map(group.map(({ calls }) => [calls, detect(calls, { fields: policy.fields, refractoryDays: 0 })]))
        : defaults;
      const defaultCounts = studyCounts(group, calls => defaults.get(calls));
      const counts = [
        defaultCounts,
        floorScale === 1 && madMultiplier === 3 ? defaultCounts
          : studyCounts(group, calls => detect(calls, { floorScale, madMultiplier })),
        studyCounts(group, calls => detect(calls, { floorScale, madMultiplier, ...policy })),
        ...comparisonDetectors.map(detector => studyCounts(group, calls => comparisonSignals(comparison.get(calls), detector))),
      ];
      counts.forEach((result, index) => {
        for (const key of Object.keys(result)) totals[index][key] += result[key];
      });
      yield [scenario, counts.map((count, index) => studyMetrics(count, index < 3))];
    }
    yield ['All scenarios', totals.map((count, index) => studyMetrics(count, index < 3))];
  }

  function replayPolicy(series, thresholds, policy) {
    let replay;
    studyCounts([series], calls => detect(calls, { ...thresholds, ...policy }),
      (alerts, missed) => { replay = { alerts, missed }; });
    return replay;
  }

  function exportStudy(seed, persons, days, series = generateStudy(seed, persons, days),
    thresholds = { floorScale: 1, madMultiplier: 3 }, policy = { refractoryDays: defaultCooldown }, secondSeed = false) {
    return { schemaVersion: 2, seed, persons, days, series,
      config: { thresholds, detectors: structuredClone(detectors), policy, secondSeed } };
  }

  return { generateBenchmark, generateStudy, scenarioLibrary, evaluateStudy, comparisonDetectors, studyResults, replayPolicy, exportStudy };
})();

if (typeof module !== 'undefined') module.exports = benchmark;
