import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class AcceptInvitationDto {
  // Same shape rule as CheckInvitationDto: 43 base64url characters
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'token is not valid' })
  token!: string;

  // createUser does NOT check the minimum length (we saw it in the source), so we must.
  // 128 = Better Auth's default maximum.
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}
