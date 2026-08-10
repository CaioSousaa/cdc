import { CreatePostController } from "../../adapters/presentation/controllers/post/create-post-controller";
import { TypeOrmPostRepository } from "../../external/repositories/post/typeOrm-post-repository";
import { PostEntityDb } from "../../infra/db/entities/post/post-entity-db";
import { dataSource } from "../../infra/db/data-source";
import { CreatePost } from "../../usecases/post/usecases/create-post/create-post";

export function makeCreatePostController(): CreatePostController {
  const repository = new TypeOrmPostRepository(dataSource.getRepository(PostEntityDb));
  const createPost = new CreatePost(repository);
  return new CreatePostController(createPost);
}
