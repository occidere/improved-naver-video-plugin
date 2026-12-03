class AutoPlayFirstVideoDecorator extends Decorator {

    decorate(prismPlayer) {
        if (!prismPlayer.isFirstPrismPlayer() || !prismPlayer.isState('beforePlay')) return;

        // if no user interaction -> unmute when user interacted
        const video = prismPlayer.query('video');
        const previousAutoplay = video.autoplay;
        const previousMuted = video.muted;
        const ownerDocument = prismPlayer.element.ownerDocument;
        const documents = [ownerDocument];
        // A same-origin article iframe may be surrounded by a top-level
        // page. A click in either document should count as activation.
        let current = ownerDocument.defaultView;
        while (current && current.parent !== current) {
            try {
                current = current.parent;
                documents.push(current.document);
            } catch {
                break;
            }
        }
        const events = ['keydown', 'pointerdown', 'touchend'];
        const mediaEvents = ['volumechange', 'loadedmetadata', 'play'];
        // Automatic playback itself is not a request to make sound. Even
        // a page with sticky activation should start muted until fresh input.
        let awaitingActivation = true;
        const enforceMute = () => {
            if (awaitingActivation && !video.muted) video.muted = true;
        };
        const removeActivationListeners = () => {
            for (const doc of documents) {
                for (const event of events) doc.removeEventListener(event, unmute, true);
            }
            for (const event of mediaEvents) video.removeEventListener(event, enforceMute);
        };
        const unmute = event => {
            if (!event.isTrusted) return;
            awaitingActivation = false;
            video.muted = previousMuted;
            removeActivationListeners();
        };
        if (awaitingActivation) {
            // The native player initializes audio during media load and
            // may reset muted. Keep autoplay muted until a real input event.
            for (const event of mediaEvents) video.addEventListener(event, enforceMute);
            for (const doc of documents) {
                for (const event of events) doc.addEventListener(event, unmute, true);
            }
            enforceMute();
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
