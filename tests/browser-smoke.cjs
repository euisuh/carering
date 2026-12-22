const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readFile, writeFile, rm } = require('node:fs/promises');
const { resolve, join } = require('node:path');
const { tmpdir } = require('node:os');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { chromium } = require('playwright-core');

test('demo pages render from file URLs without browser errors', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CARERING_CHROME });
  const dir = await mkdtemp(join(tmpdir(), 'carering-smoke-'));
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const visit = (file, suffix = '') => page.goto(pathToFileURL(resolve('demo', file)).href + suffix);
    const content = selector => page.locator(selector).textContent();

    await visit('app.html');
    assert.equal(await content('#sum-emotional'), '76.5점');
    assert.match(await content('#insight-text'), /04-14 관심/);
    await page.locator('#nav-history').click();
    assert.equal(await page.locator('#history-body tr').count(), 18);
    assert.match(await content('#history-body tr:has-text("2026-04-04")'), /주의/);
    await page.locator('#history-period').selectOption('previous');
    assert.equal(await content('#history-count'), '0건 표시 중');
    assert.match(await content('#history-body'), /표시할 통화 기록이 없습니다/);

    await visit('call_detail.html', '?d=2026-04-04');
    assert.match(await content('#call-title'), /2026-04-04/);
    assert.match(await content('#call-summary'), /주의/);
    assert.match(await content('#call-metrics'), /69\/100/);
    await visit('call_detail.html', '?d=bogus');
    assert.match(await content('#call-summary'), /찾을 수 없습니다/);
    assert.equal(await page.locator('#call-metrics').isHidden(), true);

    await visit('weekly_report.html');
    assert.equal(await content('#report-title'), '2026-04-13 ~ 2026-04-16');
    assert.match(await content('#report-charts'), /평균 76.5점/);
    assert.match(await content('#report-summary'), /81점 \(2026-04-13\).*04-14 관심/);
    await visit('trend_overview.html');
    assert.match(await content('#report-summary'), /04-04 주의/);
    for (const dashboard of ['dashboard.html', 'dashboard-light.html']) {
      await visit(dashboard);
      assert.equal(await content('#dashboard-score'), '76.5점');
      assert.match(await content('#dashboard-recent'), /2026-04-14.*71관심/);
    }

    await visit('app.html');
    const chart = await page.evaluate(() => {
      renderChart('home-chart', 'home-chart-labels', [
        { date: '2026-04-01', score: 70 },
        { date: '2026-04-02', score: null },
        { date: '2026-04-03', score: 80 },
        { date: '2026-04-09', score: 75 },
      ], METRICS.emotional);
      return [...document.querySelectorAll('#home-chart-labels span')]
        .map(span => [span.textContent, parseFloat(span.style.left)]);
    });
    assert.deepEqual(chart, [['04-01', 2], ['04-03', 26], ['04-09', 98]]);

    for (const file of ['app.html', 'call-data.js', 'charts.js']) {
      const contents = await readFile(resolve('demo', file), 'utf8');
      await writeFile(join(dir, file), contents);
    }
    const fixture = join(dir, 'call-data.js');
    const source = await readFile(fixture, 'utf8');
    for (const records of [[], [{ date: '2026-01-01', score: 80, time: '10:00',
      dur: '8m', lat: 2, wpm: 110, pau: 5, note: '' }]]) {
      await writeFile(fixture, source.replace(/const CALL_HISTORY = \[[\s\S]*?\];/,
        'const CALL_HISTORY = ' + JSON.stringify(records) + ';'));
      await page.goto(pathToFileURL(join(dir, 'app.html')).href);
      assert.equal(await content('#home-average'), '—');
      assert.match(await content('#home-chart-labels'), /표시할 통화 기록이 없습니다/);
      assert.equal(await content('#latest-score'), records.length ? '80/100' : '—');
    }
    for (const file of ['call_detail.html', 'dashboard.html', 'dashboard.js']) {
      await writeFile(join(dir, file), await readFile(resolve('demo', file), 'utf8'));
    }
    const sameDay = ['09:00', '18:00'].map((time, index) => ({
      date: '2026-04-16', time, score: 80 - index * 10, dur: '8m', lat: 2, wpm: 110, pau: 5, note: '',
    }));
    await writeFile(fixture, source.replace(/const CALL_HISTORY = \[[\s\S]*?\];/,
      'const CALL_HISTORY = ' + JSON.stringify(sameDay) + ';'));
    await page.goto(pathToFileURL(join(dir, 'app.html')).href);
    await page.locator('#nav-history').click();
    await page.locator('#history-status').selectOption('기록 부족');
    assert.equal(await page.locator('#history-body .badge-blue').count(), 2);
    for (const { time, score } of sameDay) {
      await page.locator('#history-body tr').filter({ hasText: time }).getByRole('link').click();
      assert.match(page.url(), /\?id=/);
      assert.match(await content('#call-title'), new RegExp(time));
      assert.match(await content('#call-summary'), /기록 부족/);
      assert.ok((await content('#call-metrics')).includes(score + '/100'));
      await page.goBack();
      await page.locator('#nav-history').click();
    }
    await page.goto(pathToFileURL(join(dir, 'dashboard.html')).href);
    assert.match(await content('#dashboard-latest'), /18:00/);
    assert.equal(await content('#dashboard-status'), '기록 부족');
    assert.equal(await page.locator('.undefined').count(), 0);

    await visit('benchmark.html');
    const baseline = await content('#results tr:nth-child(1)');
    assert.match(baseline, /54\.1%95\.2%17/);
    assert.equal(await page.locator('#results tr').count(), 48);
    assert.match(await content('#summary'), /Held-out seed 8/);
    assert.match(await content('#results tr:nth-child(3)'), /CUSUM60\.0%57\.1%85979/);
    assert.match(await content('#results tr:nth-child(4)'), /EWMA72\.4%100\.0%82756/);
    const heldOut = page.locator('#results tr:nth-child(2) td:last-child');
    const previousHeldOut = await heldOut.textContent();
    await page.getByLabel('Floor scale').fill('0.5');
    await page.getByRole('button', { name: 'Run benchmark' }).click();
    assert.equal(await content('#results tr:nth-child(1)'), baseline);
    assert.doesNotMatch(await content('#results tr:nth-child(2)'), /54\.1%95\.2%17/);

    assert.notEqual(await heldOut.textContent(), previousHeldOut);

    const screenshots = process.env.CARERING_SCREENSHOTS;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await visit('app.html');
      await page.screenshot({ path: join(screenshots, 'demo-home.png'), animations: 'disabled' });
      await page.locator('#nav-analytics').click();
      await page.screenshot({ path: join(screenshots, 'demo-analytics.png'), animations: 'disabled' });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.match(await page.locator('#chart-emotional-labels').textContent(), /04-16/);
      const lastLabel = page.locator('#chart-emotional-labels span').last();
      assert.equal(await lastLabel.evaluate(label => getComputedStyle(label).whiteSpace), 'nowrap');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.screenshot({ path: join(screenshots, 'demo-mobile.png'), animations: 'disabled' });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
});
