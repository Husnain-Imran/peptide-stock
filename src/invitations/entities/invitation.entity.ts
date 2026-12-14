import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from 'src/users/entities/user.entity';
import { Role } from 'src/users/enums/Role.enum';

@Entity('invitation')
@Index('idx_invitation_email', ['email'])
@Index('uq_invitation_token_hash', ['tokenHash'], { unique: true })
export class Invitation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Lowercased before saving. Becomes the user's email; can't change later.
  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'enum', enum: Role })
  role!: Role;

  @Column({ name: 'first_name', type: 'varchar', length: 100 })
  firstName!: string;

  @Column({ name: 'last_name', type: 'varchar', length: 100 })
  lastName!: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  phone!: string | null;

  // Who sent the invite. Plain id for writes, relation for reads.
  @Column({ name: 'invited_by', type: 'varchar', length: 36 })
  invitedById!: string;

  // sha256(token) in hex. The plain token is never stored.
  @Column({ name: 'token_hash', type: 'char', length: 64 })
  tokenHash!: string;

  @Column({ name: 'expires_at', type: 'datetime' })
  expiresAt!: Date;

  // Set once when the invite is used (single-use).
  @Column({ name: 'accepted_at', type: 'datetime', nullable: true })
  acceptedAt!: Date | null;

  // The account this invite created (audit trail).
  @Column({
    name: 'accepted_user_id',
    type: 'varchar',
    length: 36,
    nullable: true,
  })
  acceptedUserId!: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({
    name: 'accepted_user_id',
    foreignKeyConstraintName: 'fk_invitation_accepted_user',
  })
  acceptedUser?: User | null;

  @ManyToOne(() => User)
  @JoinColumn({
    name: 'invited_by',
    foreignKeyConstraintName: 'fk_invitation_invited_by',
  })
  invitedBy?: User;
  // Set on revoke or resend; the link stops working.
  @Column({ name: 'revoked_at', type: 'datetime', nullable: true })
  revokedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
