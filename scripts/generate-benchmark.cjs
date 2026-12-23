const { parseArgs } = require('node:util');
const { generateBenchmark, generateStudy, evaluateStudy, exportStudy, comparisonDetectors } = require('../demo/benchmark-data.js');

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
  } });
  const [seed, persons, days] = [values.seed ?? 7, values.persons ?? 30, values.days ?? 60].map(Number);
  if (![seed, persons, days].every(Number.isSafeInteger) || seed < 0 || seed > 0xffffffff
    || persons < 1 || persons > 1000 || days < 40 || days > 365 || !['json', 'csv'].includes(values.format)) {
    throw new RangeError('Use seed 0–4294967295, 1–1000 persons, 40–365 days, and format json or csv.');
  }
  const study = values.dataset || values.study || values.results || values.compare || values.format === 'csv'
    || [values.seed, values.persons, values.days].some(value => value !== undefined);
  const dataset = study ? generateStudy(seed, persons, days) : generateBenchmark();
  if (values.compare) {
    const results = [['Median/MAD', evaluateStudy(dataset)], ...comparisonDetectors.map(detector =>
      [detector, evaluateStudy(dataset, undefined, detector)])];
    console.log(JSON.stringify(Object.fromEntries(results), null, 2));
  } else if (values.results) {
    console.log(JSON.stringify(evaluateStudy(dataset), null, 2));
  } else if (values.format === 'csv') {
    console.log('person,scenario,date,score,lat,wpm,pau,event_field,expect_abstain,expect');
    for (const { id, scenario, calls, events } of dataset) {
      for (const { date, score, lat, wpm, pau } of calls) {
        const event = events.find(({ start, end }) => start <= date && date <= end);
        console.log([id, scenario, date, score, lat, wpm, pau, event?.field ?? '', event?.expectAbstain ?? '', event?.expect ?? ''].join(','));
      }
    }
  } else {
    console.log(JSON.stringify(values.dataset ? exportStudy(seed, persons, days, dataset) : dataset, null, 2));
  }
}

module.exports = { generateBenchmark, generateStudy, evaluateStudy, exportStudy };
