/**
 * Every storage format an Iranian mobile may sit under in `users.phone`.
 *
 * Customers type — and the API canonicalises to — `09xxxxxxxxx`, but rows
 * that came in from the previous site / a SQL export kept whatever shape they
 * were written in: `98912…`, `+98912…`, `00989…`, `912…`. Looking a number up
 * as an exact string made every one of those accounts invisible to login.
 */
export function phoneStorageVariants(phone: string): string[] {
  const digits = phone.replace(/[\s\-().+]/g, "");
  const national = /^(?:0098|98|0)?(9\d{9})$/.exec(digits)?.[1];
  if (!national) return [phone];
  return [
    ...new Set([phone, national, `0${national}`, `98${national}`, `+98${national}`, `0098${national}`]),
  ];
}
