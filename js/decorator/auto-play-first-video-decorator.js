class AutoPlayFirstVideoDecorator extends Decorator {

    decorate(prismPlayer) {
        if (!prismPlayer.isFirstPrismPlayer() || !prismPlayer.isState('beforePlay')) return;

        // if no user interaction -> unmute when user interacted
        const video = prismPlayer.query('video');
        const previousAutoplay = video.autoplay;
        const previousMuted = video.muted;
        const ownerDocument = prismPlayer.element.ownerDocument;
        const events = ['keydown', 'pointerdown', 'touchend'];
        const removeActivationListeners = () => {
            for (const event of events) ownerDocument.removeEventListener(event, unmute);
        };
        const unmute = event => {
            if (!event.isTrusted) return;
            video.muted = previousMuted;
            removeActivationListeners();
        };
        if (!isUserActivated() && !previousMuted) {
            video.muted = true;
            for (const event of events) ownerDocument.addEventListener(event, unmute);
        }
        video.autoplay = true;
        prismPlayer.query('playButton')?.click();
        prismPlayer.attachListeners(this, { previousAutoplay, removeActivationListeners });
    }

    async clear(prismPlayer) {
        const listeners = prismPlayer.getAttachedListeners(this);
        if (listeners) {
            prismPlayer.query('video').autoplay = listeners.previousAutoplay;
            listeners.removeActivationListeners();
        }
        prismPlayer.detachListeners(this);
        return true;
    }
}
