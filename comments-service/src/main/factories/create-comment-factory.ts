import { CreateCommentController } from "../../adapters/presentation/controllers/comment/create-comment-controller";
import { TypeOrmCommentRepository } from "../../external/repositories/comment/typeOrm-comment-repository";
import { CommentEntityDb } from "../../infra/db/entities/comment/comment-entity-db";
import { dataSource } from "../../infra/db/data-source";
import { CreateComment } from "../../usecases/comment/usecases/create-comment/create-comment";

export function makeCreateCommentController(): CreateCommentController {
  const repository = new TypeOrmCommentRepository(dataSource.getRepository(CommentEntityDb));
  const createComment = new CreateComment(repository);
  return new CreateCommentController(createComment);
}
