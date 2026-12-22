const dashboardCalls = callsBetween(CALL_HISTORY, '0000', DEMO_DATE);
const latestCall = dashboardCalls.at(-1);
const monthCalls = periodCalls('month');
const weekCalls = periodCalls('week');
document.getElementById('dashboard-latest').textContent = latestCall
  ? latestCall.date + ' ' + latestCall.time + ' · ' + latestCall.dur : '기록 없음';
const badgeTones = { 정상: 'ok', 관심: 'watch', 주의: 'alert' };
const dashboardStatus = document.getElementById('dashboard-status');
dashboardStatus.textContent = latestCall?.status ?? '기록 없음';
if (badgeTones[latestCall?.status]) dashboardStatus.classList.add(badgeTones[latestCall.status]);
document.getElementById('dashboard-count').textContent = monthCalls.length + '건';
for (const { field, unit } of [METRICS.latency, METRICS.speech, METRICS.emotional]) {
  const { average } = summarize(weekCalls.map(call => call[field]));
  document.getElementById('dashboard-' + field).textContent = average === null ? '—' : average.toFixed(1) + unit;
}
renderChart('dashboard-chart', 'dashboard-labels',
  callsBetween(CALL_HISTORY, daysBefore(DEMO_DATE, 13), DEMO_DATE),
  { ...METRICS.emotional, label: '감정 점수 최근 14일', grid: 'var(--border)' });

const recentCalls = document.getElementById('dashboard-recent');
for (const call of dashboardCalls.slice(-5).reverse()) {
  const row = document.createElement('div');
  row.className = 'call-row';
  const tone = badgeTones[call.status] ?? '';
  for (const [className, value] of [['call-date', call.date + ' ' + call.time],
    ['call-dur', call.dur], ['call-score', call.score], ['call-status ' + tone, call.status]]) {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = value;
    row.append(span);
  }
  recentCalls.append(row);
}
if (!dashboardCalls.length) recentCalls.textContent = '표시할 통화 기록이 없습니다.';
