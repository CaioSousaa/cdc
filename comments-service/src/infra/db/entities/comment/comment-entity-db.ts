// Acoplamento de schema: colunas desta entidade viram os campos do evento Kafka
// (source connector lê comments_db). Qualquer rename/retype aqui exige a mesma
// mudança na migration da réplica em posts-service/src/infra/db/migrations, senão
// o sink falha.
import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity({ name: "comments" })
export class CommentEntityDb {
  @PrimaryGeneratedColumn({ type: "bigint" })
  id!: number;

  @Column({ name: "text", type: "text" })
  text!: string;

  @Column({ name: "post_id", type: "bigint" })
  postId!: number;
}
