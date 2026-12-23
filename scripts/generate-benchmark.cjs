const { parseArgs } = require('node:util');
const { generateBenchmark, generateStudy, evaluateStudy, exportStudy, scenarioLibrary, comparisonDetectors } = require('../demo/benchmark-data.js');

function compareStudy(dataset) {
  return Object.fromEntries([
    ['Median/MAD', evaluateStudy(dataset)],
    ...comparisonDetectors.map(detector => [detector, evaluateStudy(dataset, undefined, detector)]),
  ]);
}

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

function summarizeSeeds(values) {
  const defined = values.filter(value => value !== null);
  const samples = defined.length;
  if (!samples) return { samples, mean: null, standardDeviation: null, confidenceInterval95: null };
  const mean = average(defined);
  if (samples === 1) return { samples, mean, standardDeviation: null, confidenceInterval95: null };
  const standardDeviation = Math.sqrt(defined.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (samples - 1));
  let state = 1;
  const bootstrap = Array.from({ length: 2000 }, () => {
    let sum = 0;
    for (let draw = 0; draw < samples; draw++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      sum += defined[Math.floor(state / 2 ** 32 * samples)];
    }
    return sum / samples;
  }).sort((a, b) => a - b);
  return { samples, mean, standardDeviation, confidenceInterval95: [bootstrap[49], bootstrap[1949]] };
}

function compareSeeds(seed, seeds, persons, days, sweepPolicy) {
  const cooldowns = [0, 3, 7, 14];
  const runs = Array.from({ length: seeds }, (_, index) => {
    const dataset = generateStudy((seed + index) >>> 0, persons, days);
    return sweepPolicy ? Object.fromEntries(cooldowns.map(refractoryDays =>
      [refractoryDays, evaluateStudy(dataset, { refractoryDays })])) : compareStudy(dataset);
  });
  const metrics = sweepPolicy ? ['missedEvents', 'totalAlerts', 'meanDelayDays'] : ['precision', 'recall'];
  const results = Object.fromEntries(Object.keys(runs[0]).map(key => [key,
    Object.fromEntries(metrics.map(metric => [metric, summarizeSeeds(runs.map(run => run[key][metric]))])),
  ]));
  if (!sweepPolicy) return { seed, seeds, persons, days, detectors: results };

  const efficientCooldowns = cooldowns.filter(days => {
    const { missedEvents, totalAlerts } = results[days];
    return !Object.values(results).some(other => other.missedEvents.mean <= missedEvents.mean
      && other.totalAlerts.mean <= totalAlerts.mean
      && (other.missedEvents.mean < missedEvents.mean || other.totalAlerts.mean < totalAlerts.mean));
  });
  return { seed, seeds, persons, days, cooldowns: results, efficientCooldowns };
}

if (require.main === module) {
  const { values } = parseArgs({ options: {
    seed: { type: 'string' },
    persons: { type: 'string' },
    days: { type: 'string' },
    format: { type: 'string', default: 'json' },
    study: { type: 'boolean' },
    dataset: { type: 'boolean' },
    results: { type: 'boolean' },
    compare: { type: 'boolean' },
    seeds: { type: 'string' },
    'list-scenarios': { type: 'boolean' },
    'sweep-policy': { type: 'boolean' },
  } });
  if (values['list-scenarios']) {
    console.log(JSON.stringify(scenarioLibrary, null, 2));
    return;
  }
  const sweepPolicy = values['sweep-policy'];
  const multiSeed = values.seeds !== undefined || sweepPolicy;
  const [seed, persons, days, seeds] =
    [values.seed ?? (multiSeed ? 0 : 7), values.persons ?? 30, values.days ?? 60, values.seeds ?? 20].map(Number);
  if (![seed, persons, days].every(Number.isSafeInteger) || seed < 0 || seed > 0xffffffff
    || persons < 1 || persons > 1000 || days < 40 || days > 365 || !['json', 'csv'].includes(values.format)) {
    throw new RangeError('Use seed 0–4294967295, 1–1000 persons, 40–365 days, and format json or csv.');
  }
  if (multiSeed) {
    if (!Number.isSafeInteger(seeds) || seeds < 2 || seeds > 100
      || values.dataset || values.study || values.results || values.format === 'csv' || (sweepPolicy && values.compare)) {
      throw new RangeError('Use 2–100 seeds with JSON comparison or policy sweep output.');
    }
    console.log(JSON.stringify(compareSeeds(seed, seeds, persons, days, sweepPolicy), null, 2));
    return;
  }
  const study = values.dataset || values.study || values.results || values.compare || values.format === 'csv'
    || [values.seed, values.persons, values.days].some(value => value !== undefined);
  const dataset = study ? generateStudy(seed, persons, days) : generateBenchmark();
  if (values.compare) {
    console.log(JSON.stringify(compareStudy(dataset), null, 2));
  } else if (values.results) {
    console.log(JSON.stringify(evaluateStudy(dataset), null, 2));
  } else if (values.format === 'csv') {
    console.log('person,scenario,date,score,lat,wpm,pau,event_field,expect_abstain,expect,time');
    for (const { id, scenario, calls, events } of dataset) {
      for (const { date, time, score, lat, wpm, pau } of calls) {
        const event = events.find(({ start, end }) => start <= date && date <= end);
        console.log([id, scenario, date, score, lat, wpm, pau, event?.field ?? '', event?.expectAbstain ?? '', event?.expect ?? '', time].join(','));
      }
    }
  } else {
    console.log(JSON.stringify(values.dataset ? exportStudy(seed, persons, days, dataset) : dataset, null, 2));
  }
}

module.exports = { generateBenchmark, generateStudy, evaluateStudy, exportStudy };
