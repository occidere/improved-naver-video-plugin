const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const manifest = require('../manifest.json');
const scripts = manifest.content_scripts.find(entry => entry.js).js
    .map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n;\n');
let browser;

before(async () => {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
});
after(async () => browser?.close());

const initialSettings = {
    enableApp: true, qualityDisplay: true, selectMaxQuality: true,
    playbackRateDisplay: true, dividePlaybackRate: true, fixMouseAction: true,
    easyOpenVolumeSlider: true, extendVolumeSlider: true, removeVolumeSliderAnimation: true,
    preciseVolumeShortcut: true, volumeNumber: '10', morePreciseInLowVolume: false,
    setDefaultVolume: true, defaultVolume: '0.50', leftRightShortcut: true, timeNumber: '2.0',
    autoPauseLastVideo: true, extendMaxVolume: true,
};

function mockStorage(settings) {
    const listeners = [];
    Object.defineProperty(window, 'chrome', { value: { storage: {
        sync: {
            get: async keys => keys === null ? { ...settings } : Object.fromEntries(
                (typeof keys === 'string' ? [keys] : keys).map(key => [key, settings[key]])
            ),
        },
        onChanged: { addListener: fn => listeners.push(fn) },
    } } });
    window.changeSettings = values => {
        const changes = {};
        for (const [key, newValue] of Object.entries(values)) {
            changes[key] = { oldValue: settings[key], newValue };
            settings[key] = newValue;
        }
        for (const listener of listeners) listener(changes, 'sync');
    };
}

// Current Prism DOM (simplified). Media events and native menu clicks are
// simulated; content scripts themselves are executed without modifications.
function appendPlayer(id, withControls = true) {
    const player = document.createElement('div');
    player.id = id;
    player.className = 'pzp pzp-pc pzp-pc--beforeplay pzp-pc--controls';
    player.tabIndex = 0;
    player.innerHTML = '<video></video>';
    document.body.append(player);
    if (withControls) window.addControls(id);
}

function addControls(id) {
    const p = document.getElementById(id);
    p.insertAdjacentHTML('beforeend', `
        <div class="pzp-pc__header"></div><div class="pzp-pc__dimmed"></div>
        <div class="pzp-pc__duration-indicator"></div>
        <button class="pzp-pc__brand-playback-button"></button>
        <div class="pzp-pc__bottom-buttons">
          <div class="pzp-pc__volume-control"><button class="pzp-pc__volume-button"></button><div class="pzp-pc__volume-slider"></div></div>
          <div class="pzp-pc__bottom-buttons-right"><button class="pzp-pc__setting-button"></button></div>
        </div>
        <div class="pzp-setting-intro-quality"></div>
        <ul class="pzp-setting-quality-pane__list-container"></ul>
        <div class="pzp-setting-intro-playbackrate"><span class="pzp-ui-setting-home-item__value">1.0x</span></div>
        <ul class="pzp-setting-playbackrate-pane__list">${['0.5', '1.0', '1.5', '2.0'].map(rate =>
            '<li class="pzp-ui-setting-playbackrate-item' + (rate === '1.0' ? ' pzp-ui-setting-pane-item--checked' : '') +
            '"><span class="pzp-ui-setting-playbackrate-item__value">' + rate + 'x</span></li>').join('')}</ul>
    `);
    p.querySelector('.pzp-pc__brand-playback-button').addEventListener('click', () => { p.dataset.started = 'true'; });
    p.querySelectorAll('.pzp-ui-setting-playbackrate-item').forEach(li => {
        li.addEventListener('click', () => {
            p.querySelectorAll('.pzp-ui-setting-playbackrate-item').forEach(item => item.classList.remove('pzp-ui-setting-pane-item--checked'));
            li.classList.add('pzp-ui-setting-pane-item--checked');
            p.querySelector('video').playbackRate = parseFloat(li.textContent);
        });
    });
}

