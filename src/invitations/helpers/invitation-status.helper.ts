import { InvitationStatus } from '../enums/InvitationStatus.enum';
import { Invitation } from '../entities/invitation.entity';
export function getInvitationStatus(
  invitation: Pick<Invitation, 'revokedAt' | 'expiresAt' | 'acceptedAt'>,
  now: Date = new Date(),
): InvitationStatus {
  if (invitation.acceptedAt) return InvitationStatus.ACCEPTED;
  if (invitation.revokedAt) return InvitationStatus.REVOKED;
  if (invitation.expiresAt <= now) return InvitationStatus.EXPIRED;
  return InvitationStatus.PENDING;
}
