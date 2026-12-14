import { Product } from 'src/products/entities/product.entity';
import { Column, Entity, Index, OneToMany, PrimaryColumn } from 'typeorm';
import { Role } from '../enums/Role.enum';
import { OnboardingStatus } from '../enums/OnboardingStatus.enum';

/**
 * Read-only view of Better Auth's `user` table.
 * Better Auth creates and updates these rows (auth.api.*).
 * TypeORM only reads them, e.g. for product.createdBy. Never save a User with TypeORM.
 */
@Entity('user')
@Index('user_email_unique', ['email'], { unique: true })
export class User {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
    default: Role.SALES_REP,
  })
  role!: Role | null;

  @Column({ type: 'boolean', nullable: true, default: false })
  banned!: boolean | null;

  @Column({ type: 'text' })
  firstName!: string;

  @Column({ type: 'text' })
  lastName!: string;

  @Column({ type: 'text', nullable: true })
  phone!: string | null;

  @Column({ type: 'boolean', default: false })
  emailVerified!: boolean;

  @Column({ type: 'text', nullable: true })
  image!: string | null;
  @Column({
    type: 'enum',
    enum: OnboardingStatus,
    default: OnboardingStatus.BASIC_INFO,
  })
  onboardingStatus!: OnboardingStatus;

  @Column({ type: 'text', nullable: true })
  banReason!: string | null;
  @Column({ type: 'timestamp', precision: 3, nullable: true })
  banExpires!: Date | null;

  @Column({
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  createdAt!: Date;

  @Column({
    type: 'timestamp',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  updatedAt!: Date;

  @OneToMany(() => Product, (product) => product.createdBy)
  products!: Product[];
}
