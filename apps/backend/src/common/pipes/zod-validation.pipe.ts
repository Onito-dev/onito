import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from "@nestjs/common";
import type { ZodType } from "zod";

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
      throw new BadRequestException({
        code: "BAD_REQUEST",
        message: "درخواست نامعتبر است.",
        details: result.error.flatten(),
      });
    }
    return result.data;
  }
}