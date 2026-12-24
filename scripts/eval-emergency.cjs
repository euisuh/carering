// Evaluate a Korean emergency classifier against data/emergency-ko-v1.jsonl.
// Usage: node scripts/eval-emergency.cjs [--classifier ./module.js] [--split heldout]
const fs = require('node:fs');
const path = require('node:path');
const LABELS = ['emergency', 'concern', 'benign'];

function loadDataset(file = path.join(__dirname, '../data/emergency-ko-v1.jsonl')) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
}

function predict(classify, text) {
  const r = classify(text);
  return r.emergency ? 'emergency' : r.concern ? 'concern' : 'benign';
}

// Returns confusion[actual][predicted], per-class precision/recall, and the misses.
function evaluate(rows, classify) {
  const confusion = Object.fromEntries(LABELS.map(a => [a, Object.fromEntries(LABELS.map(p => [p, 0]))]));
  const errors = [];
  for (const row of rows) {
    const got = predict(classify, row.text);
    confusion[row.label][got]++;
    if (got !== row.label) errors.push({ ...row, got });
  }
  const stats = {};
  for (const l of LABELS) {
    const tp = confusion[l][l];
    const predicted = LABELS.reduce((n, a) => n + confusion[a][l], 0);
    const actual = LABELS.reduce((n, p) => n + confusion[l][p], 0);
    stats[l] = { precision: predicted ? tp / predicted : 1, recall: actual ? tp / actual : 1 };
  }
  return { confusion, stats, errors, n: rows.length };
}

function main(argv) {
  const opt = name => { const i = argv.indexOf(name); return i < 0 ? undefined : argv[i + 1]; };
  const classify = require(path.resolve(opt('--classifier') || path.join(__dirname, '../demo/emergency.js'))).classifyEmergency;
  const rows = loadDataset();
  const only = opt('--split');
  for (const split of only ? [only] : ['tuning', 'heldout', 'adversarial']) {
    const r = evaluate(rows.filter(x => x.split === split), classify);
    console.log(`\n${split} (n=${r.n})`);
    console.log('actual\\predicted ' + LABELS.join('\t'));
    for (const a of LABELS) console.log(a.padEnd(16) + ' ' + LABELS.map(p => r.confusion[a][p]).join('\t'));
    for (const l of LABELS) console.log(`${l}: precision ${r.stats[l].precision.toFixed(2)} recall ${r.stats[l].recall.toFixed(2)}`);
    for (const e of r.errors) console.log(`  miss [${e.case}] ${e.text} -> ${e.got} (want ${e.label})`);
  }
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { loadDataset, evaluate, predict };
