import { Comment } from "../../domain/entities/comment";

export interface ICommentRepository {
  create(comment: Comment): Promise<Comment>;
  findAll(): Promise<Comment[]>;
}
