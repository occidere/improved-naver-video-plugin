async function init() {
    const finder = new VideoPlayerFinder();
    const settings = await chrome.storage.sync.get(null);
    const reconcile = player => reconcilePlayer(player, settings);
    finder.onRemove = player => {
        player.removed = true;
        reconcilePlayer(player, settings);
    };
    finder.applyCallback(reconcile);
    finder.connect(document);
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') return;
        for (const [key, change] of Object.entries(changes)) settings[key] = change.newValue;
        if ('defaultVolume' in changes) {
            for (const player of finder.videoPlayers) {
                if (settings.enableApp && settings.setDefaultVolume && player.decorated.SetDefaultVolumeDecorator) {
                    player.listeners.SetDefaultVolumeDecorator?.applyVolume();
                }
            }
        }
        finder.applyCallback(reconcile);
    });
}

// [ [decorator, isEnabled], ... ]
function getDecorators(settings) {
    return [
                [new QualityDisplayDecorator, settings['qualityDisplay']],
                [new SelectMaxQualityDecorator, settings['selectMaxQuality']],
                [new PlaybackRateDisplayDecorator, settings['playbackRateDisplay']],
                [new DividePlaybackRateDecorator, settings['dividePlaybackRate']],
                [new PlaybackRateShortcutDecorator, settings['dividePlaybackRate']],
                [new AutoPlayFirstVideoDecorator, settings['autoPlayFirstVideo']],
                [new AutoPauseLastVideoDecorator, settings['autoPauseLastVideo']],
                [new FixMouseActionDecorator, settings['fixMouseAction']],
                [new HideSettingButtonDecorator, settings['hideSettingButton']],
                [new EasyOpenVolumeSliderDecorator, settings['easyOpenVolumeSlider']],
                [new ExtendVolumeSliderDecorator, settings['extendVolumeSlider']],
                [new RemoveVolumeSliderAnimationDecorator, settings['removeVolumeSliderAnimation']],
                [new PreciseVolumeShortcutDecorator, settings['preciseVolumeShortcut']],
                [new ExtendMaxVolumeDecorator, settings['extendMaxVolume']],
                [new SetDefaultVolumeDecorator, settings['setDefaultVolume']],
                [new LeftRightShortcutDecorator, settings['leftRightShortcut']],
                [new PreserveVolumeAfterReplayDecorator, settings['setDefaultVolume']
                                                      || settings['extendMaxVolume']
                                                      || settings['preciseVolumeShortcut']],
    ];
}

const requiredControls = {
    QualityDisplayDecorator: ['bottomRightButtons', 'settingButton'],
    PlaybackRateDisplayDecorator: ['bottomRightButtons', 'settingButton'],
    DividePlaybackRateDecorator: ['playbackRateSettingMenu'],
    HideSettingButtonDecorator: ['settingButton'],
    EasyOpenVolumeSliderDecorator: ['bottomButtons'],
    ExtendVolumeSliderDecorator: ['volumeControl'],
    RemoveVolumeSliderAnimationDecorator: ['volumeControl'],
    ExtendMaxVolumeDecorator: ['volumeControl'],
    FixMouseActionDecorator: ['playButton'],
    AutoPlayFirstVideoDecorator: ['playButton'],
};

function reconcilePlayer(player, settings) {
    for (const [decorator, enabled] of getDecorators(settings)) {
        const name = decorator.constructor.name;
        const desired = !player.removed && settings.enableApp && enabled;
        if (player.decorated[name] === 'pending') continue;
        if (desired && !player.decorated[name]) {
            if (requiredControls[name]?.some(key => !player.query(key))) continue;
            if (name === 'SelectMaxQualityDecorator' && !player.getQualitySettingItems().length) continue;
            if (name === 'DividePlaybackRateDecorator' &&
                !['0.5x', '1.0x', '1.5x', '2.0x'].every(rate => [...player.queryAll('playbackRateSettingItems')]
                    .some(item => item.querySelector('span.' + PLAYBACK_RATE_SETTING_ITEM_SPAN_CLASS)?.textContent.includes(rate)))) continue;
            player.decorated[name] = 'pending';
            Promise.resolve().then(() => decorator.decorate(player)).then(result => {
                if (result === false) {
                    delete player.decorated[name];
                    return;
                }
                player.decorated[name] = true;
                reconcilePlayer(player, settings);
            }).catch(error => {
                delete player.decorated[name];
                console.warn(APP_NAME, name, error);
            });
        } else if (!desired && player.decorated[name]) {
            player.decorated[name] = 'pending';
            Promise.resolve().then(() => decorator.clear(player)).then(() => {
                delete player.decorated[name];
                reconcilePlayer(player, settings);
            }).catch(error => {
                delete player.decorated[name];
                console.warn(APP_NAME, name, error);
            });
        }
    }
}

init();
