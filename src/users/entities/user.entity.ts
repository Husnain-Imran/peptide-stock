import { Product } from 'src/products/entities/product.entity';
import { Column, Entity, OneToMany, PrimaryColumn } from 'typeorm';
import { OnboardingStatus } from '../enums/OnboardingStatus.enum';
import { Role } from '../enums/Role.enum';

/**
 * Read-only view of Better Auth's `user` table.
 * Better Auth creates and updates these rows (auth.api.*).
 * TypeORM only reads them, e.g. for product.createdBy. Never save a User with TypeORM.
 */
@Entity('user')
export class User {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  role!: Role | null;

  @Column({ type: 'boolean', nullable: true })
  banned!: boolean | null;

  @Column({ type: 'text' })
  firstName!: string;

  @Column({ type: 'text' })
  lastName!: string;

  @Column({ type: 'text', nullable: true })
  phone!: string | null;

  @Column({ type: 'enum', enum: OnboardingStatus })
  onboardingStatus!: OnboardingStatus;

  @Column({ type: 'timestamp', precision: 3 })
  createdAt!: Date;

  @Column({ type: 'timestamp', precision: 3 })
  updatedAt!: Date;

  @OneToMany(() => Product, (product) => product.createdBy)
  products!: Product[];
}
