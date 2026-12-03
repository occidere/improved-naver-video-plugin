class QualityDisplayDecorator extends Decorator {

    async decorate(prismPlayer) {
        // create display
        const qualityDisplay = this.createQualityDisplay();
        const bottomRightButtons = prismPlayer.query('bottomRightButtons');
        const settingButton = prismPlayer.query('settingButton');
        bottomRightButtons.insertBefore(qualityDisplay, settingButton);

        // show setting pane when clicked
        qualityDisplay.addEventListener('click', async () => {
            if (prismPlayer.isState('qualitySettingPaneVisible')) {
                prismPlayer.element.click(); // close setting pane
            } else {
                await sleep(10);
                prismPlayer.query('qualitySettingMenu')?.click(); // open setting pane
            }
        });

        const video = prismPlayer.query('video');
        const refresh = () => {
            const selected = [...prismPlayer.getQualitySettingItems()].find(li => this.isSettingItemChecked(li));
            const text = this.getQualitySettingItemSpan(selected)?.textContent
                || (video.videoHeight ? video.videoHeight + 'p' : '—');
            this.setText(qualityDisplay, text);
        };
        const observer = new MutationObserver(refresh);
        observer.observe(prismPlayer.element, {
            subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'aria-checked']
        });
        video.addEventListener('resize', refresh);
        refresh();
        prismPlayer.attachListeners(this, { observer, refresh, qualityDisplay });
    }

    async clear(prismPlayer) {
        const { observer, refresh, qualityDisplay } = prismPlayer.getAttachedListeners(this);
        observer.disconnect();
        prismPlayer.query('video').removeEventListener('resize', refresh);
        qualityDisplay.remove();

        prismPlayer.detachListeners(this);
        return true;
    }

    createQualityDisplay() {
        const button = document.createElement('button');
              button.classList.add(PLAYER_BUTTON_CLASS,
                                   PLAYER_UI_BUTTON_CLASS, // for compatible
                                   APP_UI_BUTTON_CLASS,
                                   APP_QUALITY_DISPLAY_CLASS);
        const tooltip = document.createElement('span');
              tooltip.classList.add(PLAYER_UI_TOOLTIP_CLASS,
                                    PLAYER_UI_TOOLTIP_TOP_CLASS);
              tooltip.textContent = '해상도 변경';
              button.appendChild(tooltip);
        const span = document.createElement('span');
              span.classList.add(QUALITY_SETTING_ITEM_SPAN_CLASS,
                                 APP_UI_LABEL_CLASS);
              button.appendChild(span);
        return button;
    }

    getQualityDisplay(prismPlayer) {
        return prismPlayer.element.querySelector('button.' + APP_QUALITY_DISPLAY_CLASS);
    }

    setText(qualityDisplay, qualityText) {
        const span = this.getQualitySettingItemSpan(qualityDisplay);
        const text = qualityText.trim();
        if (span.textContent !== text) span.textContent = text;
    }

    setTextFromItem(qualityDisplay, li) {
        const span = this.getQualitySettingItemSpan(li);
        const qualityText = span.textContent;
        this.setText(qualityDisplay, qualityText);
    }

    isQualitySettingItemAuto(li) {
        const span = this.getQualitySettingItemSpan(li);
        return span.textContent.includes('자동');
    }

    getQualitySettingItemSpan(el) {
        return el?.querySelector('span.' + QUALITY_SETTING_ITEM_SPAN_CLASS + ', span.pzp-pc-ui-setting-quality-item__prefix');
    }

    isSettingItemChecked(li) {
        return li.classList.contains(CHECKED_SETTING_ITEM_CLASS) || li.classList.contains('pzp-pc-ui-setting-item--checked') || li.getAttribute('aria-checked') === 'true';
    }
}
