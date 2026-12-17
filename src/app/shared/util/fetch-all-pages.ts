/** Rows per request. At most the server's `max_rows` (1000 in supabase/config.jsonc and hosted). */
export const PAGE_SIZE = 1000;

export interface PageResult<T> {
  data: T[] | null;
  error: unknown;
}

/**
 * Loads every row of a list in pages. The server answers at most `max_rows` rows and cuts the
 * rest without an error, so one request showed only the first 1000 tasks or contacts.
 * - Pages follow the primary key: each page starts after the last id of the one before, so a
 *   row deleted during the load never pushes another row out of view, as an offset would
 * - The load ends on an empty page, not on a short one: a server with a lower `max_rows`
 *   returns short pages that are not the last
 * @param fetchPage - Fetches up to {@link PAGE_SIZE} rows ordered by id, after `afterId`.
 * @param shouldContinue - Checked after each page; `false` (another user signed in) stops it.
 * @throws The first error a page returns.
 */
export async function fetchAllPages<T extends { id: string }>(
  fetchPage: (afterId: string | null) => PromiseLike<PageResult<T>>,
  shouldContinue: () => boolean = () => true,
): Promise<T[]> {
  const rows: T[] = [];
  let afterId: string | null = null;
  for (;;) {
    const { data, error } = await fetchPage(afterId);
    if (error) throw error;
    if (!data?.length || !shouldContinue()) return [...rows, ...(data ?? [])];
    rows.push(...data);
    afterId = data[data.length - 1].id;
  }
}
