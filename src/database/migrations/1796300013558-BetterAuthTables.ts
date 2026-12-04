import { MigrationInterface, QueryRunner } from 'typeorm';

export class BetterAuthTables1796300013558 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Unplug: remove the foreign keys that point to the old user table
    await queryRunner.query(
      'ALTER TABLE `book` DROP FOREIGN KEY `FK_64b1e69016cecd7eebd00bdbeb4`',
    );
    await queryRunner.query(
      'ALTER TABLE `product` DROP FOREIGN KEY `FK_b5effca691499d21c5ec683ced6`',
    );
    await queryRunner.query(
      'ALTER TABLE `inventory_ledger` DROP FOREIGN KEY `FK_256512206717a9eaabace26c362`',
    );

    // 2. Empty: old numeric user ids mean nothing in the new user table
    await queryRunner.query('UPDATE `product` SET `created_by` = NULL');
    await queryRunner.query(
      'UPDATE `inventory_ledger` SET `performed_by` = NULL',
    );

    // 3. Remove: book (not part of PeptideStock) and the old user table
    await queryRunner.query('DROP TABLE `book`');
    await queryRunner.query('DROP TABLE `user`');

    // 4. Build: Better Auth tables (from `auth generate`, with our fixes)
    await queryRunner.query(`
      CREATE TABLE \`user\` (
        \`id\` varchar(36) NOT NULL,
        \`name\` varchar(255) NOT NULL,
        \`email\` varchar(255) NOT NULL,
        \`emailVerified\` boolean NOT NULL DEFAULT false,
        \`image\` text NULL,
        \`createdAt\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`role\` varchar(50) NULL DEFAULT 'sales_rep',
        \`banned\` boolean NULL DEFAULT false,
        \`banReason\` text NULL,
        \`banExpires\` timestamp(3) NULL,
        \`firstName\` text NOT NULL,
        \`lastName\` text NOT NULL,
        \`phone\` text NULL,
        \`onboardingStatus\` ENUM('basic_info', 'completed') NOT NULL DEFAULT 'basic_info',
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`user_email_unique\` (\`email\`)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE \`session\` (
        \`id\` varchar(36) NOT NULL,
        \`expiresAt\` timestamp(3) NOT NULL,
        \`token\` varchar(255) NOT NULL,
        \`createdAt\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` timestamp(3) NOT NULL,
        \`ipAddress\` text NULL,
        \`userAgent\` text NULL,
        \`userId\` varchar(36) NOT NULL,
        \`impersonatedBy\` text NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`session_token_unique\` (\`token\`),
        INDEX \`session_userId_idx\` (\`userId\`),
        CONSTRAINT \`fk_session_user\` FOREIGN KEY (\`userId\`) REFERENCES \`user\` (\`id\`) ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE \`account\` (
        \`id\` varchar(36) NOT NULL,
        \`accountId\` text NOT NULL,
        \`providerId\` text NOT NULL,
        \`userId\` varchar(36) NOT NULL,
        \`accessToken\` text NULL,
        \`refreshToken\` text NULL,
        \`idToken\` text NULL,
        \`accessTokenExpiresAt\` timestamp(3) NULL,
        \`refreshTokenExpiresAt\` timestamp(3) NULL,
        \`scope\` text NULL,
        \`password\` text NULL,
        \`createdAt\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` timestamp(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`account_userId_idx\` (\`userId\`),
        CONSTRAINT \`fk_account_user\` FOREIGN KEY (\`userId\`) REFERENCES \`user\` (\`id\`) ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE \`verification\` (
        \`id\` varchar(36) NOT NULL,
        \`identifier\` varchar(255) NOT NULL,
        \`value\` text NOT NULL,
        \`expiresAt\` timestamp(3) NOT NULL,
        \`createdAt\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        INDEX \`verification_identifier_idx\` (\`identifier\`)
      )
    `);

    // 5. Change: user ids are now strings
    await queryRunner.query(
      'ALTER TABLE `product` MODIFY `created_by` varchar(36) NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `inventory_ledger` MODIFY `performed_by` varchar(36) NULL',
    );

    // 6. Plug in: link them to the new user table (same delete rules as before)
    await queryRunner.query(
      'ALTER TABLE `product` ADD CONSTRAINT `fk_product_created_by` FOREIGN KEY (`created_by`) REFERENCES `user` (`id`) ON DELETE NO ACTION',
    );
    await queryRunner.query(
      'ALTER TABLE `inventory_ledger` ADD CONSTRAINT `fk_inventory_ledger_performed_by` FOREIGN KEY (`performed_by`) REFERENCES `user` (`id`) ON DELETE SET NULL',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // ↩ 6. Unplug the links to the new user table
    await queryRunner.query(
      'ALTER TABLE `inventory_ledger` DROP FOREIGN KEY `fk_inventory_ledger_performed_by`',
    );
    await queryRunner.query(
      'ALTER TABLE `product` DROP FOREIGN KEY `fk_product_created_by`',
    );

    // ↩ 5. Text ids can't become numbers: clear them, then change the type back
    await queryRunner.query('UPDATE `product` SET `created_by` = NULL');
    await queryRunner.query(
      'UPDATE `inventory_ledger` SET `performed_by` = NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `product` MODIFY `created_by` int NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `inventory_ledger` MODIFY `performed_by` int NULL',
    );

    // ↩ 4. Remove Better Auth tables (children before the parent)
    await queryRunner.query('DROP TABLE `verification`');
    await queryRunner.query('DROP TABLE `account`');
    await queryRunner.query('DROP TABLE `session`');
    await queryRunner.query('DROP TABLE `user`');

    // ↩ 3. Rebuild the old user and book tables (copied from InitialSchema)
    await queryRunner.query(
      'CREATE TABLE `user` (`id` int NOT NULL AUTO_INCREMENT, `name` varchar(255) NOT NULL, `email` varchar(255) NOT NULL, `password` varchar(255) NOT NULL, `role` varchar(255) NOT NULL, `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );
    await queryRunner.query(
      'CREATE TABLE `book` (`id` int NOT NULL AUTO_INCREMENT, `title` varchar(255) NOT NULL, `author` varchar(255) NOT NULL, `price` int NOT NULL, `description` varchar(255) NOT NULL, `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), `addedById` int NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB',
    );

    // ↩ 1. Plug the old links back in, with their original names
    await queryRunner.query(
      'ALTER TABLE `book` ADD CONSTRAINT `FK_64b1e69016cecd7eebd00bdbeb4` FOREIGN KEY (`addedById`) REFERENCES `user`(`id`) ON DELETE NO ACTION ON UPDATE NO ACTION',
    );
    await queryRunner.query(
      'ALTER TABLE `product` ADD CONSTRAINT `FK_b5effca691499d21c5ec683ced6` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE NO ACTION ON UPDATE NO ACTION',
    );
    await queryRunner.query(
      'ALTER TABLE `inventory_ledger` ADD CONSTRAINT `FK_256512206717a9eaabace26c362` FOREIGN KEY (`performed_by`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION',
    );
  }
}
