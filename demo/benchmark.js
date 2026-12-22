const controls = document.getElementById('controls');
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const percentage = value => value === null ? '—' : (100 * value).toFixed(1) + '%';

function renderBenchmark() {
  const { seed, persons, days, floorScale, madMultiplier } = Object.fromEntries(
    [...new FormData(controls)].map(([name, value]) => [name, Number(value)]));
  const dataset = benchmark.generateStudy(seed, persons, days);
  const heldOutSeed = (seed + 1) >>> 0;
  const heldOut = benchmark.generateStudy(heldOutSeed, persons, days);
  const scenarios = new Map();
  for (const series of dataset) {
    if (!scenarios.has(series.scenario)) scenarios.set(series.scenario, []);
    scenarios.get(series.scenario).push(series);
  }

  results.replaceChildren();
  for (const [name, group] of [['All scenarios', dataset], ...scenarios]) {
    const heldOutGroup = name === 'All scenarios' ? heldOut : heldOut.filter(series => series.scenario === name);
    const comparisons = [['Default'], ['Tuned', { floorScale, madMultiplier }],
      ...benchmark.comparisonDetectors.map(detector => [detector, undefined, detector])];
    for (const [label, thresholds, detector] of comparisons) {
      const result = benchmark.evaluateStudy(group, thresholds, detector);
      const validation = benchmark.evaluateStudy(heldOutGroup, thresholds, detector);
      const row = results.insertRow();
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = name;
      row.append(heading);
      for (const value of [label, percentage(result.precision), percentage(result.recall), result.falseAlerts,
        result.repeatAlerts, result.totalAlerts, result.meanDelayDays?.toFixed(2) ?? '—',
        result.eventsInAbstention + ' / ' + result.expectedAbstentions,
        percentage(validation.precision) + ' / ' + percentage(validation.recall)]) {
        row.insertCell().textContent = value;
      }
    }
  }
  summary.textContent = 'Seed ' + seed + ' · Held-out seed ' + heldOutSeed + ' · ' + persons + ' people · ' + days + ' days per person';
}

controls.addEventListener('submit', event => {
  event.preventDefault();
  renderBenchmark();
});
renderBenchmark();
