import 'dotenv/config';
import { z } from 'zod';
import { auth } from 'src/auth/better-auth';
import { Role } from 'src/users/enums/Role.enum';
import { OnboardingStatus } from 'src/users/enums/OnboardingStatus.enum';
const env = z
  .object({
    SEED_ADMIN_EMAIL: z.email(),
    SEED_ADMIN_PASSWORD: z.string().min(12),
    SEED_ADMIN_FIRST_NAME: z.string().min(1).default('Admin'),
    SEED_ADMIN_LAST_NAME: z.string().min(1).default('User'),
  })
  .parse(process.env);

async function seedAdmin() {
  const email = env.SEED_ADMIN_EMAIL.toLowerCase();

  // 2. Indempotent: If the admin user already exists, do nothing.
  const ctx = await auth.$context;
  const existing = await ctx.internalAdapter.findUserByEmail(email);

  if (existing) {
    console.log(`Admin user already exists: ${email}`);
    return;
  }

  // 3. Create User + credential acc (Better auth hashes the password)

  const { user } = await auth.api.createUser({
    body: {
      email,
      password: env.SEED_ADMIN_PASSWORD,
      name: `${env.SEED_ADMIN_FIRST_NAME} ${env.SEED_ADMIN_LAST_NAME}`,
      role: Role.ADMIN,
      data: {
        firstName: env.SEED_ADMIN_FIRST_NAME,
        lastName: env.SEED_ADMIN_LAST_NAME,
        onboardingStatus: OnboardingStatus.COMPLETED, // seeded admin skips onboarding
      },
    },
  });
  console.log(`Admin created: ${user.email} (id ${user.id})`);
}

// 4. Exit explicitly: the MySQL pool inside better-auth.ts would keep the process alive
seedAdmin()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error seeding admin user:', err);
    process.exit(1);
  });
