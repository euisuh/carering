const { daysBefore } = require('../demo/call-data.js');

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

if (require.main === module) {
  process.stdout.write(JSON.stringify(generateBenchmark(), null, 2) + '\n');
}

module.exports = { generateBenchmark };