function addQuality(id) {
    const p = document.getElementById(id);
    const list = p.querySelector('ul.pzp-setting-quality-pane__list-container');
    for (const quality of ['자동 (720p)', '480p', '1080p', '720p']) {
        const li = document.createElement('li');
        li.className = 'pzp-ui-setting-quality-item' + (quality === '720p' ? ' pzp-ui-setting-pane-item--checked' : '');
        const label = document.createElement('span');
        label.className = 'pzp-ui-setting-quality-item__prefix';
        label.textContent = quality;
        li.append(label);
        li.addEventListener('click', () => {
            for (const item of list.children) item.classList.remove('pzp-ui-setting-pane-item--checked');
            li.classList.add('pzp-ui-setting-pane-item--checked');
        });
        list.append(li);
    }
}

async function setup(t, settings = initialSettings, existing = false) {
    const page = await browser.newPage();
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'warning' && msg.text().startsWith('INVP')) errors.push(msg.text()); });
    await page.setContent('<html><body></body></html>');
    await page.evaluate(mockStorage, settings);
    await page.evaluate(addControls => { window.addControls = new Function('return (' + addControls + ')')(); }, addControls.toString());
    if (existing) {
        await page.evaluate(appendPlayer, 'existing');
        await page.evaluate(addQuality, 'existing');
    }
    await page.addScriptTag({ content: scripts });
    return { page, errors };
}

async function waitForText(page, selector, text) {
    await page.waitForFunction(({ selector, text }) => document.querySelector(selector)?.textContent === text, { selector, text });
}

test('discovers existing players and chooses maximum numeric quality', async t => {
    const { page, errors } = await setup(t, initialSettings, true);
    await waitForText(page, '#existing .INVP__quality-display .INVP__ui-label', '1080p');
    assert.match(await page.locator('#existing .pzp-ui-setting-quality-item.pzp-ui-setting-pane-item--checked').textContent(), /1080p/);
    assert.deepEqual(errors, []);
});

test('decorates late players, late controls and quality options without duplicates', async t => {
    const { page, errors } = await setup(t);
    await page.evaluate(() => {
        const p = document.createElement('div');
        p.id = 'late';
        p.className = 'pzp-pc';
        document.body.append(p);
    });
    await page.evaluate(() => document.querySelector('#late').append(document.createElement('video')));
    await page.evaluate(addControls, 'late');
    await page.evaluate(addQuality, 'late');
    await waitForText(page, '#late .INVP__quality-display .INVP__ui-label', '1080p');
    await page.waitForFunction(() => document.querySelectorAll('#late .INVP__added-playback-rate-item').length === 9);
    await page.locator('#late [playback-rate="1.25"]').click({ force: true });
    await waitForText(page, '#late .INVP__playback-rate-display .INVP__ui-label', '1.25x');
    await page.evaluate(() => document.querySelector('#late').append(document.createElement('div')));
    assert.equal(await page.locator('#late .INVP__quality-display').count(), 1);
    assert.deepEqual(errors, []);
});

test('storage updates remove and re-enable features; default volume and replay work', async t => {
    const { page, errors } = await setup(t, initialSettings, true);
    await waitForText(page, '#existing .INVP__quality-display .INVP__ui-label', '1080p');
    await page.evaluate(() => document.querySelector('video').dispatchEvent(new Event('loadedmetadata')));
    await page.waitForFunction(() => document.querySelector('video').volume === 0.5);
    await page.evaluate(() => changeSettings({ defaultVolume: '0.25' }));
    await page.waitForFunction(() => document.querySelector('video').volume === 0.25);
    await page.evaluate(() => {
        const v = document.querySelector('video');
        v.dispatchEvent(new Event('ended'));
        v.volume = 1;
        v.dispatchEvent(new Event('play'));
    });
    assert.equal(await page.locator('video').evaluate(v => v.volume), 0.25);
    await page.evaluate(() => changeSettings({ enableApp: false }));
    await page.waitForFunction(() => !document.querySelector('.INVP__ui-button, .INVP__added-playback-rate-item, .INVP__extend-volume-slider'));
    await page.evaluate(() => changeSettings({ enableApp: true }));
    await waitForText(page, '#existing .INVP__quality-display .INVP__ui-label', '1080p');
    assert.equal(await page.locator('.INVP__quality-display').count(), 1);
    assert.deepEqual(errors, []);
});

