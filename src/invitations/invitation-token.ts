import { createHash, randomBytes } from 'node:crypto';

/**
 * Invite link tokens.
 * - The plain token goes ONLY into the invite link (never stored).
 * - The DB stores sha256(token) in `invitation.token_hash`.
 * Use the same hashInviteToken() when creating an invite and when the link is opened,
 * or no invite will ever be found.
 */

const TOKEN_BYTES = 32; // 256 bits of randomness: impossible to guess

/** sha256 as 64 hex characters (fits the char(64) column). */
export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** New random token for a link (base64url: URL-safe, 43 chars) + its hash for the DB. */
export function generateInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  return { token, tokenHash: hashInviteToken(token) };
}
