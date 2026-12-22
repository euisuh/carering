const CALL_HISTORY = [
  { date:'2026-04-16', time:'10:24', dur:'8m 42s', score:78, lat:1.8, wpm:112, pau:5, note:'' },
  { date:'2026-04-15', time:'10:31', dur:'7m 15s', score:76, lat:1.9, wpm:110, pau:5, note:'' },
  { date:'2026-04-14', time:'10:18', dur:'9m 03s', score:71, lat:2.1, wpm:107, pau:7, note:'입맛 없다고 하심' },
  { date:'2026-04-13', time:'10:24', dur:'8m 42s', score:81, lat:1.7, wpm:116, pau:4, note:'뜨개질 완성 언급' },
  { date:'2026-04-12', time:'10:08', dur:'6m 55s', score:74, lat:1.9, wpm:109, pau:5, note:'' },
  { date:'2026-04-11', time:'10:22', dur:'10m 12s', score:79, lat:1.8, wpm:113, pau:5, note:'' },
  { date:'2026-04-10', time:'10:35', dur:'7m 48s', score:77, lat:2.0, wpm:111, pau:6, note:'' },
  { date:'2026-04-09', time:'10:15', dur:'8m 20s', score:75, lat:1.9, wpm:110, pau:5, note:'' },
  { date:'2026-04-08', time:'10:28', dur:'9m 05s', score:73, lat:2.1, wpm:108, pau:7, note:'피곤하다 언급' },
  { date:'2026-04-07', time:'10:19', dur:'7m 33s', score:80, lat:1.7, wpm:114, pau:4, note:'' },
  { date:'2026-04-06', time:'10:41', dur:'11m 02s', score:82, lat:1.6, wpm:116, pau:4, note:'손녀 이야기로 활기참' },
  { date:'2026-04-05', time:'10:24', dur:'8m 14s', score:76, lat:2.0, wpm:111, pau:5, note:'' },
  { date:'2026-04-04', time:'10:17', dur:'6m 42s', score:69, lat:2.4, wpm:104, pau:8, note:'응답 느림·무기력 관찰' },
  { date:'2026-04-03', time:'10:33', dur:'9m 21s', score:77, lat:1.9, wpm:112, pau:5, note:'' },
  { date:'2026-04-02', time:'10:28', dur:'8m 05s', score:75, lat:2.0, wpm:110, pau:6, note:'' },
  { date:'2026-04-01', time:'10:12', dur:'7m 55s', score:77, lat:2.4, wpm:106, pau:7, note:'' },
  { date:'2026-03-30', time:'10:29', dur:'8m 10s', score:76, lat:2.3, wpm:108, pau:7, note:'' },
  { date:'2026-03-28', time:'10:21', dur:'8m 34s', score:78, lat:2.1, wpm:111, pau:6, note:'' },
];

const DEMO_DATE = '2026-04-16';
const PERIODS = { week: '이번 주', month: '최근 30일', quarter: '최근 90일' };
const METRICS = {
  emotional: { field: 'score', label: '감정 점수', unit: '점', color: '#2563eb', min: 60, max: 90 },
  latency: { field: 'lat', label: '응답 지연', unit: '초', color: '#0891b2' },
  speech: { field: 'wpm', label: '발화 속도', unit: ' WPM', color: '#7c3aed' },
  pauses: { field: 'pau', label: '침묵 빈도', unit: '회', color: '#d97706', min: 0 },
};

function daysBefore(date, days) {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() - days);
  return day.toISOString().slice(0, 10);
}

