const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { installedWorker } = require('./extension-helpers.cjs');
const root = path.join(__dirname, '..');

const examples = [
    ['blog', 'https://blog.naver.com/PostView.naver?blogId=mohw2016&logNo=221706752368'],
    ['cafe', 'https://cafe.naver.com/steamindiegame/11933938'],
];

for (const [name, url] of examples) {
    test('live ' + name + ' player with unpacked extension', { timeout: 120000 }, async t => {
        const context = await chromium.launchPersistentContext('', {
            channel: 'chromium',
            args: ['--disable-extensions-except=' + root, '--load-extension=' + root],
        });
        t.after(() => context.close());
        const worker = await installedWorker(context);
        await worker.evaluate(async () => chrome.storage.sync.set({
            enableApp: true, qualityDisplay: true, selectMaxQuality: true,
            playbackRateDisplay: true, dividePlaybackRate: true,
            setDefaultVolume: true, defaultVolume: '0.50',
        }));
        const page = await context.newPage();
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        let frame;
        const deadline = Date.now() + 45000;
        while (Date.now() < deadline && !frame) {
            for (const candidate of page.frames()) {
                if (await candidate.locator('.pzp-pc video').count().catch(() => 0)) {
                    frame = candidate;
                    break;
                }
            }
            if (!frame) await new Promise(resolve => setTimeout(resolve, 250));
        }
        assert.ok(frame, 'Prism PC player must load');
        const player = frame.locator('.pzp-pc').first();
        const quality = player.locator('.INVP__quality-display .INVP__ui-label');
        await quality.waitFor({ state: 'attached' });
        await frame.waitForFunction(() => {
            const p = document.querySelector('.pzp-pc');
            const items = [...p.querySelectorAll('li.pzp-ui-setting-quality-item')];
            const heights = items.filter(item => !/자동|auto/i.test(item.textContent))
                .map(item => Number(item.textContent.match(/(\d+)\s*p\b/i)?.[1])).filter(Number.isFinite);
            const selected = items.find(item => item.classList.contains('pzp-ui-setting-pane-item--checked'));
            return heights.length && Number(selected?.textContent.match(/(\d+)\s*p\b/i)?.[1]) === Math.max(...heights);
        }, undefined, { timeout: 15000 });
        assert.match(await quality.textContent(), /\d+p/);
        await player.locator('.pzp-pc__brand-playback-button').click();
        await frame.waitForFunction(() => {
            const v = document.querySelector('.pzp-pc video');
            return v.readyState >= 2 && !v.paused && v.currentTime > 0;
        }, undefined, { timeout: 45000 });
        await player.focus();
        await player.press('BracketRight');
        await player.locator('.INVP__playback-rate-display .INVP__ui-label')
            .filter({ hasText: '1.25x' }).waitFor({ state: 'attached' });
        const playback = await player.locator('video').evaluate(v => ({
            width: v.videoWidth, height: v.videoHeight, rate: v.playbackRate, volume: v.volume,
        }));
        assert.equal(playback.rate, 1.25);
        assert.ok(playback.volume <= 0.51, 'Default volume must be applied');
        assert.ok(playback.width > 0 && playback.height > 0);
        console.log(name, await quality.textContent(), playback);
    });
}
