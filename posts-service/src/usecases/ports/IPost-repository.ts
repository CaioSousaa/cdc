import { Post } from "../../domain/entities/post";

export interface IPostRepository {
  create(post: Post): Promise<Post>;
  findAll(): Promise<Post[]>;
  findById(id: number): Promise<Post | null>;
}
