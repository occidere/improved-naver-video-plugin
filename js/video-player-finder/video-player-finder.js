class VideoPlayerFinder {

    callback = null;
    videoPlayers = [];

    connect(document) {
        // Each matching frame has its own content script. Observe its document
        // rather than relying on an iframe load event or the article hierarchy.
        const scan = () => {
            const elements = new Set(document.querySelectorAll('.pzp-pc'));
            this.videoPlayers = this.videoPlayers.filter(player => {
                if (elements.has(player.element) && player.element.querySelector('video') === player.query('video')) {
                    return true;
                }
                this.onRemove?.(player);
                player.dispose();
                return false;
            });
            const known = new Set(this.videoPlayers.map(player => player.element));
            for (const element of elements) {
                if (!known.has(element) && element.querySelector('video')) {
                    this.videoPlayers.push(new PrismPlayer(element));
                }
            }
            for (const player of this.videoPlayers) this.callback?.(player);
        };
        let queued = false;
        this.observer = new MutationObserver(mutations => {
            if (!mutations.some(mutation => [...mutation.addedNodes, ...mutation.removedNodes]
                .some(node => node.nodeType === Node.ELEMENT_NODE))) return;
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                scan();
            });
        });
        this.observer.observe(document, { childList: true, subtree: true });
        scan();
        return true;
    }

    // callback: (VideoPlayer) => void
    applyCallback(callback) {
        this.callback = callback;
        for (const videoPlayer of this.videoPlayers) {
            callback(videoPlayer);
        }
    }
}
