import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import {
  createReviewBodySchema,
  createReviewCommentBodySchema,
  moderateReviewBodySchema,
  updateReviewBodySchema,
  updateReviewCommentStatusBodySchema,
  type CreateReviewBody,
  type CreateReviewCommentBody,
  type ModerateReviewBody,
  type UpdateReviewBody,
  type UpdateReviewCommentStatusBody,
} from "@onito/shared-types";
import { ReviewsService } from "./reviews.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { OptionalAuthGuard } from "../common/guards/optional-auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";

/**
 * Product reviews (نظرات محصول).
 *
 * Reads are PUBLIC via `OptionalAuthGuard`, so an anonymous shopper sees the
 * reviews while a signed-in one additionally gets `isMine` / `hasVotedHelpful`
 * and their own review. Everything that writes needs a session; approving and
 * hiding need `reviews.moderate`.
 */
@Controller("v1/reviews")
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  /** Reviews for one product. Moderators may pass `status` / `all` to see the queue. */
  @Get()
  @UseGuards(OptionalAuthGuard)
  async list(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user?: AuthUser
  ) {
    return { success: true, data: await this.reviews.list(query, user) };
  }

  /** The caller's own reviews — the profile page lists them (held ones included). */
  @Get("mine")
  @UseGuards(AuthGuard)
  async mine(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser
  ) {
    return { success: true, data: await this.reviews.mine(query, user) };
  }

  /** Average / count / star breakdown for one product, plus the caller's review. */
  @Get("summary")
  @UseGuards(OptionalAuthGuard)
  async summary(
    @Query("productId") productId: string,
    @CurrentUser() user?: AuthUser
  ) {
    return { success: true, data: await this.reviews.summary(productId, user) };
  }

  @Post()
  @UseGuards(AuthGuard)
  async create(
    @Body(new ZodValidationPipe(createReviewBodySchema)) body: CreateReviewBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.reviews.create(body, user, req.ip),
    };
  }

  @Patch(":id")
  @UseGuards(AuthGuard)
  async update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateReviewBodySchema)) body: UpdateReviewBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.reviews.update(id, body, user, req.ip),
    };
  }

  /** Vote the review helpful / take the vote back. */
  @Post(":id/helpful")
  @UseGuards(AuthGuard)
  async helpful(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.reviews.toggleHelpful(id, user) };
  }

  @Patch(":id/moderate")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("reviews.moderate")
  async moderate(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(moderateReviewBodySchema)) body: ModerateReviewBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.reviews.moderate(id, body, user, req.ip),
    };
  }

  /** Reply to a review — or to another reply, by passing `parentId`. */
  @Post(":id/comments")
  @UseGuards(AuthGuard)
  async addComment(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createReviewCommentBodySchema))
    body: CreateReviewCommentBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.reviews.addComment(id, body, user, req.ip),
    };
  }

  /**
   * Reply routes are declared BEFORE `:id` so the more specific path wins —
   * `/reviews/comments/:commentId` must not be swallowed by `/reviews/:id`.
   */
  @Delete("comments/:commentId")
  @UseGuards(AuthGuard)
  async removeComment(
    @Param("commentId") commentId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.reviews.removeComment(commentId, user, req.ip),
    };
  }

  @Patch("comments/:commentId")
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("reviews.moderate")
  async setCommentStatus(
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(updateReviewCommentStatusBodySchema))
    body: UpdateReviewCommentStatusBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.reviews.setCommentStatus(commentId, body.status, user, req.ip),
    };
  }

  /** Public: one review with its whole thread. Declared last on purpose. */
  @Get(":id")
  @UseGuards(OptionalAuthGuard)
  async get(@Param("id") id: string, @CurrentUser() user?: AuthUser) {
    return { success: true, data: await this.reviews.get(id, user) };
  }

  @Delete(":id")
  @UseGuards(AuthGuard)
  async remove(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest
  ) {
    return {
      success: true,
      data: await this.reviews.remove(id, user, req.ip),
    };
  }
}
