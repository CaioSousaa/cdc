import { Repository } from "typeorm";
import { Post, PostComment } from "../../../domain/entities/post";
import { CommentEntityDb } from "../../../infra/db/entities/post/comment-entity-db";
import { PostEntityDb } from "../../../infra/db/entities/post/post-entity-db";
import { IPostRepository } from "../../../usecases/ports/IPost-repository";

export class TypeOrmPostRepository implements IPostRepository {
  constructor(private readonly repository: Repository<PostEntityDb>) {}

  async create(post: Post): Promise<Post> {
    const entity = this.repository.create({ content: post.content });
    const saved = await this.repository.save(entity);
    return this.toDomain(saved);
  }

  async findAll(): Promise<Post[]> {
    const entities = await this.repository.find();
    return entities.map((entity) => this.toDomain(entity));
  }

  async findById(id: number): Promise<Post | null> {
    // "comments" é tabela réplica read-only, alimentada via CDC pelo sink connector.
    const entity = await this.repository.findOne({
      where: { id },
      relations: { comments: true },
      order: { comments: { id: "ASC" } },
    });
    return entity ? this.toDomain(entity) : null;
  }

  private toDomain(entity: PostEntityDb): Post {
    const comments = (entity.comments ?? []).map(
      (comment: CommentEntityDb) =>
        new PostComment(Number(comment.id), comment.text, Number(comment.postId))
    );
    return new Post(entity.content, Number(entity.id), comments);
  }
}
