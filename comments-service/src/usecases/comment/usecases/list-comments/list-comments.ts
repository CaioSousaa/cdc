import { Comment } from "../../../../domain/entities/comment";
import { ICommentRepository } from "../../../ports/IComment-repository";

export class ListComments {
  constructor(private readonly commentRepository: ICommentRepository) {}

  async execute(): Promise<Comment[]> {
    return this.commentRepository.findAll();
  }
}
