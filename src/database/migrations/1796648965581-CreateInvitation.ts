import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInvitation1796648965581 implements MigrationInterface {
  name = 'CreateInvitation1796648965581';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`invitation\` (\`id\` varchar(36) NOT NULL, \`email\` varchar(255) NOT NULL, \`role\` enum ('admin', 'sales_rep') NOT NULL, \`first_name\` varchar(100) NOT NULL, \`last_name\` varchar(100) NOT NULL, \`phone\` varchar(30) NULL, \`invited_by\` varchar(36) NOT NULL, \`token_hash\` char(64) NOT NULL, \`expires_at\` datetime NOT NULL, \`accepted_at\` datetime NULL, \`accepted_user_id\` varchar(36) NULL, \`revoked_at\` datetime NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`uq_invitation_token_hash\` (\`token_hash\`), INDEX \`idx_invitation_email\` (\`email\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`invitation\` ADD CONSTRAINT \`fk_invitation_accepted_user\` FOREIGN KEY (\`accepted_user_id\`) REFERENCES \`user\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`invitation\` ADD CONSTRAINT \`fk_invitation_invited_by\` FOREIGN KEY (\`invited_by\`) REFERENCES \`user\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`invitation\` DROP FOREIGN KEY \`fk_invitation_invited_by\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`invitation\` DROP FOREIGN KEY \`fk_invitation_accepted_user\``,
    );
    await queryRunner.query(
      `DROP INDEX \`idx_invitation_email\` ON \`invitation\``,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_invitation_token_hash\` ON \`invitation\``,
    );
    await queryRunner.query(`DROP TABLE \`invitation\``);
  }
}
