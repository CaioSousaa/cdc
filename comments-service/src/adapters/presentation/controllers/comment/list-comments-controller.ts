import { Request, Response } from "express";
import { ListComments } from "../../../../usecases/comment/usecases/list-comments/list-comments";

export class ListCommentsController {
  constructor(private readonly listComments: ListComments) {}

  async handle(req: Request, res: Response): Promise<void> {
    const comments = await this.listComments.execute();
    res
      .status(200)
      .json(comments.map((comment) => ({ id: comment.id, text: comment.text, postId: comment.postId })));
  }
}
