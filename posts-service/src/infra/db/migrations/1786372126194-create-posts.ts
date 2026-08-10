import { MigrationInterface, QueryRunner } from "typeorm";

export class CreatePosts1786372126194 implements MigrationInterface {
  name = "CreatePosts1786372126194";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "posts" (
        "id" BIGSERIAL PRIMARY KEY,
        "content" TEXT NOT NULL
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "posts"`);
  }
}
