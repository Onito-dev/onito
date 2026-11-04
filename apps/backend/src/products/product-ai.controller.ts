import { Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Injectable, Post, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { productAiImageSchema, productAiImportSchema, productAiResearchSchema, type ProductAiResearchBody } from "@onito/shared-types";
import { AuthGuard } from "../common/guards/auth.guard";
import type { AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { ProductAiService, parseProductAiResponse } from "./product-ai.service";
import { requestOrigin } from "../uploads/uploads.controller";

@Injectable()
export class ProductAiAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user?.roles.some(role => role === "admin" || role === "super_admin")) {
      throw new ForbiddenException("ساخت محصول با هوش مصنوعی فقط برای ادمین مجاز است.");
    }
    return true;
  }
}

@Controller("v1/products/ai")
@UseGuards(AuthGuard, ProductAiAdminGuard)
export class ProductAiController {
  constructor(private readonly assistant: ProductAiService) {}

  @Post("research")
  async research(@Body(new ZodValidationPipe(productAiResearchSchema)) body: ProductAiResearchBody) {
    return { success: true, data: await this.assistant.research(body) };
  }

  @Post("parse")
  parse(@Body(new ZodValidationPipe(productAiImportSchema)) body: { response: string }) {
    return { success: true, data: parseProductAiResponse(body.response) };
  }

  @Post("images")
  async image(
    @Body(new ZodValidationPipe(productAiImageSchema)) body: { url: string },
    @Req() req: FastifyRequest,
  ) {
    return { success: true, data: await this.assistant.importImage(body.url, requestOrigin(req)) };
  }
}
