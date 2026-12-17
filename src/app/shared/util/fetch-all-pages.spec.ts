import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages, PageResult } from './fetch-all-pages';

/** A fake server with ids r00001… that answers at most `maxRows` rows after the given id. */
function server(total: number, maxRows: number) {
  const ids = Array.from({ length: total }, (_, i) => `r${String(i + 1).padStart(5, '0')}`);
  return vi.fn((afterId: string | null): Promise<PageResult<{ id: string }>> => {
    const rest = ids.filter((id) => afterId === null || id > afterId);
    return Promise.resolve({ data: rest.slice(0, maxRows).map((id) => ({ id })), error: null });
  });
}

describe('fetchAllPages', () => {
  it('loads a list that fits one page', async () => {
    expect(await fetchAllPages(server(3, 1000))).toHaveLength(3);
  });

  it('keeps going past full pages until an empty one', async () => {
    const fetchPage = server(2500, 1000);

    expect(await fetchAllPages(fetchPage)).toHaveLength(2500);
    expect(fetchPage).toHaveBeenCalledTimes(4);
  });

  it('does not stop on a short page: the server may cut pages shorter than asked', async () => {
    expect(await fetchAllPages(server(1200, 500))).toHaveLength(1200);
  });

  it('stops when the load is no longer wanted', async () => {
    const fetchPage = server(2500, 1000);

    await fetchAllPages(fetchPage, () => false);

    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('throws the error of a page', async () => {
    const failing = vi
      .fn()
      .mockResolvedValueOnce({ data: [{ id: 'r00001' }], error: null })
      .mockResolvedValueOnce({ data: null, error: new Error('offline') });

    await expect(fetchAllPages(failing)).rejects.toThrow('offline');
  });
});
