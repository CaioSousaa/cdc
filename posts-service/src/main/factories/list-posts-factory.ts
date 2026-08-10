import { ListPostsController } from "../../adapters/presentation/controllers/post/list-posts-controller";
import { TypeOrmPostRepository } from "../../external/repositories/post/typeOrm-post-repository";
import { PostEntityDb } from "../../infra/db/entities/post/post-entity-db";
import { dataSource } from "../../infra/db/data-source";
import { ListPosts } from "../../usecases/post/usecases/list-posts/list-posts";

export function makeListPostsController(): ListPostsController {
  const repository = new TypeOrmPostRepository(dataSource.getRepository(PostEntityDb));
  const listPosts = new ListPosts(repository);
  return new ListPostsController(listPosts);
}
