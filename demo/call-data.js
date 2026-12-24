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

function callId({ date, time }) {
  return time ? date + 'T' + time : date;
}

const callLabel = call => [call.date, call.time].filter(Boolean).join(' ');

for (const call of CALL_HISTORY) call.id = callId(call);

const DEMO_DATE = '2026-04-16';
const DEFAULT_REFRACTORY_DAYS = 3;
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
  return calls.filter(call => validCall(call) && call.date >= start && call.date <= end)
    .sort((a, b) => callId(a).localeCompare(callId(b)));
}

function periodStart(period, today = DEMO_DATE) {
  const mondayOffset = (new Date(today).getUTCDay() + 6) % 7;
  const days = { week: mondayOffset, month: 29, quarter: 89 };
  return daysBefore(today, days[period]);
}

function periodCalls(period, calls = CALL_HISTORY, today = DEMO_DATE) {
  return callsBetween(calls, periodStart(period, today), today);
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

function validCall(call) {
  if (!call || typeof call.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(call.date)) return false;
  const timestamp = Date.parse(call.date);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === call.date
    && (call.time == null || (typeof call.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(call.time)));
}

function validValue(value, field) {
  return Number.isFinite(value) && value >= 0
    && (field !== 'score' || value <= 100)
    && (field !== 'pau' || Number.isInteger(value));
}

function metricValues(calls, field) {
  return calls.filter(call => validCall(call) && validValue(call[field], field)).map(call => call[field]);
}

function trendSignals(calls, { floorScale = 1, madMultiplier = 3, refractoryDays = DEFAULT_REFRACTORY_DAYS,
  fields = Object.keys(TREND_RULES), quietStart = '', quietEnd = '' } = {}) {
  const positive = value => Number.isFinite(value) && value > 0;
  if (!positive(floorScale) || !positive(madMultiplier)) throw new RangeError('floorScale and madMultiplier must be positive numbers.');
  if (!Number.isInteger(refractoryDays) || refractoryDays < 0) throw new RangeError('refractoryDays must be a non-negative integer.');
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  for (const time of [quietStart, quietEnd]) {
    if (time !== '' && !(typeof time === 'string' && clock.test(time))) throw new RangeError('Quiet hours must be HH:MM.');
  }
  if ((quietStart === '') !== (quietEnd === '')) throw new RangeError('Set both quiet-hour times or neither.');
  const rules = Object.entries(TREND_RULES).filter(([field]) => fields.includes(field));
  if (!rules.length) throw new RangeError('Select at least one metric.');
  const ordered = calls.filter(validCall).sort((a, b) => callId(a).localeCompare(callId(b)));
  const counts = new Map();
  const timedDates = new Set();
  for (const call of ordered) {
    const id = callId(call);
    counts.set(id, (counts.get(id) ?? 0) + 1);
    if (call.time) timedDates.add(call.date);
  }
  const ambiguous = call => counts.get(callId(call)) > 1 || (!call.time && timedDates.has(call.date));
  const lastAlert = new Map();
  const recent = Object.fromEntries(rules.map(([field]) => [field, []]));
  const reference = Object.fromEntries(rules.map(([field]) => [field, []]));
  function remember(windows, call) {
    for (const [field] of rules) {
      if (!validValue(call[field], field)) continue;
      const window = windows[field];
      window.push(call);
      if (window.length > 7) window.shift();
    }
  }

  let referenceIndex = 0;
  return ordered.map(call => {
    const id = callId(call);
    if (ambiguous(call)) return { id, date: call.date, metrics: [], severity: 'insufficient',
      notify: false, deliverAt: null, status: '기록 부족' };
    const cutoff = daysBefore(call.date, 14);
    const referenceCutoff = daysBefore(call.date, 42);
    while (referenceIndex < ordered.length && ordered[referenceIndex].date < cutoff) {
      const previous = ordered[referenceIndex++];
      if (!ambiguous(previous)) remember(reference, previous);
    }

    const inQuietHours = call.time && quietStart && quietEnd && quietStart !== quietEnd
      && (quietStart < quietEnd ? call.time >= quietStart && call.time < quietEnd
        : call.time >= quietStart || call.time < quietEnd);
    const deliveryDate = inQuietHours && quietStart > quietEnd && call.time >= quietStart
      ? daysBefore(call.date, -1) : call.date;
    const deliveryTime = inQuietHours ? quietEnd : call.time;
    const scheduled = callId({ date: deliveryDate, time: deliveryTime });
    const alertCutoff = daysBefore(deliveryDate, refractoryDays);
    const metrics = rules.flatMap(([field, { floor, direction }]) => {
      const value = call[field];
      if (!validValue(value, field)) return [];
      const prior = recent[field].filter(record => record.date >= cutoff).map(record => record[field]);
      if (prior.length < 5) return [];
      const baseline = median(prior);
      const mad = median(prior.map(record => Math.abs(record - baseline)));
      const threshold = Number(Math.max(floor * floorScale, madMultiplier * mad).toFixed(10));
      const change = Number((direction * (value - baseline)).toFixed(10));
      const flagged = change >= threshold;
      const near = change >= Number((threshold * 2 / 3).toFixed(10));
      const notify = flagged && (refractoryDays === 0 || !(lastAlert.get(field) > alertCutoff));
      if (notify) lastAlert.set(field, deliveryDate);
      const evidence = { field, value, baseline, threshold, flagged, near, notify };
      if (flagged || near) return [evidence];

      const older = reference[field].filter(record => record.date >= referenceCutoff).map(record => record[field]);
      const referenceBaseline = older.length >= 5 ? median(older) : baseline;
      const drift = Number((direction * (value - referenceBaseline)).toFixed(10));
      if (older.length >= 5 && drift >= Number((floor * floorScale).toFixed(10))) {
        return [{ ...evidence, near: true, referenceBaseline }];
      }
      return [evidence];
    });
    remember(recent, call);
    const severity = metrics.some(metric => metric.flagged) ? 'flagged'
      : metrics.some(metric => metric.near) ? 'near' : metrics.length ? 'normal' : 'insufficient';
    const status = { flagged: '주의', near: '관심', normal: '정상', insufficient: '기록 부족' }[severity];
    const notify = metrics.some(metric => metric.notify);
    return { id, date: call.date, metrics, severity, notify, deliverAt: notify ? scheduled : null, status };
  });
}

function trendDips(calls, { includeMetrics = false, ...thresholds } = {}) {
  return trendSignals(calls, thresholds).filter(({ status }) => status === '주의').map(({ date, metrics }) => {
    const score = metrics.find(metric => metric.field === 'score');
    const flag = { date, score: score?.value, baseline: score?.baseline };
    return includeMetrics ? { ...flag, metrics: metrics.filter(metric => metric.flagged) } : flag;
  });
}

const demoStatuses = new Map(trendSignals(CALL_HISTORY).map(({ id, status }) => [id, status]));
for (const call of CALL_HISTORY) call.status = demoStatuses.get(call.id) ?? '기록 부족';

function trendDescription(calls, history = CALL_HISTORY) {
  if (!calls.length) return '표시할 통화 기록이 없습니다.';
  const ids = new Set(calls.filter(validCall).map(callId));
  const signals = trendSignals(history).filter(signal => ids.has(signal.id));
  const insufficient = '개인 기준선을 계산할 통화 기록이 부족합니다.';
  if (!signals.some(signal => signal.metrics.length)) return insufficient;
  const dateCounts = new Map();
  for (const call of history) dateCounts.set(call?.date, (dateCounts.get(call?.date) ?? 0) + 1);
  const findings = signals.filter(signal => ['주의', '관심'].includes(signal.status)).map(({ id, date, status, metrics }) => {
    const labels = metrics.filter(metric => status === '주의' ? metric.flagged : metric.near)
      .map(({ field, value, baseline, referenceBaseline }) => {
        const { label, unit } = Object.values(METRICS).find(metric => metric.field === field);
        return label + ' ' + value + unit + ' (기준선 ' + (referenceBaseline ?? baseline) + unit + ')';
      });
    const label = dateCounts.get(date) > 1
      ? id.slice(5).replace('T', ' ') : date.slice(5);
    return label + ' ' + status + ' · ' + labels.join(', ');
  });
  const description = findings.length ? findings.join(' / ') + '.'
    : '분석 가능한 통화에서 기준선을 벗어나거나 변화 기준에 가까운 지표는 없었습니다.';
  const missing = signals.filter(signal => signal.status === '기록 부족').length;
  return missing ? description + ' 기록 부족 ' + missing + '건.' : description;
}

function callsOnDate(date, calls = CALL_HISTORY) {
  return calls.filter(call => call.date === date);
}

// An exact id must be unique; a bare date resolves to that day's latest call.
function findCall(id) {
  const exact = CALL_HISTORY.filter(call => call.id === id);
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  return callsOnDate(id).sort((a, b) => a.id.localeCompare(b.id)).at(-1);
}

// Metrics that caused a call's badge, with value, baseline and threshold.
function callExplanation(call, history = CALL_HISTORY) {
  const signal = trendSignals(history).find(item => item.id === callId(call));
  if (!signal) return [];
  return signal.metrics.filter(metric => metric.flagged || metric.near).map(metric => {
    const { label, unit } = Object.values(METRICS).find(item => item.field === metric.field);
    const baseline = metric.referenceBaseline ?? metric.baseline;
    return { ...metric, label, unit, text: label + ' ' + metric.value + unit + ' (기준선 ' + baseline + unit + ')'
      + (metric.threshold == null || metric.referenceBaseline != null ? '' : ', 기준 ' + metric.threshold + unit + ' 이상 변화') };
  });
}

function reportSummary(calls, weekly) {
  const peak = weekly && calls.filter(call => validValue(call.score, 'score'))
    .reduce((best, call) => !best || call.score > best.score ? call : best, null);
  return (peak ? '최고 감정 점수 ' + peak.score + '점 (' + peak.date + '). ' : '')
    + trendDescription(calls) + ' 일상 안부 확인을 위한 참고 정보입니다.';
}

if (typeof module !== 'undefined') {
  module.exports = { CALL_HISTORY, DEMO_DATE, DEFAULT_REFRACTORY_DAYS, METRICS, TREND_RULES, periodStart, validValue,
    callsOnDate, callExplanation, reportSummary, daysBefore, callsBetween, validCall, callId, callLabel,
    periodCalls, previousPeriodCalls, metricValues, summarize, trendDips, trendSignals, trendDescription, findCall };
}
