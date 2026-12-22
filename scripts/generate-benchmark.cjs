const { parseArgs } = require('node:util');
const { daysBefore, trendDips } = require('../demo/call-data.js');

function generateBenchmark() {
  return [
    { id: 'stable', dip: false },
    { id: 'single-dip', dip: true },
  ].map(({ id, dip }) => {
    const calls = Array.from({ length: 12 }, (_, index) => {
      const dropped = dip && index === 8;
      return {
        date: daysBefore('2026-05-01', -index),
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
      const date = daysBefore('2026-05-01', -day);
      const noise = (random() - 0.5) * (scenario === 'noisy' ? 14 : 4);
      const weekdayEffect = scenario === 'weekday' && [0, 6].includes(new Date(date).getUTCDay()) ? -4 : 0;
      const shift = drift ? Math.min(15, day - onset + 1) : acute || sustained
        || (scenario === 'gap' && day === onset) ? 13 : 0;
      calls.push({
        date, time: '10:00', dur: '8m 00s', note: '',
        score: Math.round(baseline + noise + weekdayEffect - shift),
        lat: voiceEvent && field === 'lat' ? 2.8 : 1.8,
        wpm: voiceEvent && field === 'wpm' ? 97 : 112,
        pau: voiceEvent && field === 'pau' ? 10 : 5,
      });
      if (acute || voiceEvent || ((drift || sustained) && day === onset)) {
        events.push({ start: date, end: drift || sustained ? daysBefore('2026-05-01', 1 - days) : date,
          field: voiceEvent ? field : 'score' });
      }
    }
    return { id: person + 1, scenario, calls, events };
  });
}

function evaluateStudy(dataset) {
  let trueAlerts = 0;
  let falseAlerts = 0;
  let negativeCalls = 0;
  let falseAlertsOnNegativeCalls = 0;
  let expectedEvents = 0;
  const delays = [];
  for (const { calls, events } of dataset) {
    const flags = trendDips(calls, { includeMetrics: true });
    expectedEvents += events.length;
    negativeCalls += calls.filter(call => !events.some(event => event.start <= call.date && call.date <= event.end)).length;
    for (const flag of flags) {
      const activeEvents = events.filter(event => event.start <= flag.date && flag.date <= event.end);
      if (activeEvents.some(event => flag.metrics.some(metric => metric.field === event.field))) {
        trueAlerts++;
      } else {
        falseAlerts++;
        if (!activeEvents.length) falseAlertsOnNegativeCalls++;
      }
    }
    for (const event of events) {
      const first = flags.find(flag => event.start <= flag.date && flag.date <= event.end
        && flag.metrics.some(metric => metric.field === event.field));
      if (first) delays.push((Date.parse(first.date) - Date.parse(event.start)) / 86_400_000);
    }
  }
  return {
    persons: dataset.length, expectedEvents, detectedEvents: delays.length, falseAlerts,
    precision: trueAlerts + falseAlerts ? trueAlerts / (trueAlerts + falseAlerts) : null,
    recall: expectedEvents ? delays.length / expectedEvents : null,
    falseAlertsPer100NegativeCalls: negativeCalls ? 100 * falseAlertsOnNegativeCalls / negativeCalls : null,
    meanDelayDays: delays.length ? delays.reduce((sum, delay) => sum + delay, 0) / delays.length : null,
  };
}

if (require.main === module) {
  const { values } = parseArgs({ options: {
    seed: { type: 'string', default: '7' },
    persons: { type: 'string', default: '30' },
    days: { type: 'string', default: '60' },
    format: { type: 'string', default: 'json' },
    study: { type: 'boolean' },
    results: { type: 'boolean' },
  } });
  const [seed, persons, days] = [values.seed, values.persons, values.days].map(Number);
  if (![seed, persons, days].every(Number.isSafeInteger) || seed < 0 || seed > 0xffffffff
    || persons < 1 || persons > 1000 || days < 40 || days > 365 || !['json', 'csv'].includes(values.format)) {
    throw new RangeError('Use seed 0–4294967295, 1–1000 persons, 40–365 days, and format json or csv.');
  }
  const study = values.study || values.results || values.format === 'csv';
  const dataset = study ? generateStudy(seed, persons, days) : generateBenchmark();
  if (values.results) {
    console.log(JSON.stringify(evaluateStudy(dataset), null, 2));
  } else if (values.format === 'csv') {
    console.log('person,scenario,date,score,lat,wpm,pau,event_field');
    for (const { id, scenario, calls, events } of dataset) {
      for (const { date, score, lat, wpm, pau } of calls) {
        const event = events.find(({ start, end }) => start <= date && date <= end);
        console.log([id, scenario, date, score, lat, wpm, pau, event?.field ?? ''].join(','));
      }
    }
  } else {
    console.log(JSON.stringify(dataset, null, 2));
  }
}

module.exports = { generateBenchmark, generateStudy, evaluateStudy };
