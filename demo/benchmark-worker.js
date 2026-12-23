importScripts('call-data.js', 'benchmark-data.js');

self.onmessage = ({ data: { seed, persons, days, thresholds, secondSeed } }) => {
  const run = sourceSeed => [...benchmark.studyResults(benchmark.generateStudy(sourceSeed, persons, days), thresholds)];
  self.postMessage({ primary: run(seed), secondary: secondSeed ? run((seed + 1) >>> 0) : [] });
};
