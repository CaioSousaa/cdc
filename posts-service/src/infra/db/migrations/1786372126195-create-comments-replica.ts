import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCommentsReplica1786372126195 implements MigrationInterface {
  name = "CreateCommentsReplica1786372126195";

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Sem foreign key para "posts": o sink pode entregar um comentário de um post
    // que ainda não existe (ou que já foi apagado localmente), e uma FK faria o
    // conector entrar em estado FAILED.
    await queryRunner.query(`
      CREATE TABLE "comments" (
        "id" BIGINT PRIMARY KEY,
        "text" TEXT,
        "post_id" BIGINT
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
