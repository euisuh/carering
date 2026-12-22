const CALL_HISTORY = [
  { date:'2026-04-16', time:'10:24', dur:'8m 42s', score:78, lat:1.8, wpm:112, pau:5, status:'정상', note:'' },
  { date:'2026-04-15', time:'10:31', dur:'7m 15s', score:76, lat:1.9, wpm:110, pau:5, status:'정상', note:'' },
  { date:'2026-04-14', time:'10:18', dur:'9m 03s', score:71, lat:2.1, wpm:107, pau:7, status:'관심', note:'입맛 없다고 하심' },
  { date:'2026-04-13', time:'10:24', dur:'8m 42s', score:81, lat:1.7, wpm:116, pau:4, status:'정상', note:'뜨개질 완성 언급' },
  { date:'2026-04-12', time:'10:08', dur:'6m 55s', score:74, lat:1.9, wpm:109, pau:5, status:'정상', note:'' },
  { date:'2026-04-11', time:'10:22', dur:'10m 12s', score:79, lat:1.8, wpm:113, pau:5, status:'정상', note:'' },
  { date:'2026-04-10', time:'10:35', dur:'7m 48s', score:77, lat:2.0, wpm:111, pau:6, status:'정상', note:'' },
  { date:'2026-04-09', time:'10:15', dur:'8m 20s', score:75, lat:1.9, wpm:110, pau:5, status:'정상', note:'' },
  { date:'2026-04-08', time:'10:28', dur:'9m 05s', score:73, lat:2.1, wpm:108, pau:7, status:'관심', note:'피곤하다 언급' },
  { date:'2026-04-07', time:'10:19', dur:'7m 33s', score:80, lat:1.7, wpm:114, pau:4, status:'정상', note:'' },
  { date:'2026-04-06', time:'10:41', dur:'11m 02s', score:82, lat:1.6, wpm:116, pau:4, status:'정상', note:'손녀 이야기로 활기참' },
  { date:'2026-04-05', time:'10:24', dur:'8m 14s', score:76, lat:2.0, wpm:111, pau:5, status:'정상', note:'' },
  { date:'2026-04-04', time:'10:17', dur:'6m 42s', score:69, lat:2.4, wpm:104, pau:8, status:'주의', note:'응답 느림·무기력 관찰' },
  { date:'2026-04-03', time:'10:33', dur:'9m 21s', score:77, lat:1.9, wpm:112, pau:5, status:'정상', note:'' },
  { date:'2026-04-02', time:'10:28', dur:'8m 05s', score:75, lat:2.0, wpm:110, pau:6, status:'정상', note:'' },
  { date:'2026-04-01', time:'10:12', dur:'7m 55s', score:77, lat:2.4, wpm:106, pau:7, status:'정상', note:'' },
  { date:'2026-03-30', time:'10:29', dur:'8m 10s', score:76, lat:2.3, wpm:108, pau:7, status:'정상', note:'' },
  { date:'2026-03-28', time:'10:21', dur:'8m 34s', score:78, lat:2.1, wpm:111, pau:6, status:'정상', note:'' },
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

function summarize(values) {
  // Compare the last observation with the first within the displayed period.
  const delta = values.length > 1 ? Number((values.at(-1) - values[0]).toFixed(1)) : null;
  return { average: mean(values), delta };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function trendDips(calls) {
  const ordered = calls.filter(call => Number.isFinite(call.score))
    .sort((a, b) => a.date.localeCompare(b.date));
  return ordered.flatMap((call, index) => {
    const prior = ordered.slice(Math.max(0, index - 7), index).map(record => record.score);
    if (prior.length < 5) return [];
    const baseline = median(prior);
    const mad = median(prior.map(score => Math.abs(score - baseline)));
    return baseline - call.score >= Math.max(6, 3 * mad)
      ? [{ date: call.date, score: call.score, baseline }]
      : [];
  });
}

function findCall(date) {
  return CALL_HISTORY.find(call => call.date === date);
}

if (typeof module !== 'undefined') {
  module.exports = { CALL_HISTORY, DEMO_DATE, METRICS, daysBefore, callsBetween,
    periodCalls, summarize, trendDips, findCall };
}
