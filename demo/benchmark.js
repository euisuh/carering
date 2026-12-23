const controls = document.getElementById('controls');
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const comparisonHeading = document.getElementById('second-seed-heading');
const download = document.getElementById('download');
const percentage = value => value === null ? '—' : (100 * value).toFixed(1) + '%';
let worker;
let request = 0;

async function renderBenchmark() {
  const current = ++request;
  const { seed, persons, days, floorScale, madMultiplier } = Object.fromEntries(
    [...new FormData(controls)].map(([name, value]) => [name, Number(value)]));
  const secondSeed = document.getElementById('second-seed').checked;
  const thresholds = { floorScale, madMultiplier };
  const labels = ['Default', 'Tuned', ...benchmark.comparisonDetectors];
  worker?.terminate();
  download.disabled = true;
  results.replaceChildren();
  comparisonHeading.hidden = true;
  summary.textContent = 'Running benchmark…';

  function display({ primary, secondary }) {
    const comparisons = new Map(secondary);
    const overall = primary.pop();
    comparisonHeading.hidden = !secondSeed;
    for (const [name, group] of [overall, ...primary]) {
      group.forEach((result, index) => {
        const row = results.insertRow();
        const heading = document.createElement('th');
        heading.scope = 'row';
        heading.textContent = name;
        row.append(heading);
        const cells = [labels[index], percentage(result.precision), percentage(result.recall), result.falseAlerts,
          result.repeatAlerts, result.totalAlerts, result.alertsPerDetectedEvent?.toFixed(2) ?? '—',
          result.meanDelayDays?.toFixed(2) ?? '—', result.eventsInAbstention + ' / ' + result.expectedAbstentions];
        const validation = comparisons.get(name)?.[index];
        if (validation) cells.push(percentage(validation.precision) + ' / ' + percentage(validation.recall));
        for (const value of cells) row.insertCell().textContent = value;
      });
    }
    summary.textContent = 'Seed ' + seed + ' · ' + persons + ' people · ' + days + ' days per person'
      + (secondSeed ? ' · Second seed ' + ((seed + 1) >>> 0) : '');
    download.disabled = false;
    download.onclick = () => {
      const dataset = benchmark.exportStudy(seed, persons, days);
      const url = URL.createObjectURL(new Blob([JSON.stringify(dataset)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'carering-study-' + seed + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }

  if (location.protocol !== 'file:') {
    worker = new Worker('benchmark-worker.js');
    worker.onmessage = ({ data }) => {
      if (current !== request) return;
      worker.terminate();
      display(data);
    };
    worker.onerror = () => {
      if (current === request) summary.textContent = 'Benchmark failed. Run it again to retry.';
    };
    worker.postMessage({ seed, persons, days, thresholds, secondSeed });
    return;
  }

  // Local file URLs cannot load the worker. Yield between scenarios.
  const runs = [[], []];
  for (const [index, sourceSeed] of (secondSeed ? [seed, (seed + 1) >>> 0] : [seed]).entries()) {
    const dataset = benchmark.generateStudy(sourceSeed, persons, days);
    for (const entry of benchmark.studyResults(dataset, thresholds)) {
      runs[index].push(entry);
      await new Promise(resolve => setTimeout(resolve, 0));
      if (current !== request) return;
    }
  }
  display({ primary: runs[0], secondary: runs[1] });
}

controls.addEventListener('submit', event => {
  event.preventDefault();
  renderBenchmark();
});
document.getElementById('second-seed').addEventListener('change', () => controls.requestSubmit());
renderBenchmark();
