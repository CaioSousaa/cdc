import { Comment } from "../../../../domain/entities/comment";
import { ICommentRepository } from "../../../ports/IComment-repository";
import { ICreateCommentDto } from "./dto/ICreate-comment-dto";

export class CreateComment {
  constructor(private readonly commentRepository: ICommentRepository) {}

  async execute(dto: ICreateCommentDto): Promise<Comment> {
    const comment = new Comment(dto.text, dto.postId);
    return this.commentRepository.create(comment);
  }
}
