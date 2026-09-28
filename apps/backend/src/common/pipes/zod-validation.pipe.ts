import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from "@nestjs/common";
import type { ZodType } from "zod";

/** Persian (Arabic script) characters — how a customer-facing message reads. */
const PERSIAN_TEXT = /[\u0600-\u06FF]/;

/**
 * Validates a request body against a zod schema (single source of truth lives
 * in @onito/shared-types). Used as a per-route pipe:
 *   @Body(new ZodValidationPipe(createProductBodySchema)) body: CreateProductBody
 */
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown, _metadata: ArgumentMetadata): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      // Schemas carry Persian messages for the fields a customer can actually
      // get wrong (phone, OTP, …). Surfacing the first one turns the useless
      // "invalid request" into the reason it failed. Zod's own defaults are
      // English, so they still fall back to the generic message below.
      const custom = result.error.issues.find((issue) => PERSIAN_TEXT.test(issue.message));
      throw new BadRequestException({
        code: "BAD_REQUEST",
        message: custom?.message || "درخواست نامعتبر است.",
        details: result.error.flatten(),
      });
    }
    return result.data;
  }
}