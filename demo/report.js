const chartGrid = document.getElementById('report-charts');
const weekly = chartGrid.classList.contains('charts-grid');
const length = weekly ? 7 : 30;
const start = daysBefore(DEMO_DATE, length - 1);
const reportCalls = callsBetween(CALL_HISTORY, start, DEMO_DATE);
const previousCalls = callsBetween(CALL_HISTORY, daysBefore(start, length), daysBefore(start, 1));
document.getElementById('report-title').textContent = start + ' ~ ' + DEMO_DATE;
document.getElementById('report-count').textContent = '통화 기록 ' + reportCalls.length + '건';

for (const [key, metric] of Object.entries(METRICS)) {
  const { average, delta } = summarize(reportCalls.map(call => call[metric.field]),
    previousCalls.map(call => call[metric.field]));
  const change = delta === null ? '이전 기간 기록 부족'
    : '이전 기간 평균 대비 ' + (delta > 0 ? '+' : '') + delta.toFixed(1) + metric.unit;
  const card = document.createElement('div');
  card.className = weekly ? 'chart-card' : 'mini-chart';
  card.innerHTML = `<div>${metric.label}</div>
    <div style="font-size:12px;color:var(--muted)">평균 ${average === null ? '—' : average.toFixed(1) + metric.unit}</div>
    <svg id="report-${key}" height="90" style="width:100%;display:block"></svg>
    <div id="report-${key}-labels" style="font-size:10px;color:var(--muted)"></div>
    <div style="font-size:12px;color:var(--muted)">${change}</div>`;
  chartGrid.append(card);
  renderChart('report-' + key, 'report-' + key + '-labels', reportCalls,
    { ...metric, grid: 'var(--border)' });
}

const peak = weekly && reportCalls.reduce((best, call) => !best || call.score > best.score ? call : best, null);
document.getElementById('report-summary').textContent =
  (peak ? '최고 감정 점수 ' + peak.score + '점 (' + peak.date + '). ' : '')
  + trendDescription(reportCalls) + ' 일상 안부 확인을 위한 참고 정보입니다.';
