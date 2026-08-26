import type { Renderer } from "./renderer.js";

export interface ProgressHandle {
  complete(): void;
}

export function delayedProgress(renderer: Renderer, markup: string, delayMs = 250): ProgressHandle {
  let printed = false;
  const timer = setTimeout(() => {
    printed = true;
    renderer.progress(markup);
  }, delayMs);
  timer.unref();

  return {
    complete(): void {
      clearTimeout(timer);
      if (printed) {
        // Progress is line-oriented rather than an animated spinner, so no erase is required.
      }
    },
  };
}
