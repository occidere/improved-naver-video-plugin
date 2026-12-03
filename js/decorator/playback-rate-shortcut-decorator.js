class PlaybackRateShortcutDecorator extends Decorator {

    decorate(prismPlayer) {
        const playerKeyDownListener = (event) => {
            if (!event.isTrusted) return;
            if (event.code !== 'BracketLeft' && event.code !== 'BracketRight' && event.code !== 'Backslash') return;
            if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
            const items = [...prismPlayer.queryAll('playbackRateSettingItems')]
                .map(item => ({ item, rate: parseFloat(this.getPlaybackRateSettingItemSpan(item)?.textContent) }))
                .filter(({ rate }) => Number.isFinite(rate))
                .sort((a, b) => a.rate - b.rate);
            // The native player's checked class can lag behind an actual
            // rate change. Use the media element as the source of truth.
            const currentRate = prismPlayer.query('video').playbackRate;
            let next;
            if (event.code === 'BracketLeft') {
                next = items.findLast(({ rate }) => rate < currentRate - .01);
            } else if (event.code === 'BracketRight') {
                next = items.find(({ rate }) => rate > currentRate + .01);
            } else if (event.code === 'Backslash') {
                next = items.find(({ rate }) => Math.abs(rate - 1) < .01);
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            next?.item.click();
        };
        prismPlayer.element.addEventListener('keydown', playerKeyDownListener, true);

        prismPlayer.attachListeners(this, { playerKeyDownListener });
    }

    async clear(prismPlayer) {
        const { playerKeyDownListener } = prismPlayer.getAttachedListeners(this);

        prismPlayer.element.removeEventListener('keydown', playerKeyDownListener, true);

        prismPlayer.detachListeners(this);
        return true;
    }

    getCheckedSettingItemIndex(lis) {
        for (let index = 0; index < lis.length; index++) {
            if (this.isSettingItemChecked(lis[index])) {
                return index;
            }
        }
    }

    isSettingItemChecked(li) {
        return li.classList.contains(CHECKED_SETTING_ITEM_CLASS);
    }

    getPlaybackRateSettingItemByText(lis, playbackRateText) {
        for (const li of lis) {
            const span = this.getPlaybackRateSettingItemSpan(li);
            if (span?.textContent.includes(playbackRateText)) {
                return li;
            }
        }
    }

    getPlaybackRateSettingItemSpan(li) {
        return li.querySelector('span.' + PLAYBACK_RATE_SETTING_ITEM_SPAN_CLASS);
    }
}
