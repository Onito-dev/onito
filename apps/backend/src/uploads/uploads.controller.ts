import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { UploadsService } from "./uploads.service";
import { AuthGuard } from "../common/guards/auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { Permissions } from "../common/decorators/permissions.decorator";

/**
 * Product media.
 *
 * `POST /v1/uploads/images` takes the IMAGE ITSELF as the request body (raw
 * bytes, `Content-Type: image/*`) rather than a multipart form. That keeps the
 * endpoint dependency-free — no multer, no @fastify/multipart — and the panels
 * only ever upload one file at a time. `X-File-Name` is an optional hint used
 * for logging; the real format is decided by sniffing the bytes.
 *
 * `POST /v1/uploads/receipts` takes a CARD-TO-CARD RECEIPT from a customer. It
 * shares the same raw-bytes contract and the same on-disk storage, but needs no
 * panel permission — every logged-in customer must be able to upload the
 * receipt for their own order. Before this existed the storefront kept receipts
 * as base64 data URLs in `receipt_image_url`, so a receipt lived in the database
 * (and in every API response that carried it) instead of on the disk.
 *
 * `GET /v1/uploads/:file` is public: the storefront and the panels load these
 * images from <img> tags, which cannot carry an Authorization header.
 */
@Controller("v1/uploads")
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post("images")
  @HttpCode(201)
  @UseGuards(AuthGuard, PermissionsGuard)
  @Permissions("products.update", "content.update")
  async uploadImage(
    @Req() req: FastifyRequest,
    @Headers("x-file-name") fileName?: string
  ) {
    const body = req.body;
    if (!Buffer.isBuffer(body)) {
      // Fastify only hands us a Buffer when the request declared an image
      // content type (see the parser registered in main.ts). Anything else —
      // typically a JSON body from a stale client — is a bad request, not a
      // server error.
      throw new BadRequestException(
        "بدنه درخواست باید داده خام تصویر با Content-Type درست باشد."
      );
    }

    const data = await this.uploads.save(body, requestOrigin(req), fileName);
    return { success: true, data };
  }

  @Post("receipts")
  @HttpCode(201)
  @UseGuards(AuthGuard)
  async uploadReceipt(
    @Req() req: FastifyRequest,
    @Headers("x-file-name") fileName?: string
  ) {
    const body = req.body;
    if (!Buffer.isBuffer(body)) {
      throw new BadRequestException(
        "بدنه درخواست باید داده خام تصویر با Content-Type درست باشد."
      );
    }

    const data = await this.uploads.save(body, requestOrigin(req), fileName);
    return { success: true, data };
  }

  @Get(":file")
  async serve(@Param("file") file: string, @Res() reply: FastifyReply) {
    const { stream, mime, size } = await this.uploads.open(file);
    return reply
      .header("Content-Type", mime)
      .header("Content-Length", String(size))
      // Names carry a random suffix and are never reused, so they are safe to
      // cache forever — that is what keeps the storefront's image list fast.
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .send(stream);
  }
}

/**
 * The origin the caller reached us on, so the stored URL works for whoever is
 * using the panel right now: `http://localhost:4000` in dev, the public API
 * host in production. `x-forwarded-*` is honored because the app runs behind
 * Coolify's Traefik.
 */
export function requestOrigin(req: FastifyRequest): string {
  const headers = req.headers;
  const proto =
    (headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() ||
    (req.protocol ?? "http");
  const host =
    (headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ||
    headers.host;
  return host ? `${proto}://${host}` : "";
}
