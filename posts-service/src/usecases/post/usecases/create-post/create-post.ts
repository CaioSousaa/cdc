import { Post } from "../../../../domain/entities/post";
import { IPostRepository } from "../../../ports/IPost-repository";
import { ICreatePostDto } from "./dto/ICreate-post-dto";

export class CreatePost {
  constructor(private readonly postRepository: IPostRepository) {}

  async execute(dto: ICreatePostDto): Promise<Post> {
    const post = new Post(dto.content);
    return this.postRepository.create(post);
  }
}