function callsBetween(calls, start, end) {
  return calls.filter(call => call.date >= start && call.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function periodCalls(period, calls = CALL_HISTORY, today = DEMO_DATE) {
  const mondayOffset = (new Date(today).getUTCDay() + 6) % 7;
  const days = { week: mondayOffset, month: 29, quarter: 89 };
  return callsBetween(calls, daysBefore(today, days[period]), today);
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function summarize(values, previous) {
  const valid = values.filter(Number.isFinite);
  const average = mean(valid);
  const baseline = previous ? mean(previous.filter(Number.isFinite)) : valid[0];
  const current = previous ? average : valid.length > 1 ? valid.at(-1) : null;
  const delta = current == null || baseline == null ? null : Number((current - baseline).toFixed(1));
  return { average, delta };
}

function previousPeriodCalls(period, calls = CALL_HISTORY, today = DEMO_DATE) {
  const days = period === 'week' ? (new Date(today).getUTCDay() + 6) % 7 + 1
    : period === 'month' ? 30 : 90;
  return periodCalls(period, calls, daysBefore(today, days));
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const TREND_RULES = {
  score: { floor: 6, direction: -1 },
  lat: { floor: 0.6, direction: 1 },
  wpm: { floor: 9, direction: -1 },
  pau: { floor: 3, direction: 1 },
};

function trendSignals(calls) {
  const counts = new Map();
  for (const { date } of calls) counts.set(date, (counts.get(date) ?? 0) + 1);
  const ordered = calls.filter(({ date }) => {
    if (counts.get(date) !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const timestamp = Date.parse(date);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
  }).sort((a, b) => a.date.localeCompare(b.date));

  const validValue = (value, field) => Number.isFinite(value) && value >= 0
    && (field !== 'score' || value <= 100);

  return ordered.map((call, index) => {
    const cutoff = daysBefore(call.date, 14);
    const metrics = Object.entries(TREND_RULES).flatMap(([field, { floor, direction }]) => {
      const value = call[field];
      if (!validValue(value, field)) return [];
      const prior = ordered.slice(Math.max(0, index - 14), index).filter(record => record.date >= cutoff
        && validValue(record[field], field)).slice(-7).map(record => record[field]);
      if (prior.length < 5) return [];
      const baseline = median(prior);
      const mad = median(prior.map(record => Math.abs(record - baseline)));
      const threshold = Number(Math.max(floor, 3 * mad).toFixed(10));
      const change = Number((direction * (value - baseline)).toFixed(10));
      return [{ field, value, baseline, flagged: change >= threshold, near: change >= threshold * 2 / 3 }];
    });
    const status = metrics.some(metric => metric.flagged) ? '주의'
      : metrics.some(metric => metric.near) ? '관심' : '정상';
    return { date: call.date, metrics, status };
  });
}

function trendDips(calls, { includeMetrics = false } = {}) {
  return trendSignals(calls).filter(({ status }) => status === '주의').map(({ date, metrics }) => {
    const score = metrics.find(metric => metric.field === 'score');
    const flag = { date, score: score?.value, baseline: score?.baseline };
    return includeMetrics ? { ...flag, metrics: metrics.filter(metric => metric.flagged) } : flag;
  });
}

for (const { date, status } of trendSignals(CALL_HISTORY)) findCall(date).status = status;

function trendDescription(calls) {
  if (!calls.length) return '표시할 통화 기록이 없습니다.';
  const dates = new Set(calls.map(call => call.date));
  const signals = trendSignals(CALL_HISTORY).filter(signal => dates.has(signal.date));
  if (!signals.some(signal => signal.metrics.length)) return '개인 기준선을 계산할 통화 기록이 부족합니다.';
  const findings = signals.filter(signal => signal.status !== '정상').map(({ date, status, metrics }) => {
    const labels = metrics.filter(metric => status === '주의' ? metric.flagged : metric.near)
      .map(({ field, value, baseline }) => {
        const { label, unit } = Object.values(METRICS).find(metric => metric.field === field);
        return label + ' ' + value + unit + ' (기준선 ' + baseline + unit + ')';
      });
    return date.slice(5) + ' ' + status + ' · ' + labels.join(', ');
  });
  return findings.length ? findings.join(' / ') + '.'
    : '이 기간에 기준선을 벗어나거나 변화 기준에 가까운 지표는 없었습니다.';
}

function findCall(date) {
  return CALL_HISTORY.find(call => call.date === date);
}

if (typeof module !== 'undefined') {
  module.exports = { CALL_HISTORY, DEMO_DATE, METRICS, daysBefore, callsBetween,
    periodCalls, previousPeriodCalls, summarize, trendDips, trendSignals, findCall };
}
