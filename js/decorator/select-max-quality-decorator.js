class SelectMaxQualityDecorator extends Decorator {

    decorate(prismPlayer) {
        const ranked = [...prismPlayer.getQualitySettingItems()]
            .map(item => ({ item, height: Number((this.getQualitySettingItemSpan(item)?.textContent || item.textContent).match(/(\d+)\s*p\b/i)?.[1]) }))
            .filter(({ item, height }) => height > 0 && !this.isQualitySettingItemAuto(item) && item.getAttribute('aria-disabled') !== 'true')
            .sort((a, b) => b.height - a.height);
        if (!ranked.length) return false;
        ranked[0].item.click();
    }

    async clear() {
        return true;
    }

    isQualitySettingItemAuto(li) {
        const span = this.getQualitySettingItemSpan(li);
        return /자동|auto/i.test(span?.textContent || li.textContent);
    }

    getQualitySettingItemSpan(li) {
        return li.querySelector('span.' + QUALITY_SETTING_ITEM_SPAN_CLASS + ', span.pzp-pc-ui-setting-quality-item__prefix');
    }
}
