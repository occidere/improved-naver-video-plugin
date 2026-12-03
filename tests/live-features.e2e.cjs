const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { installedWorker } = require('./extension-helpers.cjs');
const root = path.join(__dirname, '..');
const PC = '.pzp-pc';
const examples = [
    ['blog', 'https://blog.naver.com/PostView.naver?blogId=mohw2016&logNo=221706752368'],
    ['cafe', 'https://cafe.naver.com/steamindiegame/11933938'],
];
const settings = {
    enableApp: true, qualityDisplay: true, selectMaxQuality: true,
    playbackRateDisplay: true, dividePlaybackRate: true, autoPlayFirstVideo: false,
    autoPauseLastVideo: false, fixMouseAction: true, hideSettingButton: false,
    easyOpenVolumeSlider: true, extendVolumeSlider: true, removeVolumeSliderAnimation: true,
    preciseVolumeShortcut: true, volumeNumber: '10', morePreciseInLowVolume: false,
    extendMaxVolume: true, setDefaultVolume: true, defaultVolume: '0.50',
    leftRightShortcut: true, timeNumber: '2.0',
};

async function setup(t, url, extraSettings = {}) {
    const context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        args: ['--disable-extensions-except=' + root, '--load-extension=' + root],
    });
    t.after(() => context.close());
    const worker = await installedWorker(context);
    const change = values => worker.evaluate(values => chrome.storage.sync.set(values), values);
    await change({ ...settings, ...extraSettings });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    let frame;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && !frame) {
        for (const candidate of page.frames()) {
            if (await candidate.locator(PC + ' video').count().catch(() => 0)) {
                frame = candidate;
                break;
            }
        }
        if (!frame) await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.ok(frame, 'Prism PC player must load');
    const player = frame.locator(PC).first();
    const video = player.locator('video');
    const wait = (fn, arg, timeout = 12000) => frame.waitForFunction(fn, arg, { timeout });
    await player.locator('.INVP__quality-display').waitFor({ state: 'attached' });
    return { page, frame, player, video, wait, change };
}

async function playing(wait) {
    await wait(() => {
        const v = document.querySelector('.pzp-pc video');
        return v.readyState >= 2 && !v.paused && v.currentTime > 0;
    }, undefined, 45000);
}

async function pause(video) {
    await video.evaluate(v => v.pause());
}

async function measureLiveAudio(page) {
    // Read the gain node in the extension's isolated world. The audio
    // analyser is connected only during this automated playback test.
    const session = await page.context().newCDPSession(page);
    const contexts = [];
    session.on('Runtime.executionContextCreated', ({ context }) => contexts.push(context));
    try {
        await session.send('Runtime.enable');
        for (const context of contexts) {
            if (context.auxData?.type !== 'isolated') continue;
            const evaluation = await session.send('Runtime.evaluate', {
                contextId: context.id, userGesture: false, returnByValue: true,
                expression: 'typeof ExtendMaxVolumeDecorator !== "undefined" && !!ExtendMaxVolumeDecorator.gainNode',
            }).catch(() => null);
            if (!evaluation?.result.value) continue;
            const result = await session.send('Runtime.evaluate', {
                contextId: context.id, userGesture: false, returnByValue: true, awaitPromise: true,
                expression: `(async () => {
                    const gain = ExtendMaxVolumeDecorator.gainNode;
                    const analyser = ExtendMaxVolumeDecorator.audioContext.createAnalyser();
                    const buffer = new Float32Array(analyser.fftSize);
                    gain.connect(analyser);
                    let peakRms = 0;
                    try {
                        for (let i = 0; i < 12; i++) {
                            await new Promise(resolve => setTimeout(resolve, 150));
                            analyser.getFloatTimeDomainData(buffer);
                            const rms = Math.sqrt(buffer.reduce((sum, value) => sum + value * value, 0) / buffer.length);
                            peakRms = Math.max(peakRms, rms);
                        }
                        return { gain: gain.gain.value, peakRms };
                    } finally {
                        gain.disconnect(analyser);
                    }
                })()`,
            });
            if (result.exceptionDetails) throw new Error('Could not inspect the live Web Audio gain');
            return result.result.value;
        }
        throw new Error('No live extension gain node was found in the browser');
    } finally {
        await session.detach();
    }
}

