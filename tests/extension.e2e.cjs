const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { installedWorker } = require('./extension-helpers.cjs');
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
    const worker = await installedWorker(context);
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

test('unpacked extension auto-plays only the first video and pauses the previous video on a real media event', async t => {
    const context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        args: ['--disable-extensions-except=' + root, '--load-extension=' + root],
    });
    t.after(() => context.close());
    const worker = await installedWorker(context);
    await worker.evaluate(() => chrome.storage.sync.set({
        enableApp: true, autoPlayFirstVideo: true, autoPauseLastVideo: true,
    }));
    assert.equal(await worker.evaluate(async () => (await chrome.storage.sync.get('autoPlayFirstVideo')).autoPlayFirstVideo), true);
    // Two actual HTMLMediaElements playing locally generated silent PCM,
    // not stubbed playback methods or synthetic media events.
    const fixture = `<!doctype html><html><body>
        <div class="pzp-pc pzp-pc--beforeplay" id="first"><video></video><button class="pzp-pc__brand-playback-button">Play first</button></div>
        <div class="pzp-pc pzp-pc--beforeplay" id="second"><video></video><button class="pzp-pc__brand-playback-button">Play second</button></div>
        <script>
            const frames = 8000 * 20;
            const bytes = new ArrayBuffer(44 + frames * 2);
            const view = new DataView(bytes);
            const write = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
            write(0, 'RIFF'); view.setUint32(4, bytes.byteLength - 8, true);
            write(8, 'WAVEfmt '); view.setUint32(16, 16, true);
            view.setUint16(20, 1, true); view.setUint16(22, 1, true);
            view.setUint32(24, 8000, true); view.setUint32(28, 16000, true);
            view.setUint16(32, 2, true); view.setUint16(34, 16, true);
            write(36, 'data'); view.setUint32(40, frames * 2, true);
            const src = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
            for (const player of document.querySelectorAll('.pzp-pc')) {
                const video = player.querySelector('video');
                video.src = src;
                player.querySelector('button').addEventListener('click', () => {
                    video.play().then(() => player.classList.remove('pzp-pc--beforeplay'));
                });
            }
        </script></body></html>`;
    await context.route('https://blog.naver.com/in-vp-test/multiple', route =>
        route.fulfill({ contentType: 'text/html', body: fixture }));
    const page = await context.newPage();
    await page.goto('https://blog.naver.com/in-vp-test/multiple');
    await page.waitForFunction(() => {
        const first = document.querySelector('#first video');
        const second = document.querySelector('#second video');
        return first.currentTime > 0 && !first.paused && second.paused;
    });
    assert.equal(await page.locator('#first video').evaluate(v => v.autoplay), true);
    assert.equal(await page.locator('#second video').evaluate(v => v.autoplay), false);
    await page.getByRole('button', { name: 'Play second' }).click();
    await page.waitForFunction(() => document.querySelector('#first video').paused && !document.querySelector('#second video').paused);
    await worker.evaluate(() => chrome.storage.sync.set({ autoPauseLastVideo: false, autoPlayFirstVideo: false }));
    await page.waitForFunction(() => !document.querySelector('#first video').autoplay);
    await page.getByRole('button', { name: 'Play first' }).click();
    await page.waitForFunction(() => !document.querySelector('#first video').paused && !document.querySelector('#second video').paused);
});

test('every popup checkbox and numeric/range setting persists through a popup reload', async t => {
    const context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        args: ['--disable-extensions-except=' + root, '--load-extension=' + root],
    });
    t.after(() => context.close());
    const worker = await installedWorker(context);
    const getSettings = () => worker.evaluate(() => chrome.storage.sync.get(null));
    const popup = await context.newPage();
    await popup.goto('chrome-extension://' + new URL(worker.url()).hostname + '/popup.html');
    await popup.waitForFunction(() => document.querySelector('#enableSwitch').checked);
    const original = await getSettings();
    const checkboxes = popup.locator('#settingContents input[type="checkbox"]');
    const names = await checkboxes.evaluateAll(elements => elements.map(element => element.name));
    assert.equal(names.length, 16);
    for (const name of names) {
        const checkbox = popup.locator('input[name="' + name + '"]');
        await checkbox.setChecked(!original[name]);
        await worker.evaluate(async ({ name, value }) => {
            const deadline = Date.now() + 5000;
            while (Date.now() < deadline) {
                if ((await chrome.storage.sync.get(name))[name] === value) return;
                await new Promise(resolve => setTimeout(resolve, 20));
            }
            throw new Error('Checkbox not persisted: ' + name);
        }, { name, value: !original[name] });
        await checkbox.setChecked(original[name]);
    }
    const volume = popup.locator('#volumeNumberInput');
    const time = popup.locator('#timeNumberInput');
    await volume.fill('100');
    await volume.press('Tab');
    assert.equal(await volume.inputValue(), '20');
    await time.fill('1.5');
    await time.press('Tab');
    const range = popup.locator('#defaultVolumeRange');
    await range.focus();
    await range.press('End');
    await popup.waitForFunction(() => document.querySelector('#defaultVolumeIndicator').textContent.includes('100'));
    await popup.reload();
    await popup.waitForFunction(() => document.querySelector('#defaultVolumeIndicator').textContent.includes('100'));
    assert.equal(await range.inputValue(), '1');
    assert.equal(await volume.inputValue(), '20');
    assert.equal(await time.inputValue(), '1.5');
    const saved = await getSettings();
    assert.equal(saved.defaultVolume, '1');
    assert.equal(saved.volumeNumber, '20');
    assert.equal(saved.timeNumber, '1.5');
});
