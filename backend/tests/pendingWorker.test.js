import { afterEach, describe, expect, it } from 'vitest';
import { startPendingWorker } from '../src/jobs/pendingWorker.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let worker;
afterEach(() => worker?.stop());

describe('startPendingWorker', () => {
  it('runs the service on every tick', async () => {
    let runs = 0;
    worker = startPendingWorker({
      service: { runOnce: async () => (runs += 1) },
      intervalMs: 10,
    });
    await wait(60);
    expect(runs).toBeGreaterThanOrEqual(3);
  });

  it('never overlaps two passes, even when one takes longer than the interval', async () => {
    let active = 0;
    let maxActive = 0;
    let runs = 0;
    worker = startPendingWorker({
      service: {
        runOnce: async () => {
          runs += 1;
          active += 1;
          maxActive = Math.max(maxActive, active);
          await wait(40);
          active -= 1;
        },
      },
      intervalMs: 5,
    });
    await wait(150);
    expect(maxActive).toBe(1);
    expect(runs).toBeGreaterThanOrEqual(2);
  });

  it('survives a failing pass, reports it, and keeps going', async () => {
    const errors = [];
    let runs = 0;
    worker = startPendingWorker({
      service: {
        runOnce: async () => {
          runs += 1;
          if (runs === 1) throw new Error('database hiccup');
        },
      },
      intervalMs: 10,
      onError: (...args) => errors.push(args.join(' ')),
    });
    await wait(80);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('database hiccup');
    expect(runs).toBeGreaterThanOrEqual(3); // it did not die after the first failure
  });

  it('stops when told to', async () => {
    let runs = 0;
    worker = startPendingWorker({
      service: { runOnce: async () => (runs += 1) },
      intervalMs: 10,
    });
    await wait(40);
    worker.stop();
    const atStop = runs;
    await wait(60);
    expect(runs).toBe(atStop);
  });
});
