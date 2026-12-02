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
    // step 2 : decide status code + message
    if (exception instanceof HttpException) {
      // Case A: known Nest error (NotFound, Conflict, BadRequest, Unauthorized...)
      status = exception.getStatus();
      const body = exception.getResponse();
      message =
        typeof body === 'string'
          ? body
          : (body as { message: string | string[] }).message;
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
      timestamp: new Date().toISOString(),
    });
  }
}
