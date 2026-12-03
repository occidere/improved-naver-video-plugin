class ExtendMaxVolumeDecorator extends Decorator {

    static AMPLIFY_FACTOR = 2.5;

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
            const audioContext = ExtendMaxVolumeDecorator.getAudioContext();
            try {
                await audioContext.resume();
                if (!await this.prepareMedia(video, button)) {
                    this.unsupported(button);
                    return;
                }
            } catch (error) {
                console.warn(APP_NAME, error);
                this.unsupported(button);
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
                console.warn(APP_NAME, error);
                return;
            }

            this.getQualityDisplay(prismPlayer)?.remove();
        });
    }

    unsupported(button) {
        const message = '이 동영상은 음량 증폭을 지원하지 않습니다.';
        button.title = message;
        const tooltip = button.querySelector('.' + PLAYER_UI_TOOLTIP_CLASS);
        if (tooltip) tooltip.textContent = message;
    }

    async prepareMedia(video, button) {
        const src = video.currentSrc || video.src;
        if (!src) return false;
        const url = new URL(src, video.ownerDocument.location.href);
        if (url.origin === video.ownerDocument.location.origin || video.crossOrigin) return true;
        // Web Audio requires a CORS-enabled media request. For a directly
        // loaded HTTP(S) video, verify ordinary anonymous CORS access before
        // reloading under that mode; do not change unsupported sources.
        if (!['https:', 'http:'].includes(url.protocol) || video.src !== src) return false;
        try {
            const response = await fetch(src, {
                method: 'HEAD', mode: 'cors', credentials: 'omit',
                signal: AbortSignal.timeout(5000),
            });
            if (!response.ok || !button.isConnected || video.currentSrc !== src) return false;
        } catch {
            return false;
        }

        const state = {
            time: video.currentTime, volume: video.volume, rate: video.playbackRate,
            paused: video.paused, muted: video.muted, cors: video.getAttribute('crossorigin'),
        };
        try {
            video.crossOrigin = 'anonymous';
            await this.reloadMedia(video, state);
            return true;
        } catch {
            // Restore the original non-CORS load if the media server or
            // player rejects the CORS-enabled request.
            if (state.cors === null) video.removeAttribute('crossorigin');
            else video.setAttribute('crossorigin', state.cors);
            await this.reloadMedia(video, state);
            return false;
        }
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
            const timer = setTimeout(failed, 12000);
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
