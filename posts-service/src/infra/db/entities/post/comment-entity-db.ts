import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { PostEntityDb } from "./post-entity-db";

@Entity({ name: "comments" })
export class CommentEntityDb {
  @PrimaryColumn({ type: "bigint" })
  id!: number;

  @Column({ name: "text", type: "text" })
  text!: string;

  @Column({ name: "post_id", type: "bigint" })
  postId!: number;

  @ManyToOne(() => PostEntityDb, (post) => post.comments)
  @JoinColumn({ name: "post_id" })
  post!: PostEntityDb;
}
