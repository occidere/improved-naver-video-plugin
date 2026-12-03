class LeftRightShortcutDecorator extends Decorator {

    static timeNumber; // float

    static {
        this.updateTimeNumber();
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'sync' && 'timeNumber' in changes) {
                this.timeNumber = parseFloat(changes.timeNumber.newValue);
            }
        });
    }

    static async updateTimeNumber() {
        const settings = await chrome.storage.sync.get('timeNumber');
        this.timeNumber = parseFloat(settings['timeNumber']);
    }

    decorate(prismPlayer) {
        const playerKeyDownListener = (event) => {
            if (!event.isTrusted) return;
            if (event.code !== 'KeyJ' && event.code !== 'KeyL') return;
            const video = prismPlayer.query('video');
            const amount = LeftRightShortcutDecorator.timeNumber;
            if (!Number.isFinite(amount)) return;
            if (event.code === 'KeyJ') {
                video.currentTime -= amount;
            } else if (event.code === 'KeyL') {
                video.currentTime += amount;
            }
        };
        prismPlayer.element.addEventListener('keydown', playerKeyDownListener);

        prismPlayer.attachListeners(this, { playerKeyDownListener });
    }

    async clear(prismPlayer) {
        const { playerKeyDownListener } = prismPlayer.getAttachedListeners(this);

        prismPlayer.element.removeEventListener('keydown', playerKeyDownListener);

        prismPlayer.detachListeners(this);
        return true;
    }
}
