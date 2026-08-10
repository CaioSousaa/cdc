import { Comment } from "../../../domain/entities/comment";
import { ICommentRepository } from "../../ports/IComment-repository";

export class InMemoryCommentRepository implements ICommentRepository {
  private comments: Comment[] = [];
  private nextId = 1;

  async create(comment: Comment): Promise<Comment> {
    const created = new Comment(comment.text, comment.postId, this.nextId++);
    this.comments.push(created);
    return created;
  }

  async findAll(): Promise<Comment[]> {
    return this.comments;
  }
}
