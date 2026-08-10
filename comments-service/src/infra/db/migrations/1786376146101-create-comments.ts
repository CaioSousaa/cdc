import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateComments1786376146101 implements MigrationInterface {
  name = "CreateComments1786376146101";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "comments" (
        "id" BIGSERIAL PRIMARY KEY,
        "text" TEXT NOT NULL,
        "post_id" BIGINT NOT NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_comments_post_id" ON "comments" ("post_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "comments"`);
  }
}
