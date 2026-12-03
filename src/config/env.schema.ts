import { z } from 'zod';

export const envSchema = z.object({
  DB_NAME: z.string().min(1, { message: 'DB_NAME is required' }),
  DB_HOST: z.string().min(1, { message: 'DB_HOST is required' }),
  DB_PORT: z.coerce
    .number()
    .min(1, { message: 'DB_PORT is required' })
    .int()
    .positive(),
  DB_USER: z.string().min(1, { message: 'DB_USER is required' }),
  DB_PASSWORD: z.string().min(1, { message: 'DB_PASSWORD is required' }),
  PORT: z.coerce
    .number()
    .min(1, { message: 'PORT is required' })
    .int()
    .positive(),
  SALT_ROUNDS: z.coerce
    .number()
    .int()
    .positive()
    .min(12, { message: 'SALT_ROUNDS must be at least 12' })
    .max(14, { message: 'SALT_ROUNDS must be at most 14' }),
  JWT_SECRET: z
    .string()
    .min(1, { message: 'JWT_SECRET is required' })
    .min(32, { message: 'JWT_SECRET must be at least 32 characters' }),
  CORS_ORIGINS: z
    .string()
    .min(1, { message: 'CORS_ORIGINS is required' })
    .refine(
      (value) =>
        value.split(',').every((raw) => {
          const origin = raw.trim();
          try {
            const url = new URL(origin); // throws if not a valid URL
            return (
              !origin.includes('*') && // wildcards never match a real browser origin
              (url.protocol === 'http:' || url.protocol === 'https:') &&
              url.origin === origin // rejects paths, query, trailing slash
            );
          } catch {
            return false;
          }
        }),
      {
        message:
          'CORS_ORIGINS must be comma-separated origins like https://app.com (no path, no trailing slash, no *)',
      },
    ),
  BETTER_AUTH_SECRET: z
    .string()
    .min(1, { message: 'BETTER_AUTH_SECRET is required' })
    .min(32, { message: 'BETTER_AUTH_SECRET must be at least 32 characters' }),
  BETTER_AUTH_URL: z
    .string()
    .min(1, { message: 'BETTER_AUTH_URL is required' })
    .url({ message: 'BETTER_AUTH_URL must be a valid URL' }),
});
export type Env = z.infer<typeof envSchema>;
