import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

function buildServerlessSafeDatabaseUrl(): string | undefined {
  const rawUrl = process.env.DATABASE_URL?.trim();
  if (!rawUrl) return undefined;

  const isServerlessOrProd =
    Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  if (!isServerlessOrProd) return rawUrl;

  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '3');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '15');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const datasourceUrl = buildServerlessSafeDatabaseUrl();
    super(
      datasourceUrl
        ? { datasources: { db: { url: datasourceUrl } } }
        : undefined,
    );
  }

  async onModuleInit() {
    try {
      await this.$connect();
    } catch (err) {
      // Avoid crashing NestJS bootstrap (and breaking CORS preflight) on transient cold-start pool spikes
      this.logger.warn(
        `Initial Prisma $connect deferred until first query: ${(err as Error)?.message || err}`,
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
