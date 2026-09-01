export interface PaginationParams {
  page: number;
  pageSize: number;
  orderBy: Record<string, "asc" | "desc">;
  search?: string;
}

export function parsePagination(query: Record<string, unknown>): PaginationParams {
  const page = Math.max(1, parseInt(String(query.page ?? "1"), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(String(query.pageSize ?? "20"), 10) || 20));

  const sortRaw = String(query.sort ?? "-createdAt");
  const descending = sortRaw.startsWith("-");
  const field = sortRaw.replace(/^-/, "");
  const orderBy = { [field]: descending ? "desc" : "asc" } as Record<string, "asc" | "desc">;

  const search =
    typeof query.search === "string" && query.search.trim()
      ? query.search.trim()
      : undefined;

  return { page, pageSize, orderBy, search };
}

export function buildPaginated<T>(data: T[], total: number, params: PaginationParams) {
  return {
    data,
    total,
    page: params.page,
    pageSize: params.pageSize,
    totalPages: Math.ceil(total / params.pageSize),
  };
}

/** Case-insensitive contains filter (safe for Persian + Latin search). */
export function contains(search: string) {
  return { contains: search, mode: "insensitive" as const };
}