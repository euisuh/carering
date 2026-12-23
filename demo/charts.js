function renderChart(svgId, labelsId, calls, opts) {
  const svg = document.getElementById(svgId);
  const points = calls.filter(call => validCall(call) && validValue(call[opts.field], opts.field));
  const values = points.map(call => call[opts.field]);
  const { average } = summarize(values);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', average === null ? opts.label + ', 기록 없음'
    : opts.label + ', 평균 ' + average.toFixed(1));
  const labelsEl = document.getElementById(labelsId);
  labelsEl.replaceChildren();
  svg.replaceChildren();
  if (!values.length) {
    labelsEl.textContent = '표시할 통화 기록이 없습니다.';
    return;
  }
  const W = 500;
  const H = parseInt(svg.getAttribute('height')) || 110;
  const padLeft = 10, padRight = 10, padTop = 12, padBottom = 8;
  const cW = W - padLeft - padRight;
  const cH = H - padTop - padBottom;

  const color  = opts.color  || '#2563eb';
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const padding = (maximum - minimum) * 0.15;
  const minVal = Math.min(minimum, opts.min ?? minimum - padding);
  const maxVal = Math.max(maximum, opts.max ?? maximum + padding);
  const range  = maxVal - minVal || 1;

  const timestamps = points.map(call => Date.parse(call.date + 'T' + (call.time ?? '00:00') + 'Z'));
  const first = timestamps[0];
  const elapsed = timestamps.at(-1) - first || 1;
  const pts = values.map((v, i) => ({
    x: padLeft + ((timestamps[i] - first) / elapsed) * cW,
    y: padTop  + (1 - (v - minVal) / range) * cH
  }));

  // Smooth bezier path
  let line = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const t = 0.35;
    const cp1x = (pts[i-1].x + (pts[i].x - pts[i-1].x) * t).toFixed(1);
    const cp2x = (pts[i].x   - (pts[i].x - pts[i-1].x) * t).toFixed(1);
    line += ` C${cp1x},${pts[i-1].y.toFixed(1)} ${cp2x},${pts[i].y.toFixed(1)} ${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)}`;
  }
  const area = line + ` L${pts[pts.length-1].x.toFixed(1)},${H} L${pts[0].x.toFixed(1)},${H} Z`;

  const gradId = 'g' + svgId;
  const gridLines = [0.25, 0.5, 0.75].map(r =>
    `<line x1="${padLeft}" y1="${(padTop + r * cH).toFixed(1)}" x2="${W - padRight}" y2="${(padTop + r * cH).toFixed(1)}" stroke="${opts.grid ?? '#f0f1f3'}" stroke-width="1"/>`
  ).join('');

  const lastPt = pts[pts.length - 1];

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.innerHTML = `
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%"   stop-color="${color}" stop-opacity="0.12"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${gridLines}
    <path d="${area}" fill="url(#${gradId})"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="4" fill="${color}" stroke="white" stroke-width="2"/>
  `;

  labelsEl.style.position = 'relative';
  labelsEl.style.minHeight = '1.3em';
  let lastLabel = -Infinity;
  points.forEach(({ date, time }, index) => {
    const x = pts[index].x / W * 100;
    const last = index === points.length - 1;
    if (!last && (x - lastLabel < 17 || (pts.at(-1).x - pts[index].x) / W * 100 < 17)) return;
    const span = document.createElement('span');
    span.className = 'chart-x-label';
    span.style.position = 'absolute';
    span.style.left = x + '%';
    span.style.transform = index === 0 ? '' : last ? 'translateX(-100%)' : 'translateX(-50%)';
    const sameDay = points[index - 1]?.date === date || points[index + 1]?.date === date;
    span.textContent = sameDay && time ? date.slice(5) + ' ' + time : date.slice(5);
    labelsEl.append(span);
    lastLabel = x;
  });
}
