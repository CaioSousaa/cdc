import { GetPostWithCommentsController } from "../../adapters/presentation/controllers/post/get-post-with-comments-controller";
import { TypeOrmPostRepository } from "../../external/repositories/post/typeOrm-post-repository";
import { PostEntityDb } from "../../infra/db/entities/post/post-entity-db";
import { dataSource } from "../../infra/db/data-source";
import { GetPostWithComments } from "../../usecases/post/usecases/get-post-with-comments/get-post-with-comments";

export function makeGetPostWithCommentsController(): GetPostWithCommentsController {
  const repository = new TypeOrmPostRepository(dataSource.getRepository(PostEntityDb));
  const getPostWithComments = new GetPostWithComments(repository);
  return new GetPostWithCommentsController(getPostWithComments);
}