for (const [name, url] of examples) {
    test(name + ': live controls and all single-player features', { timeout: 180000 }, async t => {
        const { page, frame, player, video, wait, change } = await setup(t, url);
        const quality = player.locator('.INVP__quality-display');
        const rate = player.locator('.INVP__playback-rate-display');
        const menuButton = player.locator('.pzp-pc__setting-button');
        const slider = player.locator('.pzp-pc__volume-slider');
        const bottomPlay = player.locator('.pzp-pc__playback-switch');
        const header = player.locator('.pzp-pc__header');

        await t.test('click the player header to start the video', async () => {
            await header.hover();
            assert.equal(await header.evaluate(e => getComputedStyle(e).cursor), 'pointer');
            await header.click();
            await playing(wait);
            await pause(video);
        });
        // Other checks can still run if the header interaction fails.
        if ((await video.evaluate(v => v.readyState)) < 2) {
            await player.locator('.pzp-pc__brand-playback-button').click();
            await playing(wait);
            await pause(video);
        }

        await t.test('quality display opens the real quality menu and follows manual changes', async () => {
            await change({ hideSettingButton: true });
            await menuButton.waitFor({ state: 'hidden' });
            await player.hover();
            await quality.click();
            await wait(() => document.querySelector('.pzp-pc').classList.contains('pzp-pc--setting-quality'));
            const options = player.locator('li.pzp-ui-setting-quality-item');
            const lower = options.filter({ hasText: /480p/ }).first();
            await lower.click();
            await quality.locator('.INVP__ui-label').filter({ hasText: '480p' }).waitFor({ state: 'attached' });
            await change({ selectMaxQuality: false });
            await change({ selectMaxQuality: true });
            await quality.locator('.INVP__ui-label').filter({ hasText: '1080p' }).waitFor({ state: 'attached' });
            await change({ hideSettingButton: false });
            await wait(() => document.querySelector('.pzp-pc__setting-button').style.display !== 'none');
        });

        await t.test('playback-rate menu, all added speeds, and three keyboard shortcuts', async () => {
            await player.hover();
            await rate.click();
            await wait(() => document.querySelector('.pzp-pc').classList.contains('pzp-pc--setting-playbackrate'));
            // These are the exact added menu values in the popup/extension.
            assert.deepEqual(await player.locator('.INVP__added-playback-rate-item').evaluateAll(items =>
                items.map(item => Number(item.getAttribute('playback-rate')))),
            [0.25, 0.75, 1.25, 1.75, 2.25, 2.5, 3, 3.5, 4]);
            for (const value of ['0.25', '0.75', '1.25', '1.75', '2.25', '2.5', '3.0', '3.5', '4.0']) {
                await player.locator('[playback-rate="' + value + '"]').click();
                await wait(value => document.querySelector('.pzp-pc video').playbackRate === value, Number(value));
                await rate.locator('.INVP__ui-label').filter({ hasText: value + 'x' }).waitFor({ state: 'attached' });
                if (value !== '4.0') {
                    await player.hover();
                    await rate.click();
                    await wait(() => document.querySelector('.pzp-pc').classList.contains('pzp-pc--setting-playbackrate'));
                }
            }
            await player.focus();
            await player.press('Backslash');
            await wait(() => document.querySelector('.pzp-pc video').playbackRate === 1);
            await player.press('BracketRight');
            await wait(() => document.querySelector('.pzp-pc video').playbackRate === 1.25);
            await player.press('BracketLeft');
            await wait(() => document.querySelector('.pzp-pc video').playbackRate === 1);
            await rate.locator('.INVP__ui-label').filter({ hasText: '1.0x' }).waitFor({ state: 'attached' });
        });

        await t.test('volume-slider hover area, expanded width and animation toggle', async () => {
            await player.hover();
            await bottomPlay.hover();
            await wait(() => getComputedStyle(document.querySelector('.pzp-pc__volume-slider')).width === '120px');
            assert.equal(await slider.evaluate(e => getComputedStyle(e).transitionProperty), 'none');
            await change({ extendVolumeSlider: false });
            await wait(() => getComputedStyle(document.querySelector('.pzp-pc__volume-slider')).width === '72px');
            await change({ easyOpenVolumeSlider: false });
            await wait(() => parseFloat(getComputedStyle(document.querySelector('.pzp-pc__volume-slider')).width) < 72);
            await change({ removeVolumeSliderAnimation: false });
            await wait(() => !document.querySelector('.pzp-pc__volume-control').classList.contains('INVP__remove-volume-slider-animation'));
            await change({ easyOpenVolumeSlider: true, extendVolumeSlider: true, removeVolumeSliderAnimation: true });
            await bottomPlay.hover();
            await wait(() => getComputedStyle(document.querySelector('.pzp-pc__volume-slider')).width === '120px');
        });

        let maxVolume;
        await t.test('default volume changes immediately, fixed volume steps, and precise low-volume mode', async () => {
            await change({ defaultVolume: '1.00', volumeNumber: '10', morePreciseInLowVolume: false });
            await wait(() => Number(document.querySelector('.pzp-pc__volume-slider').getAttribute('aria-valuenow')) === 100);
            maxVolume = await video.evaluate(v => v.volume);
            assert.ok(maxVolume > 0);
            await change({ defaultVolume: '0.50' });
            await wait(max => Math.abs(document.querySelector('.pzp-pc video').volume - max / 2) < .015, maxVolume);
            await player.focus();
            await player.press('ArrowUp');
            await wait(max => Math.abs(document.querySelector('.pzp-pc video').volume - max * .6) < .015, maxVolume);
            await player.press('ArrowDown');
            await wait(max => Math.abs(document.querySelector('.pzp-pc video').volume - max * .5) < .015, maxVolume);
            await change({ volumeNumber: '5', defaultVolume: '0.10', morePreciseInLowVolume: true });
            await wait(max => Math.abs(document.querySelector('.pzp-pc video').volume - max * .1) < .005, maxVolume);
            const before = await video.evaluate(v => v.volume);
            await player.press('ArrowUp');
            await wait(({ before, max }) => {
                const current = document.querySelector('.pzp-pc video').volume;
                return current > before + .001 && current < before + max * .05 - .001;
            }, { before, max: maxVolume });
            await change({ volumeNumber: '10', morePreciseInLowVolume: false, defaultVolume: '0.50' });
        });

        await t.test('J/L seek shortcuts follow the configured decimal interval', async () => {
            await pause(video);
            await change({ timeNumber: '1.5' });
            await video.evaluate(v => { v.currentTime = 10; });
            await wait(() => Math.abs(document.querySelector('.pzp-pc video').currentTime - 10) < .1);
            await player.focus();
            await player.press('KeyL');
            await wait(() => Math.abs(document.querySelector('.pzp-pc video').currentTime - 11.5) < .15);
            await player.press('KeyJ');
            await wait(() => Math.abs(document.querySelector('.pzp-pc video').currentTime - 10) < .15);
        });

        await t.test('MAX button amplifies the real video without losing position, volume or playback', async () => {
            await change({ defaultVolume: '1.00' });
            await wait(() => Number(document.querySelector('.pzp-pc__volume-slider').getAttribute('aria-valuenow')) === 100);
            await bottomPlay.hover();
            const max = player.locator('.INVP__extend-max-volume');
            await max.waitFor({ state: 'visible' });
            // Exercise initial CORS reloading in both playback states.
            if (name === 'blog') await pause(video);
            else await video.evaluate(v => v.play());
            const before = await video.evaluate(v => ({
                time: v.currentTime, volume: v.volume, rate: v.playbackRate, paused: v.paused, wallTime: Date.now(),
            }));
            await max.click();
            await frame.waitForFunction(() => {
                const button = document.querySelector('.pzp-pc .INVP__extend-max-volume');
                return !button || (!button.disabled && !!button.dataset.invpMaxError);
            }, undefined, { timeout: 70000 });
            const failure = await max.count() ? await max.getAttribute('data-invp-max-error') : null;
            assert.equal(failure, null, 'MAX amplification failure: ' + failure);
            try {
                await wait(({ time, volume, rate, paused, wallTime }) => {
                    const v = document.querySelector('.pzp-pc video');
                    // While the CORS probe runs, the original video keeps
                    // playing. It may advance legitimately before reloading.
                    const elapsed = (Date.now() - wallTime) / 1000;
                    const timePreserved = paused ? Math.abs(v.currentTime - time) < .2
                        : v.currentTime >= time - .2 && v.currentTime <= time + elapsed * rate + 1;
                    return v.readyState >= 2 && v.paused === paused && timePreserved
                        && Math.abs(v.volume - volume) < .02 && v.playbackRate === rate;
                }, before);
            } catch (error) {
                console.log(name + ': MAX playback state mismatch', before, await video.evaluate(v => ({
                    time: v.currentTime, volume: v.volume, rate: v.playbackRate,
                    paused: v.paused, readyState: v.readyState, wallTime: Date.now(),
                })));
                throw error;
            }
            assert.equal(await video.evaluate(v => !!v.crossOrigin || new URL(v.currentSrc).origin === location.origin), true);
            await video.evaluate(v => v.play());
            await wait(time => document.querySelector('.pzp-pc video').currentTime > time + .1, before.time);
            const audio = await measureLiveAudio(page);
            assert.equal(audio.gain, 2.5);
            assert.ok(audio.peakRms > .00001, 'Audio must actually flow into the gain node');
            await pause(video);
            console.log(name + ': MAX activated on original media and retained playback state', audio);
            await change({ extendMaxVolume: false });
            await max.waitFor({ state: 'detached' });
            await change({ defaultVolume: '0.50' });
        });

        await t.test('volume is preserved through a natural ended event and replay', async () => {
            await video.evaluate(v => { v.volume = .2; v.currentTime = v.duration - .1; });
            // Native media events (not synthetic dispatch) are used here.
            await video.evaluate(v => v.play());
            await wait(() => document.querySelector('.pzp-pc video').ended);
            await video.evaluate(v => { v.volume = .4; });
            await video.evaluate(v => v.play());
            await wait(() => {
                const v = document.querySelector('.pzp-pc video');
                return !v.paused && !v.ended && Math.abs(v.volume - .2) < .015;
            });
            await pause(video);
        });

        await t.test('individual display settings disable and re-enable without duplicate buttons', async () => {
            await change({ qualityDisplay: false, playbackRateDisplay: false, dividePlaybackRate: false });
            await quality.waitFor({ state: 'detached' });
            await rate.waitFor({ state: 'detached' });
            await wait(() => !document.querySelector('.INVP__added-playback-rate-item'));
            await change({ qualityDisplay: true, playbackRateDisplay: true, dividePlaybackRate: true });
            await quality.waitFor({ state: 'attached' });
            await rate.waitFor({ state: 'attached' });
            assert.equal(await quality.count(), 1);
            assert.equal(await rate.count(), 1);
        });
    });

    test(name + ': autoplay starts without interaction and unmutes on activation', { timeout: 90000 }, async t => {
        const { page, player, video, wait } = await setup(t, url, { autoPlayFirstVideo: true });
        await playing(wait);
        await wait(() => document.querySelector('.pzp-pc video').muted);
        // A genuine input event outside the playback controls.
        await player.focus();
        await page.keyboard.press('KeyA');
        await wait(() => !document.querySelector('.pzp-pc video').muted);
    });
}

