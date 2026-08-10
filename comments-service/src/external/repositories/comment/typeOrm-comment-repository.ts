import { Repository } from "typeorm";
import { Comment } from "../../../domain/entities/comment";
import { CommentEntityDb } from "../../../infra/db/entities/comment/comment-entity-db";
import { ICommentRepository } from "../../../usecases/ports/IComment-repository";

export class TypeOrmCommentRepository implements ICommentRepository {
  constructor(private readonly repository: Repository<CommentEntityDb>) {}

  async create(comment: Comment): Promise<Comment> {
    const entity = this.repository.create({ text: comment.text, postId: comment.postId });
    const saved = await this.repository.save(entity);
    return this.toDomain(saved);
  }

  async findAll(): Promise<Comment[]> {
    const entities = await this.repository.find();
    return entities.map((entity) => this.toDomain(entity));
  }

  private toDomain(entity: CommentEntityDb): Comment {
    return new Comment(entity.text, Number(entity.postId), Number(entity.id));
  }
}
