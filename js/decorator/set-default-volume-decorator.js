class SetDefaultVolumeDecorator extends Decorator {

    // can be decorated any time
    decorate(prismPlayer) {
        let active = true;
        const applyVolume = async () => {
            const settings = await chrome.storage.sync.get(['defaultVolume']);
            const volume = Number.parseFloat(settings.defaultVolume);
            if (active && prismPlayer.loaded && Number.isFinite(volume)) {
                prismPlayer.query('video').volume = Math.max(0, Math.min(1, prismPlayer._maxVolume * volume));
            }
        };
        prismPlayer.addEventListener('firstloaded', applyVolume, { once: true });
        applyVolume();
        prismPlayer.attachListeners(this, { applyVolume, cancel: () => { active = false; } });
    }

    async clear(prismPlayer) {
        const { applyVolume, cancel } = prismPlayer.getAttachedListeners(this);
        cancel();
        prismPlayer.removeEventListener('firstloaded', applyVolume);
        prismPlayer.detachListeners(this);
        return true;
    }
}
