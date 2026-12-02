import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { STATUS_CODES } from 'http';
import { QueryFailedError } from 'typeorm';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let details: unknown;
    // step 2 : decide status code + message
    if (exception instanceof HttpException) {
      // Case A: known Nest error (NotFound, Conflict, BadRequest, Unauthorized...)
      status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
      } else {
        const bodyMessage = (body as { message?: string | string[] }).message;
        if (bodyMessage) {
          message = bodyMessage;
          // keep any extra keys (e.g. `errors` from image upload failures)
          const extra = { ...(body as Record<string, unknown>) };
          delete extra.message; // already in our shape
          delete extra.error;
          delete extra.statusCode;
          if (Object.keys(extra).length > 0) details = extra;
        } else {
          // e.g. Terminus health check: no message, keep the whole body
          message = exception.message;
          details = body;
        }
      }
    } else if (
      exception instanceof QueryFailedError &&
      (exception.driverError as { code?: string }).code === 'ER_DUP_ENTRY'
    ) {
      // Case B: known TypeORM error (duplicate entry)
      status = HttpStatus.CONFLICT;
      message = 'Resource already exists';
    }

    //step 3 send the consistent shape

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} → ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    response.status(status).json({
      statusCode: status,
      error: STATUS_CODES[status],
      path: request.url,
      message,
      ...(details ? { details } : {}),
      timestamp: new Date().toISOString(),
    });
  }
}
