async function installedWorker(context) {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15000 });
    // onInstalled writes default settings asynchronously, after the worker
    // starts. Do not let test overrides race with that initial write.
    await worker.evaluate(async () => {
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
            const settings = await chrome.storage.sync.get(null);
            if (settings.enableApp === true && typeof settings.autoPlayFirstVideo === 'boolean'
                && typeof settings.autoPauseLastVideo === 'boolean' && settings.timeNumber !== undefined) return;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error('Extension default settings were not initialized');
    });
    return worker;
}

module.exports = { installedWorker };
