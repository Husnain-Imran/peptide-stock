import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthenticatedRequest } from '../types/auth.types';
import { auth } from '../better-auth';
import { fromNodeHeaders } from 'better-auth/node';

@Injectable()
export class SessionGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    // Ask Better Auth: does this request's cookie belong to a valid session?

    const result = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });

    if (!result) {
      throw new UnauthorizedException('Not signed in');
    }

    request.user = result.user;
    request.session = result.session;
    return true;
  }
}