test('public blog with multiple native videos: first-only autoplay and previous-video pause', { timeout: 120000 }, async t => {
    const { frame, wait, change } = await setup(
        t,
        'https://blog.naver.com/PostView.naver?blogId=centaro90&logNo=224358536513',
        { autoPlayFirstVideo: true, autoPauseLastVideo: false },
    );
    await wait(() => document.querySelectorAll('.pzp-pc video').length >= 2);
    const players = frame.locator('.pzp-pc');
    const first = players.nth(0).locator('video');
    const second = players.nth(1).locator('video');
    await playing(wait);
    assert.equal(await first.evaluate(v => v.autoplay), true);
    assert.equal(await second.evaluate(v => v.autoplay), false);
    assert.equal(await second.evaluate(v => v.paused), true);
    await change({ autoPauseLastVideo: true });
    await players.nth(1).locator('.pzp-pc__brand-playback-button').click();
    await wait(() => {
        const [first, second] = document.querySelectorAll('.pzp-pc video');
        return first.paused && !second.paused && second.currentTime > 0;
    });
    // Re-enable the first media after a trusted activation on the second.
    // The second should pause in response to the first media's native play event.
    await first.evaluate(v => v.play());
    await wait(() => {
        const [first, second] = document.querySelectorAll('.pzp-pc video');
        return !first.paused && second.paused;
    });
});
