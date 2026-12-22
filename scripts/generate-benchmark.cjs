const { parseArgs } = require('node:util');
const { generateBenchmark, generateStudy, evaluateStudy } = require('../demo/benchmark-data.js');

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
    console.log('person,scenario,date,score,lat,wpm,pau,event_field,expect_abstain');
    for (const { id, scenario, calls, events } of dataset) {
      for (const { date, score, lat, wpm, pau } of calls) {
        const event = events.find(({ start, end }) => start <= date && date <= end);
        console.log([id, scenario, date, score, lat, wpm, pau, event?.field ?? '', event?.expectAbstain ?? ''].join(','));
      }
    }
  } else {
    console.log(JSON.stringify(dataset, null, 2));
  }
}

module.exports = { generateBenchmark, generateStudy, evaluateStudy };
