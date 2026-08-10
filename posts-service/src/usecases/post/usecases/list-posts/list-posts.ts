import { Post } from "../../../../domain/entities/post";
import { IPostRepository } from "../../../ports/IPost-repository";

export class ListPosts {
  constructor(private readonly postRepository: IPostRepository) {}

  async execute(): Promise<Post[]> {
    return this.postRepository.findAll();
  }
}
