import { describe, expect, it } from 'vitest';
import { OwnVersions } from './own-versions';

describe('OwnVersions', () => {
  async function withOwn(...versions: number[]): Promise<OwnVersions> {
    const own = new OwnVersions();
    for (const version of versions) await own.track('t1', Promise.resolve(version));
    return own;
  }

  it.each([
    ['nothing was written', [], 1],
    ['the writes answered in order', [2, 3], 3],
    ['the writes answered out of order', [3, 2], 3],
    ['someone else wrote first', [3], 1],
    ['someone else wrote in between', [2, 4], 2],
  ])('starts at version 1 when %s', async (_case, versions, latest) => {
    expect((await withOwn(...versions)).latestFrom('t1', 1)).toBe(latest);
  });

  it('keeps the tasks apart', async () => {
    expect((await withOwn(2)).latestFrom('t2', 1)).toBe(1);
  });

  it('passes the error of a failed write on and is settled after it', async () => {
    const own = new OwnVersions();
    await expect(own.track('t1', Promise.reject(new Error('offline')))).rejects.toThrow('offline');

    await own.settled('t1');
    expect(own.latestFrom('t1', 1)).toBe(1);
  });
});
