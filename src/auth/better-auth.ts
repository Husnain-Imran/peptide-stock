import 'dotenv/config';
import { betterAuth } from 'better-auth';
import { createPool } from 'mysql2/promise';
import { envSchema } from 'src/config/env.schema';
import { admin } from 'better-auth/plugins/admin';
import { adminAc, userAc } from 'better-auth/plugins/admin/access';
import { OnboardingStatus } from 'src/users/enums/OnboardingStatus.enum';
import { Role } from 'src/users/enums/Role.enum';

const env = envSchema
  .pick({
    BETTER_AUTH_SECRET: true,
    BETTER_AUTH_URL: true,
    DB_HOST: true,
    DB_PORT: true,
    DB_USER: true,
    DB_PASSWORD: true,
    DB_NAME: true,
    CORS_ORIGINS: true,
  })
  .parse(process.env);

export const auth = betterAuth({
  rateLimit: {
    enabled: true, // default is production-only; we want it everywhere (and testable locally)
    window: 60, // general rule: 100 requests per 60s per IP
    max: 100,
    customRules: {
      '/sign-in/email': { window: 60, max: 5 }, // brute-force protection: 5 attempts per minute
    },
  },
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  basePath: '/api/auth',
  // Close the admin plugin's HTTP routes; our own controllers call auth.api.* instead.
  // Paths are written without the basePath.
  disabledPaths: [
    // create / change users
    '/admin/create-user',
    '/admin/update-user',
    '/admin/set-role',
    '/admin/set-user-password',
    '/admin/remove-user',
    // ban
    '/admin/ban-user',
    '/admin/unban-user',
    // impersonate
    '/admin/impersonate-user',
    '/admin/stop-impersonating',
    // read
    '/admin/list-users',
    '/admin/get-user',
    '/admin/list-user-sessions',
    '/admin/has-permission',
    // sessions
    '/admin/revoke-user-session',
    '/admin/revoke-user-sessions',
  ],
  trustedOrigins: env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),

  database: createPool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    timezone: 'Z',
  }),

  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      firstName: { type: 'string', required: true },
      lastName: { type: 'string', required: true },
      phone: { type: 'string', required: false },
      onboardingStatus: {
        type: Object.values(OnboardingStatus),
        required: true,
        defaultValue: OnboardingStatus.BASIC_INFO,
        input: false,
      },
    },
  },
  plugins: [
    admin({
      defaultRole: Role.SALES_REP,
      adminRoles: [Role.ADMIN],
      roles: {
        [Role.ADMIN]: adminAc,
        [Role.SALES_REP]: userAc,
      },
    }),
  ],
});
