class PreciseVolumeShortcutDecorator extends Decorator {

    static PRECISE_FACTOR = 1 / 4;

    static volumeNumber; // int
    static isMorePreciseMode; // boolean

    static {
        this.updateVolumeNumber();
        this.updateVolumeAddMode();
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'sync') return;
            if ('volumeNumber' in changes) this.volumeNumber = parseInt(changes.volumeNumber.newValue);
            if ('morePreciseInLowVolume' in changes) this.isMorePreciseMode = changes.morePreciseInLowVolume.newValue;
        });
    }

    static async updateVolumeNumber() {
        const settings = await chrome.storage.sync.get('volumeNumber');
        this.volumeNumber = parseInt(settings['volumeNumber']);
    }

    static async updateVolumeAddMode() {
        const settings = await chrome.storage.sync.get('morePreciseInLowVolume');
        this.isMorePreciseMode = settings['morePreciseInLowVolume'];
    }

    decorate(prismPlayer) {
        const video = prismPlayer.query('video');
        const ownerWindow = prismPlayer.element.ownerDocument.defaultView;
        const playerKeyDownListener = (event) => {
            if (!event.isTrusted) return;
            if (event.code !== 'ArrowUp' && event.code !== 'ArrowDown') return;
            if (!prismPlayer.element.contains(event.target)) return;
            if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
            const amount = PreciseVolumeShortcutDecorator.volumeNumber;
            if (!Number.isFinite(amount)) return;
            // Prism also handles these keys. Capture the event before the
            // native handler so rapid presses use the actual current volume.
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.code === 'ArrowUp') {
                this.addVolume(prismPlayer, video.volume, amount);
            } else if (event.code === 'ArrowDown') {
                this.addVolume(prismPlayer, video.volume, -amount);
            }
        };
        ownerWindow.addEventListener('keydown', playerKeyDownListener, true);

        prismPlayer.attachListeners(this, { playerKeyDownListener, ownerWindow });
    }

    async clear(prismPlayer) {
        const { playerKeyDownListener, ownerWindow } = prismPlayer.getAttachedListeners(this);

        ownerWindow.removeEventListener('keydown', playerKeyDownListener, true);

        prismPlayer.detachListeners(this);
        return true;
    }

    // currentVolume: float
    // amount: int - percentage with regard to max volume
    addVolume(prismPlayer, currentVolume, amount) {
        const maxVolume = prismPlayer._maxVolume || 1;
        if (!Number.isFinite(amount)) return;
        let diffVolumeRatio = amount / 100;
        if (PreciseVolumeShortcutDecorator.isMorePreciseMode) {
            diffVolumeRatio = this.getDiffVolumeRatioInMorePreciseMode(diffVolumeRatio, currentVolume / maxVolume);
        }
        let volume = currentVolume + maxVolume * diffVolumeRatio;
        volume = Math.max(volume, 0);         // volume >= 0
        volume = Math.min(volume, maxVolume); // volume <= maxVolume
        prismPlayer.query('video').volume = volume;
    }

    // more precise in low volume (minimum diffVolumeRatio * PRECISE_FACTOR)
    getDiffVolumeRatioInMorePreciseMode(diffVolumeRatio, currentVolumeRatio) {
        const c = PreciseVolumeShortcutDecorator.PRECISE_FACTOR;
        const k = Math.abs(diffVolumeRatio);
        if (diffVolumeRatio > 0) {
            return k * ((1 - c) / (1 - k) * currentVolumeRatio + c);
        } else {
            return -k * ((1 - c) * currentVolumeRatio + c * (1 - k)) / (1 - c * k);
        }
    }
}
