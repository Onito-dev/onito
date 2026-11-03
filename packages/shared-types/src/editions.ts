/** A storefront edition is identified by its catalog id, never by a client price. */
export function resolveProductEdition(payload: unknown, editionId?: string) {
  if (!editionId) return null;
  const editions = payload && typeof payload === 'object' && 'editions' in payload ? (payload as { editions?: unknown }).editions : undefined;
  const edition = Array.isArray(editions) ? editions.find((row: unknown) => row && typeof row === 'object' && (row as { id?: unknown }).id === editionId) as Record<string, unknown> | undefined : undefined;
  if (!edition || edition.inStock !== true) throw new Error('نسخهٔ انتخاب‌شده نامعتبر یا ناموجود است.');
  const modifier = Number(edition.priceModifierToman ?? 0);
  if (!Number.isSafeInteger(modifier)) throw new Error('قیمت نسخهٔ انتخاب‌شده معتبر نیست.');
  return { id: editionId, name: typeof edition.name === 'string' ? edition.name : editionId, modifier };
}