test('handles article replacement', async t => {
    const { page, errors } = await setup(t, initialSettings, true);
    await waitForText(page, '#existing .INVP__quality-display .INVP__ui-label', '1080p');
    await page.evaluate(() => document.querySelector('#existing').remove());
    await page.evaluate(appendPlayer, 'next');
    await page.evaluate(addQuality, 'next');
    await waitForText(page, '#next .INVP__quality-display .INVP__ui-label', '1080p');
    assert.equal(await page.locator('.INVP__quality-display').count(), 1);
    assert.deepEqual(errors, []);
});

test('playback shortcut, mouse play, slider enhancements and pause-other-video', async t => {
    const { page, errors } = await setup(t, { ...initialSettings, hideSettingButton: true }, true);
    await waitForText(page, '#existing .INVP__quality-display .INVP__ui-label', '1080p');
    await page.locator('#existing').focus();
    await page.keyboard.press('BracketRight');
    await waitForText(page, '#existing .INVP__playback-rate-display .INVP__ui-label', '1.25x');
    await page.keyboard.press('Backslash');
    await waitForText(page, '#existing .INVP__playback-rate-display .INVP__ui-label', '1.0x');
    await page.locator('#existing .pzp-pc__header').dispatchEvent('click');
    assert.equal(await page.locator('#existing').getAttribute('data-started'), 'true');
    assert.equal(await page.locator('.INVP__easy-open-volume-slider').count(), 1);
    assert.equal(await page.locator('.INVP__extend-volume-slider').count(), 1);
    assert.equal(await page.locator('.INVP__remove-volume-slider-animation').count(), 1);
    assert.equal(await page.locator('.INVP__extend-max-volume').count(), 1);
    assert.equal(await page.locator('.pzp-pc__setting-button').evaluate(element => element.style.display), 'none');
    await page.evaluate(() => {
        const other = document.createElement('video');
        Object.defineProperty(other, 'paused', { value: false });
        other.pause = () => { other.dataset.paused = 'true'; };
        document.body.append(other);
        document.querySelector('#existing video').dispatchEvent(new Event('play'));
    });
    assert.equal(await page.locator('video[data-paused="true"]').count(), 1);
    assert.deepEqual(errors, []);
});

test('autoplay applies only to the first player and clears autoplay on disable', async t => {
    const { page, errors } = await setup(t, { ...initialSettings, autoPlayFirstVideo: true });
    await page.evaluate(appendPlayer, 'first');
    await page.evaluate(appendPlayer, 'second');
    await page.waitForFunction(() => document.querySelector('#first').dataset.started === 'true');
    assert.equal(await page.locator('#first video').evaluate(v => v.autoplay), true);
    assert.equal(await page.locator('#second video').evaluate(v => v.autoplay), false);
    await page.evaluate(() => changeSettings({ autoPlayFirstVideo: false }));
    await page.waitForFunction(() => !document.querySelector('#first video').autoplay);
    assert.deepEqual(errors, []);
});

test('trusted volume and seek shortcuts follow live setting changes', async t => {
    const { page, errors } = await setup(t, initialSettings, true);
    await waitForText(page, '#existing .INVP__quality-display .INVP__ui-label', '1080p');
    await page.evaluate(() => {
        const video = document.querySelector('video');
        video.dispatchEvent(new Event('loadedmetadata'));
        video.currentTime = 10;
    });
    await page.waitForFunction(() => document.querySelector('video').volume === 0.5);
    await page.locator('#existing').focus();
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => Math.abs(document.querySelector('video').volume - 0.6) < 0.001);
    await page.evaluate(() => changeSettings({ volumeNumber: '5', timeNumber: '1.5' }));
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => Math.abs(document.querySelector('video').volume - 0.55) < 0.001);
    await page.keyboard.press('KeyL');
    assert.equal(await page.locator('video').evaluate(v => v.currentTime), 11.5);
    await page.keyboard.press('KeyJ');
    assert.equal(await page.locator('video').evaluate(v => v.currentTime), 10);
    await page.evaluate(() => changeSettings({ morePreciseInLowVolume: true }));
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => {
        const volume = document.querySelector('video').volume;
        return volume > 0.55 && volume < 0.6;
    });
    assert.deepEqual(errors, []);
});

