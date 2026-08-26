export function delayedProgress(renderer, markup, delayMs = 250) {
    let printed = false;
    const timer = setTimeout(() => {
        printed = true;
        renderer.progress(markup);
    }, delayMs);
    timer.unref();
    return {
        complete() {
            clearTimeout(timer);
            if (printed) {
                // Progress is line-oriented rather than an animated spinner, so no erase is required.
            }
        },
    };
}
//# sourceMappingURL=progress.js.map