// Runs the pending-entry service on a timer. Started by server.js only: tests call
// service.runOnce() directly with a controlled clock.
export function startPendingWorker({ service, intervalMs, onError = console.error }) {
  let running = false;

  const timer = setInterval(async () => {
    if (running) return; // never overlap two passes
    running = true;
    try {
      await service.runOnce();
    } catch (err) {
      onError('Pending entry worker failed:', err.message);
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref(); // the timer alone must not keep the process alive

  return { stop: () => clearInterval(timer) };
}