test('volume amplification uses a same-origin media source and can be disabled', async t => {
    const { page, errors } = await setup(t, initialSettings, true);
    await waitForText(page, '#existing .INVP__quality-display .INVP__ui-label', '1080p');
    await page.evaluate(() => {
        // A low-amplitude synthetic tone in a local blob, so the actual
        // Web Audio signal can be measured without any external audio.
        const samples = 8000 * 3;
        const bytes = new ArrayBuffer(44 + samples * 2);
        const view = new DataView(bytes);
        const write = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
        write(0, 'RIFF');
        view.setUint32(4, bytes.byteLength - 8, true);
        write(8, 'WAVEfmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, 8000, true);
        view.setUint32(28, 16000, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        write(36, 'data');
        view.setUint32(40, samples * 2, true);
        for (let i = 0; i < samples; i++) {
            view.setInt16(44 + i * 2, Math.round(600 * Math.sin(2 * Math.PI * 440 * i / 8000)), true);
        }
        document.querySelector('video').src = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    });
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
    await page.locator('.INVP__extend-max-volume').click();
    await page.waitForFunction(() => !document.querySelector('.INVP__extend-max-volume'));
    assert.equal(await page.evaluate(() => ExtendMaxVolumeDecorator.gainNode.gain.value), 2.5);
    const measuredGain = await page.evaluate(async () => {
        const video = document.querySelector('video');
        const gain = ExtendMaxVolumeDecorator.gainNode;
        const analyser = ExtendMaxVolumeDecorator.audioContext.createAnalyser();
        gain.connect(analyser);
        const buffer = new Float32Array(analyser.fftSize);
        const rms = async () => {
            await new Promise(resolve => setTimeout(resolve, 150));
            analyser.getFloatTimeDomainData(buffer);
            return Math.sqrt(buffer.reduce((sum, sample) => sum + sample * sample, 0) / buffer.length);
        };
        try {
            await video.play();
            const amplified = await rms();
            gain.gain.value = 1;
            const normal = await rms();
            return amplified / normal;
        } finally {
            gain.gain.value = 2.5;
            gain.disconnect(analyser);
            video.pause();
        }
    });
    assert.ok(Math.abs(measuredGain - 2.5) < .3, 'measured audio amplitude gain: ' + measuredGain);
    await page.evaluate(() => changeSettings({ extendMaxVolume: false }));
    await page.evaluate(() => changeSettings({ extendMaxVolume: true }));
    await page.locator('.INVP__extend-max-volume').waitFor({ state: 'attached' });
    assert.deepEqual(errors, []);
});

test('MAX retries one transient CORS request failure without bypassing browser CORS', async t => {
    const { page, errors } = await setup(t, initialSettings, true);
    let requests = 0;
    const url = 'https://media.example.test/retry.wav';
    await page.route(url, async route => {
        assert.equal(route.request().method(), 'HEAD');
        requests++;
        if (requests === 1) return route.abort('timedout');
        await route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
    });
    const result = await page.evaluate(url => new ExtendMaxVolumeDecorator().checkCors(url), url);
    assert.deepEqual(result, { ok: true });
    assert.equal(requests, 2);
    assert.deepEqual(errors, []);
});

test('MAX does not retry an explicit denied CORS-readable response', async t => {
    const { page, errors } = await setup(t, initialSettings, true);
    let requests = 0;
    const url = 'https://media.example.test/denied.wav';
    await page.route(url, async route => {
        requests++;
        await route.fulfill({ status: 403, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
    });
    const result = await page.evaluate(url => new ExtendMaxVolumeDecorator().checkCors(url), url);
    assert.deepEqual(result, { ok: false, reason: 'cors-http-403', retryable: false });
    assert.equal(requests, 1);
    assert.deepEqual(errors, []);
});
