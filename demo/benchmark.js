const controls = document.getElementById('controls');
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const percentage = value => value === null ? '—' : (100 * value).toFixed(1) + '%';

function renderBenchmark() {
  const { seed, persons, days, floorScale, madMultiplier } = Object.fromEntries(
    [...new FormData(controls)].map(([name, value]) => [name, Number(value)]));
  const dataset = benchmark.generateStudy(seed, persons, days);
  const scenarios = new Map();
  for (const series of dataset) {
    if (!scenarios.has(series.scenario)) scenarios.set(series.scenario, []);
    scenarios.get(series.scenario).push(series);
  }

  results.replaceChildren();
  for (const [name, group] of [['All scenarios', dataset], ...scenarios]) {
    for (const [label, thresholds] of [['Default', undefined], ['Tuned', { floorScale, madMultiplier }]]) {
      const result = benchmark.evaluateStudy(group, thresholds);
      const row = results.insertRow();
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = name;
      row.append(heading);
      for (const value of [label, percentage(result.precision), percentage(result.recall), result.falseAlerts,
        result.eventsInAbstention + ' / ' + result.expectedAbstentions]) {
        row.insertCell().textContent = value;
      }
    }
  }
  summary.textContent = 'Seed ' + seed + ' · ' + persons + ' people · ' + days + ' days per person';
}

controls.addEventListener('submit', event => {
  event.preventDefault();
  renderBenchmark();
});
renderBenchmark();
