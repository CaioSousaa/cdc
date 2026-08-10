import { Post } from "../../../domain/entities/post";
import { IPostRepository } from "../../ports/IPost-repository";

export class InMemoryPostRepository implements IPostRepository {
  private posts: Post[] = [];
  private nextId = 1;

  async create(post: Post): Promise<Post> {
    const created = new Post(post.content, this.nextId++, post.comments);
    this.posts.push(created);
    return created;
  }

  async findAll(): Promise<Post[]> {
    return this.posts;
  }

  async findById(id: number): Promise<Post | null> {
    return this.posts.find((p) => p.id === id) ?? null;
  }
}
