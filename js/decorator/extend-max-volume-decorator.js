class ExtendMaxVolumeDecorator extends Decorator {

    static AMPLIFY_FACTOR = 2.5;
    static CORS_TIMEOUT_MS = 12000;
    static MEDIA_TIMEOUT_MS = 20000;

    static audioContext;
    static gainNode;

    static getAudioContext() {
        if (this.audioContext) {
            return this.audioContext;
        }
        return this.audioContext = new AudioContext();
    }

    static getGainNode(audioContext) {
        if (this.gainNode) {
            return this.gainNode;
        }
        this.gainNode = new GainNode(audioContext, { gain: this.AMPLIFY_FACTOR });
        this.gainNode.connect(audioContext.destination);
        return this.gainNode;
    }

    async decorate(prismPlayer) {
        const volumeControl = prismPlayer.query('volumeControl');
        const button = this.createVolumeExtendButton();
        volumeControl.appendChild(button);

        button.addEventListener('click', async () => {
            if (button.disabled) return;
            const video = prismPlayer.query('video');
            button.disabled = true;
            delete button.dataset.invpMaxError;
            let audioContext;
            try {
                audioContext = ExtendMaxVolumeDecorator.getAudioContext();
                await audioContext.resume();
                const result = await this.prepareMedia(video, button);
                if (!result.ok) {
                    this.unsupported(button, result.reason, result.retryable);
                    return;
                }
            } catch (error) {
                this.unsupported(button, 'audio-or-media-error', true);
                return;
            } finally {
                button.disabled = false;
            }
            if (!button.isConnected) return;
            try {
                const gainNode = ExtendMaxVolumeDecorator.getGainNode(audioContext);
                if (!prismPlayer.source) {
                    prismPlayer.source = audioContext.createMediaElementSource(video);
                }
                prismPlayer.source.disconnect();
                prismPlayer.source.connect(gainNode);
            } catch (error) {
                this.unsupported(button, 'audio-graph-error', true);
                return;
            }

            this.getQualityDisplay(prismPlayer)?.remove();
        });
    }

    unsupported(button, reason, retryable = false) {
        button.dataset.invpMaxError = reason;
        const message = retryable ? '음량 증폭 준비에 실패했습니다. 잠시 후 다시 시도해 주세요.'
            : '이 동영상은 음량 증폭을 지원하지 않습니다.';
        button.title = message;
        const tooltip = button.querySelector('.' + PLAYER_UI_TOOLTIP_CLASS);
        if (tooltip) tooltip.textContent = message;
    }

    async prepareMedia(video, button) {
        const src = video.currentSrc || video.src;
        if (!src) return { ok: false, reason: 'source-not-ready', retryable: true };
        const url = new URL(src, video.ownerDocument.location.href);
        if (url.origin === video.ownerDocument.location.origin || video.crossOrigin) return { ok: true };
        // Web Audio requires a CORS-enabled media request. For a directly
        // loaded HTTP(S) video, verify ordinary anonymous CORS access before
        // reloading under that mode; do not change unsupported sources.
        if (!['https:', 'http:'].includes(url.protocol) || video.src !== src) {
            return { ok: false, reason: 'unsupported-source' };
        }
        const cors = await this.checkCors(src);
        if (!cors.ok) return cors;
        if (!button.isConnected || video.currentSrc !== src) {
            return { ok: false, reason: 'source-changed', retryable: true };
        }

        const state = {
            time: video.currentTime, volume: video.volume, rate: video.playbackRate,
            paused: video.paused, muted: video.muted, cors: video.getAttribute('crossorigin'),
        };
        try {
            video.crossOrigin = 'anonymous';
            await this.reloadMedia(video, state);
            return { ok: true };
        } catch {
            // Restore the original non-CORS load if the media server or
            // player rejects the CORS-enabled request.
            if (state.cors === null) video.removeAttribute('crossorigin');
            else video.setAttribute('crossorigin', state.cors);
            await this.reloadMedia(video, state);
            return { ok: false, reason: 'cors-media-reload-failed', retryable: true };
        }
    }

    async checkCors(src) {
        // A CDN may time out or return a temporary server error. Retry
        // once using exactly the same CORS mode, never bypassing a denial.
        let result;
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const response = await fetch(src, {
                    method: 'HEAD', mode: 'cors', credentials: 'omit',
                    signal: AbortSignal.timeout(ExtendMaxVolumeDecorator.CORS_TIMEOUT_MS),
                });
                if (response.ok) return { ok: true };
                result = { ok: false, reason: 'cors-http-' + response.status, retryable: response.status >= 500 };
                if (!result.retryable) return result;
            } catch (error) {
                // Fetch deliberately does not distinguish CORS rejection
                // from network failure; never treat this as permission.
                result = { ok: false, reason: error.name === 'TimeoutError' ? 'cors-timeout' : 'cors-request-failed', retryable: true };
            }
            if (attempt === 0) await sleep(300);
        }
        return result;
    }

    async reloadMedia(video, state) {
        await new Promise((resolve, reject) => {
            const cleanup = () => {
                clearTimeout(timer);
                video.removeEventListener('canplay', loaded);
                video.removeEventListener('error', failed);
            };
            const loaded = () => { cleanup(); resolve(); };
            const failed = () => { cleanup(); reject(new Error('Media reload failed')); };
            const timer = setTimeout(failed, ExtendMaxVolumeDecorator.MEDIA_TIMEOUT_MS);
            video.addEventListener('canplay', loaded, { once: true });
            video.addEventListener('error', failed, { once: true });
            video.load();
        });
        video.currentTime = Number.isFinite(video.duration) ? Math.min(state.time, video.duration) : state.time;
        video.volume = state.volume;
        video.playbackRate = state.rate;
        video.muted = state.muted;
        if (state.paused) video.pause();
        else await video.play();
    }

    async clear(prismPlayer) {
        // reconnect source
        if (prismPlayer.source) {
            const audioContext = ExtendMaxVolumeDecorator.getAudioContext();
            prismPlayer.source.disconnect();
            prismPlayer.source.connect(audioContext.destination);
        }

        this.getQualityDisplay(prismPlayer)?.remove();
        return true;
    }

    createVolumeExtendButton() {
        const button = document.createElement('button');
              button.classList.add(PLAYER_BUTTON_CLASS,
                                   PLAYER_UI_BUTTON_CLASS, // for compatible
                                   APP_UI_BUTTON_CLASS,
                                   APP_EXTEND_MAX_VOLUME_CLASS);
        const tooltip = document.createElement('span');
              tooltip.classList.add(PLAYER_UI_TOOLTIP_CLASS,
                                    PLAYER_UI_TOOLTIP_TOP_CLASS);
              tooltip.textContent = '볼륨 키우기';
              button.appendChild(tooltip);
        const label = document.createElement('span');
              label.classList.add(APP_UI_LABEL_CLASS);
              label.textContent = 'MAX';
              button.appendChild(label);
        return button;
    }

    getQualityDisplay(prismPlayer) {
        return prismPlayer.element.querySelector('button.' + APP_EXTEND_MAX_VOLUME_CLASS);
    }
}
