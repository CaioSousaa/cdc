import { Post } from "../../../../domain/entities/post";
import { AppError } from "../../../../adapters/errors/app-error";
import { IPostRepository } from "../../../ports/IPost-repository";
import { IGetPostWithCommentsDto } from "./dto/IGet-post-with-comments-dto";

export class GetPostWithComments {
  constructor(private readonly postRepository: IPostRepository) {}

  async execute(dto: IGetPostWithCommentsDto): Promise<Post> {
    const post = await this.postRepository.findById(dto.id);
    if (!post) {
      throw new AppError("post não encontrado", 404);
    }
    return post;
  }
}
