import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { ROLES_KEY } from './roles.decorator';
import { PrismaService } from '../../prisma/prisma.service';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    email?: string;
    role?: Role;
  };
}

const ROLE_CACHE_TTL_MS = 120_000;
const ROLE_CACHE_MAX_SIZE = 1000;
const roleCache = new Map<string, { role: Role; expiresAt: number }>();

/** Clears the cached DB role for one user (or all users) after a role change. */
export function invalidateRoleCache(userId?: string): void {
  if (userId) {
    roleCache.delete(userId);
    return;
  }
  roleCache.clear();
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user || !user.sub) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập tài nguyên này',
      );
    }

    // Cache DB role briefly to reflect role changes fast without querying per request
    let liveRole = user.role;
    const now = Date.now();
    const cached = roleCache.get(user.sub);
    if (cached && cached.expiresAt > now) {
      liveRole = cached.role;
      user.role = cached.role;
    } else {
      if (cached) {
        roleCache.delete(user.sub);
      }
      try {
        const dbUser = await this.prisma.user.findUnique({
          where: { id: user.sub },
          select: { role: true },
        });
        if (dbUser?.role) {
          liveRole = dbUser.role;
          user.role = dbUser.role; // sync back to request object
          if (roleCache.size >= ROLE_CACHE_MAX_SIZE) {
            for (const oldestKey of roleCache.keys()) {
              roleCache.delete(oldestKey);
              break;
            }
          }
          roleCache.set(user.sub, {
            role: dbUser.role,
            expiresAt: now + ROLE_CACHE_TTL_MS,
          });
        }
      } catch {
        // Fallback to token payload role if DB lookup encounters issues
      }
    }

    if (!liveRole) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập tài nguyên này',
      );
    }

    const hasRole = requiredRoles.includes(liveRole);
    if (!hasRole) {
      throw new ForbiddenException(
        `Yêu cầu quyền ${requiredRoles.join(' hoặc ')} để thực hiện hành động này`,
      );
    }

    return true;
  }
}
