type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Supabase silently caps a response at 1,000 rows. The query needs a stable order. */
export async function readPages<T>(fetchPage: (from: number, to: number) => Page<T>) {
  const size = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await fetchPage(from, from + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}
