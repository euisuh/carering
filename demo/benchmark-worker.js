importScripts('call-data.js', 'benchmark-data.js');

self.onmessage = ({ data: { seed, persons, days, thresholds, policy, secondSeed } }) => {
  const run = sourceSeed => [...benchmark.studyResults(benchmark.generateStudy(sourceSeed, persons, days), thresholds, policy)];
  try {
    self.postMessage({ primary: run(seed), secondary: secondSeed ? run((seed + 1) >>> 0) : [] });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
