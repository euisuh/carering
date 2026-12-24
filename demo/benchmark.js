const controls = document.getElementById('controls');
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const comparisonHeading = document.getElementById('second-seed-heading');
const replay = document.getElementById('replay');
const replayPerson = document.getElementById('replay-person');
const replayEvents = document.getElementById('replay-events');
const download = document.getElementById('download');
const percentage = value => value === null ? '—' : (100 * value).toFixed(1) + '%';
let worker;
let request = 0;

async function renderBenchmark() {
  const form = new FormData(controls);
  const fields = form.getAll('fields');
  document.getElementById('policy-error').hidden = fields.length > 0;
  if (!fields.length) return;
  const current = ++request;
  const number = name => Number(form.get(name));
  const [seed, persons, days] = ['seed', 'persons', 'days'].map(number);
  const secondSeed = document.getElementById('second-seed').checked;
  const thresholds = { floorScale: number('floorScale'), madMultiplier: number('madMultiplier') };
  const policy = { refractoryDays: number('refractoryDays'), fields,
    quietStart: form.get('quietStart'), quietEnd: form.get('quietEnd') };
  const labels = ['Default', 'Tuned', 'Family policy', ...benchmark.comparisonDetectors];
  worker?.terminate();
  download.disabled = true;
  replay.hidden = true;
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
        const cells = [labels[index], percentage(result.precision), percentage(result.recall), percentage(result.watchRecall),
          result.missedEvents, result.falseAlerts,
          result.repeatAlerts, result.totalAlerts, result.alertsPerDetectedEvent?.toFixed(2) ?? '—',
          result.meanDelayDays?.toFixed(2) ?? '—', result.eventsInAbstention + ' / ' + result.expectedAbstentions];
        const validation = comparisons.get(name)?.[index];
        if (validation) cells.push(percentage(validation.precision) + ' / ' + percentage(validation.recall));
        for (const value of cells) row.insertCell().textContent = value;
      });
    }
    summary.textContent = 'Seed ' + seed + ' · ' + persons + ' people · ' + days + ' days per person'
      + (secondSeed ? ' · Second seed ' + ((seed + 1) >>> 0) : '');
    replayPerson.replaceChildren(...Array.from({ length: persons }, (_, index) =>
      new Option('Person ' + (index + 1), index + 1)));
    function showReplay() {
      if (!replay.open || replay.hidden) return;
      const series = benchmark.generateStudy(seed, Number(replayPerson.value), days).at(-1);
      const { alerts, missed } = benchmark.replayPolicy(series, thresholds, policy);
      const names = { score: 'Emotion score', lat: 'Response latency', wpm: 'Speech rate', pau: 'Pauses' };
      const items = [
        ...alerts.map(signal => 'Alert · ' + signal.id.replace('T', ' ')
          + (signal.deliverAt === signal.id ? '' : ' → ' + signal.deliverAt.replace('T', ' '))
          + ' · ' + signal.metrics.filter(metric => metric.notify).map(metric => names[metric.field]).join(', ')),
        ...missed.map(event => 'Missed · ' + event.start + (event.end === event.start ? '' : ' to ' + event.end)
          + ' · ' + names[event.field]),
      ];
      replayEvents.replaceChildren(...(items.length ? items : ['No alerts or missed alert events.']).map(item => {
        const entry = document.createElement('li');
        entry.textContent = item;
        return entry;
      }));
    }
    replayPerson.onchange = replay.ontoggle = showReplay;
    replay.hidden = false;
    showReplay();
    download.disabled = false;
    download.onclick = () => {
      const dataset = benchmark.exportStudy(seed, persons, days, undefined, thresholds, policy, secondSeed);
      const url = URL.createObjectURL(new Blob([JSON.stringify(dataset)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'carering-study-' + seed + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }

  function fail(message) {
    if (current === request) summary.textContent = message ? 'Benchmark failed: ' + message : 'Benchmark failed. Run it again to retry.';
  }

  try {
    if (location.protocol !== 'file:') {
      const active = worker = new Worker('benchmark-worker.js');
      active.onmessage = ({ data }) => {
        active.terminate();
        try {
          if (data.error) return fail(data.error);
          if (current === request) display(data);
        } catch (e) {
          fail(e.message);
        }
      };
      active.onerror = () => {
        active.terminate();
        fail();
      };
      active.postMessage({ seed, persons, days, thresholds, policy, secondSeed });
      return;
    }

    // Local file URLs cannot load the worker. Yield between scenarios.
    const runs = [[], []];
    for (const [index, sourceSeed] of (secondSeed ? [seed, (seed + 1) >>> 0] : [seed]).entries()) {
      const dataset = benchmark.generateStudy(sourceSeed, persons, days);
      for (const entry of benchmark.studyResults(dataset, thresholds, policy)) {
        runs[index].push(entry);
        await new Promise(resolve => setTimeout(resolve, 0));
        if (current !== request) return;
      }
    }
    display({ primary: runs[0], secondary: runs[1] });
  } catch (e) {
    fail(e.message);
  }
}

controls.addEventListener('submit', event => {
  event.preventDefault();
  renderBenchmark();
});
document.getElementById('second-seed').addEventListener('change', () => controls.requestSubmit());
renderBenchmark();
