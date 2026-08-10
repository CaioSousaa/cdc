import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { CommentEntityDb } from "./comment-entity-db";

@Entity({ name: "posts" })
export class PostEntityDb {
  @PrimaryGeneratedColumn({ type: "bigint" })
  id!: number;

  @Column({ name: "content", type: "text" })
  content!: string;

  @OneToMany(() => CommentEntityDb, (comment) => comment.post)
  comments!: CommentEntityDb[];
}
