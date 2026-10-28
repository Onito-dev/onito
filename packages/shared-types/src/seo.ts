/** Editorial checks shared by the admin form and catalog report; these are not Google scores. */
export interface SeoProduct {
  id?: string; slug?: string; titleFa?: string; titleEn?: string; status?: string; productType?: string;
  seoTitle?: string | null; seoDescription?: string | null; ogImageUrl?: string | null;
  shortDescriptionFa?: string | null; descriptionFa?: string | null; coverUrl?: string | null;
  categories?: string[]; mechanisms?: string[]; categoryNames?: unknown; mechanismNames?: unknown;
  featuresFa?: unknown; contentsListFa?: unknown;
  minPlayers?: number | null; maxPlayers?: number | null; minPlaytimeMin?: number | null; maxPlaytimeMin?: number | null;
  priceToman?: number; publisher?: { status?: string } | null;
}

export function seoPlainText(value = ''): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*`_>]/g, '')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim();
}

export function seoExcerpt(value = '', max = 170): string {
  const text = seoPlainText(value);
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

export function seoNormalize(value = '') {
  return seoPlainText(value).normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c]+/g, ' ').trim().toLowerCase();
}

export function seoImageUrl(value: string | null | undefined, origin: string): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value.trim(), origin);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

export function productSeoPreview(product: SeoProduct) {
  return {
    title: product.seoTitle?.trim() || `خرید ${product.titleFa || 'بازی رومیزی'} | اونیتو`,
    description: seoExcerpt(product.seoDescription?.trim() || product.shortDescriptionFa || product.descriptionFa || `مشخصات، قیمت و موجودی بازی ${product.titleFa || ''} در فروشگاه اونیتو.`),
    path: `/shop/${encodeURIComponent(product.slug || product.id || '')}`,
  };
}

export type SeoIssue = { code: string; severity: 'error' | 'warning' | 'suggestion'; title: string; action: string };
export function analyzeProductSeo(product: SeoProduct, catalog: SeoProduct[] = []): SeoIssue[] {
  const issues: SeoIssue[] = [];
  const add = (code: string, severity: SeoIssue['severity'], title: string, action: string) => issues.push({ code, severity, title, action });
  const body = seoPlainText(product.descriptionFa || '');
  const preview = productSeoPreview(product);
  if (!product.titleFa?.trim()) add('title', 'error', 'عنوان محصول خالی است', 'نام دقیق و نسخه بازی را وارد کنید.');
  if (!product.slug) add('slug', 'error', 'آدرس محصول کامل نیست', 'اسلاگ یکتا وارد کنید؛ آدرس قبلی هنگام تغییر نگهداری می‌شود.');
  if (!product.coverUrl || product.coverUrl.includes('placeholder')) add('image', 'error', 'تصویر اصلی واقعی ثبت نشده', 'تصویر واقعی همین نسخه بازی را بارگذاری کنید.');
  if (!body) add('body', 'error', 'توضیح کامل محصول خالی است', 'درباره تجربه بازی، مخاطب و مشخصات همین نسخه توضیح بنویسید.');
  if (!product.shortDescriptionFa?.trim()) add('summary', 'warning', 'خلاصه محصول خالی است', 'یک خلاصه روشن و کوتاه از تجربه و مخاطب بازی بنویسید.');
  if ((product.shortDescriptionFa?.length || 0) > 350) add('summary-length', 'suggestion', 'خلاصه محصول طولانی است', 'بخش‌های توضیحی را به متن کامل منتقل کنید؛ این پیشنهاد تحریری است.');
  if (preview.title.length > 80) add('title-length', 'suggestion', 'عنوان نتیجه جست‌وجو طولانی است', 'نام بازی و نسخه را نگه دارید و عبارت‌های کم‌اهمیت را کوتاه کنید.');
  if (preview.description.length < 70 || (product.seoDescription?.length || 0) > 200) add('description-length', 'suggestion', 'توضیح نتیجه جست‌وجو نیاز به بازبینی دارد', 'خلاصه‌ای خوانا و اختصاصی بنویسید؛ طول متن معیار قطعی رتبه نیست.');
  if (!(product.categories || (Array.isArray(product.categoryNames) ? product.categoryNames : [])).length) add('categories', 'warning', 'دسته‌بندی ثبت نشده', 'دسته‌های مرتبط را در فرم محصول وارد کنید.');
  if (!(product.mechanisms || (Array.isArray(product.mechanismNames) ? product.mechanismNames : [])).length) add('mechanisms', 'warning', 'مکانیزم بازی ثبت نشده', 'مکانیزم‌های تأییدشده همین بازی را وارد کنید.');
  if (body.length > 700 && !/^#{1,4}\s/m.test(product.descriptionFa || '')) add('headings', 'suggestion', 'متن بلند تیتر معنایی ندارد', 'بخش‌های متن را با تیترهای Markdown مثل # تجربه بازی مشخص کنید.');
  if (!Array.isArray(product.featuresFa) || !product.featuresFa.length) add('features', 'warning', 'ویژگی‌های محصول خالی است', 'ویژگی‌های واقعی این نسخه را ثبت کنید.');
  if (!Array.isArray(product.contentsListFa) || !product.contentsListFa.length) add('contents', 'warning', 'محتویات جعبه خالی است', 'محتویات نسخه فروخته‌شده را بر اساس اطلاعات ناشر وارد کنید.');
  for (const [key, from, to, label] of [['players', product.minPlayers, product.maxPlayers, 'تعداد بازیکن'], ['playtime', product.minPlaytimeMin, product.maxPlaytimeMin, 'زمان بازی']] as const) {
    if ((typeof from === 'number' && from < 1) || (typeof to === 'number' && to < 1) || (typeof from === 'number' && typeof to === 'number' && from > to)) add(key, 'error', `بازه ${label} ناسازگار است`, 'حداقل و حداکثر را با اطلاعات ناشر تطبیق دهید.');
    else if (from == null || to == null) add(`${key}-missing`, 'warning', `${label} کامل نیست`, 'مشخصات تأییدشده ناشر را ثبت کنید.');
  }
  if (product.status === 'active' && product.productType !== 'coming_soon' && !(Number(product.priceToman) > 0)) add('price', 'error', 'قیمت محصول فعال معتبر نیست', 'قیمت واقعی را بررسی کنید.');
  const others = catalog.filter(other => other !== product && (!product.id || other.id !== product.id));
  if (others.some(other => seoNormalize(productSeoPreview(other).title) === seoNormalize(preview.title))) add('duplicate-title', 'warning', 'عنوان نتیجه جست‌وجو تکراری است', 'نام و تفاوت نسخه محصول را در عنوان مشخص کنید.');
  if (others.some(other => seoNormalize(productSeoPreview(other).description) === seoNormalize(preview.description))) add('duplicate-description', 'warning', 'توضیح نتیجه جست‌وجو تکراری است', 'توضیحی مختص همین محصول بنویسید.');
  if (body.length > 100 && others.some(other => seoNormalize(other.descriptionFa || '') === seoNormalize(body))) add('duplicate-body', 'warning', 'متن کامل با محصول دیگری یکسان است', 'تفاوت واقعی نسخه‌ها و اطلاعات اختصاصی محصول را توضیح دهید.');
  return issues;
}
