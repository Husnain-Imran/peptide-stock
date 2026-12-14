import 'dotenv/config';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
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
    // user self-service: Better Auth's own profile edit skips our DTO rules
    // (empty/huge names, junk phone, name out of sync). Profile edits go through
    // OUR routes (e.g. PATCH /onboarding/basic-info) instead.
    '/update-user',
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
  // Safety lock (the guard in front of the vault): accounts are ONLY created by our
  // server code (seed script + invite accept), which calls auth.api.createUser as a
  // plain function call, so there is no HTTP request attached.
  // Anything that reaches Better Auth straight from a browser (sign-up re-enabled by
  // mistake, a future "Sign in with Google"…) carries ctx.request and is refused here,
  // right before the INSERT, whichever route it came through.
  databaseHooks: {
    user: {
      create: {
        // Better Auth's type requires a Promise, so this stays async even with no await.
        // eslint-disable-next-line @typescript-eslint/require-await
        before: async (_user, ctx) => {
          // ctx.request = the browser's HTTP request (the "visitor badge").
          // ctx itself can be undefined outside any endpoint: that's server code too.
          if (ctx?.request) {
            throw new APIError('FORBIDDEN', {
              message: 'Accounts can only be created by invitation',
            });
          }
          // Returning nothing = "carry on, create the user".
        },
      },
    },
  },
  plugins: [
    admin({
      defaultRole: Role.SALES_REP,
      adminRoles: [Role.ADMIN],
      // Shown when a suspended (banned) user tries to sign in → 403 BANNED_USER.
      // Default says "banned"; we use our product word "suspended".
      bannedUserMessage:
        'Your account is suspended. Please contact an administrator.',
      roles: {
        [Role.ADMIN]: adminAc,
        [Role.SALES_REP]: userAc,
      },
    }),
  ],
});
