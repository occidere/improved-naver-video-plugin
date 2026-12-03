class PreserveVolumeAfterReplayDecorator extends Decorator {

    decorate(prismPlayer) {
        const video = prismPlayer.query('video');
        let volume;
        const restore = () => { if (volume !== undefined) video.volume = volume; volume = undefined; };
        const preserveVolumeAfterPlay = () => { volume = video.volume; };
        video.addEventListener('ended', preserveVolumeAfterPlay);
        video.addEventListener('play', restore);
        if (prismPlayer.isState('ended')) {
            preserveVolumeAfterPlay();
        }
        prismPlayer.attachListeners(this, { preserveVolumeAfterPlay, restore });
    }

    async clear(prismPlayer) {
        const { preserveVolumeAfterPlay, restore } = prismPlayer.getAttachedListeners(this);
        const video = prismPlayer.query('video');
        video.removeEventListener('ended', preserveVolumeAfterPlay);
        video.removeEventListener('play', restore);
        prismPlayer.detachListeners(this);
        return true;
    }
}
