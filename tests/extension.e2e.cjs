const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');

const article = `<!doctype html><html><body><div class="pzp pzp-pc">
    <video></video>
    <div class="pzp-pc__bottom-buttons-right"><button class="pzp-pc__setting-button"></button></div>
    <div class="pzp-setting-intro-quality"></div>
    <ul class="pzp-setting-quality-pane__list-container">
      <li class="pzp-ui-setting-quality-item pzp-ui-setting-pane-item--checked"><span class="pzp-ui-setting-quality-item__prefix">720p</span></li>
      <li class="pzp-ui-setting-quality-item"><span class="pzp-ui-setting-quality-item__prefix">1080p</span></li>
    </ul>
</div><script>
document.querySelectorAll('li').forEach(item => item.addEventListener('click', () => {
    document.querySelectorAll('li').forEach(other => other.classList.remove('pzp-ui-setting-pane-item--checked'));
    item.classList.add('pzp-ui-setting-pane-item--checked');
}));
</script></body></html>`;

test('unpacked MV3 extension injects into cafe/blog pages and their matching frames', async t => {
    const context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        args: ['--disable-extensions-except=' + root, '--load-extension=' + root],
    });
    t.after(() => context.close());
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15000 });
    await worker.evaluate(async () => chrome.storage.sync.set({
        enableApp: true, qualityDisplay: true, selectMaxQuality: true,
    }));
    const popup = await context.newPage();
    const extensionId = new URL(worker.url()).hostname;
    await popup.goto('chrome-extension://' + extensionId + '/popup.html');
    await popup.waitForFunction(() => document.querySelector('#enableSwitch').checked);
    await context.route(/https:\/\/(cafe|blog)\.naver\.com\/in-vp-test\//, async route => {
        const url = new URL(route.request().url());
        const body = url.pathname.endsWith('/outer')
            ? '<html><body><iframe id="mainFrame" src="/in-vp-test/article"></iframe></body></html>'
            : article;
        await route.fulfill({ contentType: 'text/html', body });
    });
    for (const host of ['blog.naver.com', 'cafe.naver.com']) {
        const page = await context.newPage();
        await page.goto('https://' + host + '/in-vp-test/outer');
        const frame = page.frameLocator('#mainFrame');
        const label = frame.locator('.INVP__quality-display .INVP__ui-label');
        await label.filter({ hasText: '1080p' }).waitFor({ state: 'attached' });
        assert.equal(await label.textContent(), '1080p');
        assert.equal(await page.locator('.INVP__quality-display').count(), 0);
        await popup.locator('.switch .slider').click();
        await label.waitFor({ state: 'detached' });
        await popup.locator('.switch .slider').click();
        await label.filter({ hasText: '1080p' }).waitFor({ state: 'attached' });
        assert.equal(await frame.locator('.INVP__quality-display').count(), 1);
        await page.close();
    }
});
