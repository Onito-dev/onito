import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { FastifyReply, FastifyRequest } from "fastify";
import { backendLogger } from "@onito/logger";

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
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
      backendLogger.error(`[500 Error] ${request.method} ${request.url} - ${message}`, stack, {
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
