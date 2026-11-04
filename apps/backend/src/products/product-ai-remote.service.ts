import { BadRequestException, Injectable } from "@nestjs/common";
import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

export function publicWebUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch {
    throw new BadRequestException("آدرس سایت معتبر نیست.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password ||
    (url.port && url.port !== "80" && url.port !== "443") ||
    (!hostname.includes(".") && !isIP(hostname)) ||
    /(^|\.)(localhost|local|internal|test|invalid)$/.test(hostname) ||
    (isIP(hostname) && !isPublicAddress(hostname))) {
    throw new BadRequestException("فقط آدرس عمومی HTTP یا HTTPS با پورت استاندارد مجاز است.");
  }
  url.hash = "";
  return url;
}

/** Bounded downloads with DNS pinning; redirects never bypass network checks. */
@Injectable()
export class ProductAiRemoteService {
  async download(value: string, kind: "html" | "image"): Promise<{ buffer: Buffer; url: string; contentType: string }> {
    const maxBytes = (kind === "html" ? 2 : 5) * 1024 * 1024;
    const signal = AbortSignal.timeout(15000);
    let url = publicWebUrl(value);
    for (let redirect = 0; redirect <= 3; redirect++) {
      signal.throwIfAborted();
      const hostname = url.hostname.replace(/^\[|\]$/g, "");
      const addresses = isIP(hostname)
        ? [{ address: hostname, family: isIP(hostname) }]
        : await new Promise<LookupAddress[]>((resolve, reject) => {
          const abort = () => reject(new BadRequestException("زمان دریافت سایت به پایان رسید."));
          if (signal.aborted) { abort(); return; }
          signal.addEventListener("abort", abort, { once: true });
          lookup(hostname, { all: true }).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
        });
      if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
        throw new BadRequestException("دسترسی به آدرس‌های داخلی و خصوصی مجاز نیست.");
      }
      const address = addresses[0];
      const result = await new Promise<{ buffer: Buffer; location?: string; contentType: string }>((resolve, reject) => {
        const request = url.protocol === "https:" ? httpsRequest : httpRequest;
        const req = request(url, {
          method: "GET", agent: false, signal, family: address.family,
          // Resolve only once, then connect to this verified address. TLS still
          // verifies the original hostname; no credentials/cookies are forwarded.
          lookup: (_host, options, callback) => options.all
            ? callback(null, [address])
            : callback(null, address.address, address.family),
          headers: {
            "User-Agent": "OnitoProductAssistant/1.0",
            Accept: kind === "html" ? "text/html,application/xhtml+xml" : "image/avif,image/webp,image/*",
            "Accept-Encoding": "identity",
          },
        }, res => {
          const status = res.statusCode ?? 0;
          if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
            resolve({ buffer: Buffer.alloc(0), location: res.headers.location, contentType: "" });
            res.destroy();
            return;
          }
          const contentType = (res.headers["content-type"] ?? "").toLowerCase();
          const accepted = kind === "html" ? /^(text\/html|application\/xhtml\+xml)(;|$)/.test(contentType) : /^image\/(jpeg|png|webp|gif|avif)(;|$)/.test(contentType);
          if (status < 200 || status >= 300 || !accepted ||
            (res.headers["content-encoding"] && res.headers["content-encoding"] !== "identity")) {
            reject(new BadRequestException(status >= 400 ? `سایت پاسخ HTTP ${status} داد؛ لینک دیگری امتحان کنید.` : "نوع محتوای لینک قابل دریافت نیست."));
            res.destroy();
            return;
          }
          if (Number(res.headers["content-length"] ?? 0) > maxBytes) {
            reject(new BadRequestException("حجم فایل بیش از حد مجاز است."));
            res.destroy();
            return;
          }
          const chunks: Buffer[] = [];
          let bytes = 0;
          res.on("data", (chunk: Buffer) => {
            bytes += chunk.length;
            if (bytes > maxBytes) {
              reject(new BadRequestException("حجم فایل بیش از حد مجاز است."));
              res.destroy();
            } else chunks.push(chunk);
          });
          res.on("end", () => resolve({ buffer: Buffer.concat(chunks), contentType }));
          res.on("error", reject);
          res.on("aborted", () => reject(new BadRequestException("دریافت فایل ناقص ماند.")));
        });
        req.on("error", reject);
        req.end();
      });
      if (!result.location) return { buffer: result.buffer, contentType: result.contentType, url: url.href };
      url = publicWebUrl(new URL(result.location, url).href);
    }
    throw new BadRequestException("تعداد تغییر مسیرهای سایت بیش از حد مجاز است.");
  }
}
