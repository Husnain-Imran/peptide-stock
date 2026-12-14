import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

// CSRF protection for OUR routes (Better Auth checks its own /api/auth/* routes).
// SameSite=Lax doesn't stop sibling subdomains (blog.example.com counts as the
// "same site" as api.example.com), so for writes we also check WHERE the request
// came from. Registered globally in app.module.ts.
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowed: string[];

  constructor(config: ConfigService) {
    this.allowed = (config.get<string>('CORS_ORIGINS') ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();

    // Reads can't change data → no check (GET routes never write: AUTH_PLAN §5b)
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;

    const origin = req.headers.origin;
    // No Origin = not a browser (curl, Postman, .http, server-to-server):
    // there is no victim's cookie to abuse. Browsers always send Origin on writes.
    if (!origin) return true;

    if (this.allowed.includes(origin)) return true;

    throw new ForbiddenException({
      message: 'Origin not allowed',
      code: 'ORIGIN_NOT_ALLOWED',
    });
  }
}
