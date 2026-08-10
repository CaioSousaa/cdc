import { ListCommentsController } from "../../adapters/presentation/controllers/comment/list-comments-controller";
import { TypeOrmCommentRepository } from "../../external/repositories/comment/typeOrm-comment-repository";
import { CommentEntityDb } from "../../infra/db/entities/comment/comment-entity-db";
import { dataSource } from "../../infra/db/data-source";
import { ListComments } from "../../usecases/comment/usecases/list-comments/list-comments";

export function makeListCommentsController(): ListCommentsController {
  const repository = new TypeOrmCommentRepository(dataSource.getRepository(CommentEntityDb));
  const listComments = new ListComments(repository);
  return new ListCommentsController(listComments);
}
