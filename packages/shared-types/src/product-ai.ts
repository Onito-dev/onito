import { z } from "zod";

const remoteUrl = z.string().trim().max(2000).url().refine((value) => {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}, "فقط لینک عمومی HTTP یا HTTPS مجاز است.");

export const productAiResearchSchema = z.object({
  gameName: z.string().trim().min(2).max(200),
  sourceUrls: z.array(remoteUrl).min(1).max(5),
});
export type ProductAiResearchBody = z.infer<typeof productAiResearchSchema>;

// Deliberately excludes price, publisher, publication state, stock and media.
// An AI response supplies editorial content; the administrator controls the sale.
export const productAiContentSchema = z.object({
  titleFa: z.string().trim().min(1).max(200),
  titleEn: z.string().trim().max(200).optional(),
  slug: z.string().trim().min(1).max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "اسلاگ باید انگلیسی و با خط تیره باشد."),
  shortDescriptionFa: z.string().trim().min(1).max(1000),
  descriptionFa: z.string().trim().min(1).max(40000),
  seoTitle: z.string().trim().min(1).max(200),
  seoDescription: z.string().trim().min(1).max(500),
  featuresFa: z.array(z.string().trim().min(1).max(500)).max(40).default([]),
  contentsListFa: z.array(z.string().trim().min(1).max(500)).max(80).default([]),
  categories: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  mechanisms: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  minPlayers: z.number().int().positive().max(1000).optional(),
  maxPlayers: z.number().int().positive().max(1000).optional(),
  bestPlayerCount: z.string().trim().max(100).optional(),
  minPlaytimeMin: z.number().int().positive().max(100000).optional(),
  maxPlaytimeMin: z.number().int().positive().max(100000).optional(),
  minAge: z.number().int().positive().max(100).optional(),
  complexityWeight: z.number().min(1).max(5).optional(),
  designer: z.string().trim().max(300).optional(),
  language: z.string().trim().max(100).optional(),
  releaseYear: z.number().int().min(1000).max(2200).optional(),
  boxLengthMm: z.number().int().positive().max(10000).optional(),
  boxWidthMm: z.number().int().positive().max(10000).optional(),
  boxHeightMm: z.number().int().positive().max(10000).optional(),
  weightGrams: z.number().int().positive().max(100000).optional(),
}).superRefine((value, ctx) => {
  for (const [min, max] of [["minPlayers", "maxPlayers"], ["minPlaytimeMin", "maxPlaytimeMin"]] as const) {
    if (value[min] != null && value[max] != null && value[min]! > value[max]!) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [max], message: "حداکثر باید بزرگ‌تر یا مساوی حداقل باشد." });
    }
  }
});

export const productAiResultSchema = z.object({
  product: productAiContentSchema,
  imageUrls: z.array(remoteUrl).max(16).default([]),
  notes: z.array(z.string().trim().max(1000)).max(30).default([]),
});
export type ProductAiResult = z.infer<typeof productAiResultSchema>;

export const productAiImportSchema = z.object({ response: z.string().trim().min(2).max(100000) });
export const productAiImageSchema = z.object({ url: remoteUrl });

export interface ProductAiSource {
  url: string;
  title?: string;
  text?: string;
  imageUrls: string[];
  truncated?: boolean;
  error?: string;
}

export interface ProductAiResearch {
  gameName: string;
  prompt: string;
  sources: ProductAiSource[];
  imageUrls: string[];
}

export interface ProductAiImage {
  url: string;
  path: string;
  mime: string;
  bytes: number;
  width: number;
  height: number;
}
