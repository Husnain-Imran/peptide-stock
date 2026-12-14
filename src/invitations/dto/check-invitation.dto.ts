import { IsString, Matches } from 'class-validator';

export class CheckInvitationDto {
  // Our tokens are always 43 base64url characters (32 random bytes).
  // Anything else can't be ours → 400 before we even touch the DB.

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'token is not valid' })
  token!: string;
}
