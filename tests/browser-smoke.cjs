const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readFile, writeFile, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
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
    assert.match(await content('#call-why'), /감정 점수 69점 \(기준선 77점\)/);
    assert.match(await content('#call-metrics'), /침묵 빈도/);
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
        { date: '2026-04-10', time: '25:00', score: 80 },
        { date: '2026-04-11', score: 101 },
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
    assert.deepEqual(await page.locator('#home-chart-labels span').allTextContents(),
      ['04-16 09:00', '04-16 18:00']);
    const positions = await page.locator('#home-chart-labels span').evaluateAll(labels =>
      labels.map(label => parseFloat(label.style.left)));
    assert.deepEqual(positions, [2, 98]);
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
    await page.locator('#results tr').last().waitFor();
    const baseline = await content('#results tr:nth-child(1)');
    assert.match(baseline, /47\.1%84\.2%50\.0%318/);
    assert.equal(await page.locator('#results tr').count(), 75);
    assert.match(await content('#summary'), /Seed 7/);
    assert.equal(await page.locator('#second-seed-heading').isHidden(), true);
    assert.match(await content('#results tr:nth-child(4)'), /CUSUM60\.0%47\.4%—106419/);
    assert.match(await content('#results tr:nth-child(5)'), /EWMA57\.9%57\.9%—88423/);

    await page.getByLabel('Show second seed').check();
    await page.locator('#second-seed-heading').waitFor();
    assert.match(await content('#summary'), /Second seed 8/);
    const secondSeed = page.locator('#results tr:nth-child(2) td:last-child');
    const previousSecondSeed = await secondSeed.textContent();
    await page.getByLabel('Floor scale').fill('0.5');
    await page.getByRole('button', { name: 'Run benchmark' }).click();
    await page.locator('#second-seed-heading').waitFor();
    assert.match(await content('#results tr:nth-child(1)'), /^All scenariosDefault47\.1%84\.2%50\.0%318/);
    assert.doesNotMatch(await content('#results tr:nth-child(2)'), /Tuned47\.1%84\.2%50\.0%318/);
    assert.notEqual(await secondSeed.textContent(), previousSecondSeed);

    await page.getByLabel('Quiet hours start').fill('09:00');
    await page.getByLabel('Quiet hours end').fill('11:00');
    await page.getByRole('button', { name: 'Run benchmark' }).click();
    await page.locator('#second-seed-heading').waitFor();
    assert.deepEqual((await page.locator('#results tr:nth-child(3) td').allTextContents()).slice(4, 8),
      ['1', '162', '9', '189']);
    await page.getByText('Inspect alerts and missed events by person').click();
    await page.getByLabel('Synthetic person').selectOption('3');
    assert.match(await content('#replay-events'), /→ .*11:00.*Emotion score/);
    let missed = false;
    for (const person of await page.locator('#replay-person option').evaluateAll(nodes => nodes.map(node => node.value))) {
      if (missed) break;
      await page.getByLabel('Synthetic person').selectOption(person);
      missed = /Missed · /.test(await content('#replay-events'));
    }
    assert.ok(missed, 'some synthetic person has a missed event');
    for (const metric of await page.locator('input[name="fields"]').all()) await metric.uncheck();
    await page.getByRole('button', { name: 'Run benchmark' }).click();
    assert.equal(await page.getByRole('alert').textContent(), 'Select at least one metric.');
    assert.equal(await page.locator('#results tr').count(), 75);

    const [exported] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download dataset JSON' }).click(),
    ]);
    const study = JSON.parse(await readFile(await exported.path(), 'utf8'));
    assert.equal(study.schemaVersion, 2);
    assert.equal(study.seed, 7);
    assert.equal(study.series.length, 30);
    assert.deepEqual(study.config.thresholds, { floorScale: 0.5, madMultiplier: 3 });
    assert.equal(study.config.policy.quietStart, '09:00');
    assert.equal(study.config.secondSeed, true);

    const screenshots = process.env.CARERING_SCREENSHOTS;
    await visit('emergency_alert.html');
    await page.locator('#live-text').fill('119 불러줘');
    await page.locator('#live-send').click();
    assert.match(await content('#live-out'), /긴급.*어르신께 확인 중.*재시도 0회/s);
    await page.locator('#ev-timeout').click();
    assert.match(await content('#live-out'), /보호자에게 알림/);
    await page.locator('#ev-timeout').click();
    assert.match(await content('#live-out'), /재시도 1회/);
    await page.locator('#ev-guardian_ack').click();
    assert.match(await content('#live-out'), /해결됨/);
    await page.locator('#live-text').fill('쓰러졌어요 도와주세요');
    await page.locator('#live-send').click();
    for (let i = 0; i < 4; i++) await page.locator('#ev-timeout').click();
    assert.match(await content('#live-out'), /119 연결/);
    assert.equal(await page.locator('#ev-timeout').isDisabled(), true);
    await page.locator('#ev-reset').click();
    assert.match(await content('#live-out'), /단계: 대기.*재시도 0회/s);
    await page.locator('#live-text').fill('119 불러줘');
    await page.locator('#live-send').click();
    assert.match(await content('#live-out'), /어르신께 확인 중/);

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

test('served benchmark runs in a Web Worker', async () => {
  const server = createServer(async (request, response) => {
    const file = /^\/([a-z-]+\.(?:js|html))$/.exec(request.url)?.[1];
    try {
      if (!file) throw new Error('Unknown fixture');
      const body = await readFile(resolve('demo', file));
      response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/html');
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CARERING_CHROME });
    const page = await browser.newPage();
    const worker = page.waitForEvent('worker');
    await page.goto('http://127.0.0.1:' + server.address().port + '/benchmark.html');
    assert.match((await worker).url(), /benchmark-worker\.js$/);
    await page.locator('#results tr').last().waitFor();
    assert.equal(await page.locator('#results tr').count(), 75);
    await page.getByLabel('People').fill('100');
    await page.getByLabel('Days', { exact: true }).fill('365');
    await page.getByRole('button', { name: 'Run benchmark' }).click();
    await page.locator('#results tr').last().waitFor();
    assert.match(await page.locator('#summary').textContent(), /100 people · 365 days/);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
