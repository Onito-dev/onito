import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { FastifyReply, FastifyRequest } from "fastify";
import { backendLogger } from "@onito/logger";

/**
 * Persian wording for statuses the framework itself raises, where the thrown
 * error carries an untranslated English message the customer would see.
 */
const STATUS_MESSAGES: Record<number, string> = {
  429: "تعداد درخواست‌ها بیش از حد مجاز است. لطفاً چند لحظه بعد دوباره تلاش کنید.",
};

/** Stable machine-readable codes to match the messages above. */
const STATUS_CODES: Record<number, string> = {
  429: "TOO_MANY_REQUESTS",
};

/**
 * Read the HTTP status a thrown value claims for itself.
 *
 * Fastify plugins do not raise Nest `HttpException`s: `@fastify/rate-limit`
 * throws a plain `Error` carrying `statusCode = 429`. Checking only for
 * `HttpException` therefore reported every throttled request as a 500, which
 * told clients and the monitor that the server had crashed and hid the real
 * signal ("slow down") behind an outage. Honour the framework's own status
 * when it is a valid HTTP error code.
 */
function readStatusCode(exception: unknown): number {
  if (typeof exception !== "object" || exception === null) return 0;
  const candidate = exception as { statusCode?: unknown; status?: unknown };
  for (const value of [candidate.statusCode, candidate.status]) {
    if (typeof value === "number" && Number.isInteger(value)) return value;
    if (typeof value === "string" && /^\d{3}$/.test(value)) return Number(value);
  }
  return 0;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();

    const reported =
      exception instanceof HttpException
        ? exception.getStatus()
        : readStatusCode(exception);
    const status =
      reported >= 400 && reported <= 599
        ? reported
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : null;

    let message = "خطای غیرمنتظره سرور. لطفاً دوباره تلاش کنید.";
    let code = "INTERNAL_SERVER_ERROR";
    let details: unknown = undefined;

    if (typeof exceptionResponse === "string") {
      message = exceptionResponse;
    } else if (
      typeof exceptionResponse === "object" &&
      exceptionResponse !== null
    ) {
      const resObj = exceptionResponse as Record<string, unknown>;
      message = (resObj.message as string) || message;
      code = (resObj.error as string) || (resObj.code as string) || code;
      details = resObj.details;
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    // A framework-raised status carries neither a Persian message nor a stable
    // code of its own.
    if (!(exception instanceof HttpException)) {
      if (STATUS_MESSAGES[status]) message = STATUS_MESSAGES[status];
      if (STATUS_CODES[status]) code = STATUS_CODES[status];
    }

    const stack = exception instanceof Error ? exception.stack : undefined;
    const reqInfo = {
      method: request.method,
      url: request.url,
      status,
      ip: request.ip,
      userAgent: request.headers["user-agent"],
    };

    // Log to @onito/logger
    if (status >= 500) {
      backendLogger.error(`[${status} Error] ${request.method} ${request.url} - ${message}`, stack, {
        code,
        req: reqInfo,
        details,
      });
    } else {
      backendLogger.warn(`[${status}] ${request.method} ${request.url} - ${message}`, {
        code,
        req: reqInfo,
        details,
      });
    }

    response.status(status).send({
      success: false,
      statusCode: status,
      error: {
        code,
        message,
        details,
      },
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
