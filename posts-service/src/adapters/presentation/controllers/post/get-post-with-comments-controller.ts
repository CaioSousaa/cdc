import { Request, Response } from "express";
import { z } from "zod";
import { GetPostWithComments } from "../../../../usecases/post/usecases/get-post-with-comments/get-post-with-comments";
import { AppError } from "../../../errors/app-error";

const paramsSchema = z.object({
  id: z.coerce.number({ invalid_type_error: "id inválido" }).int().positive("id inválido"),
});

export class GetPostWithCommentsController {
  constructor(private readonly getPostWithComments: GetPostWithComments) {}

  async handle(req: Request, res: Response): Promise<void> {
    const parsed = paramsSchema.safeParse(req.params);
    if (!parsed.success) {
      throw new AppError("id inválido");
    }

    const post = await this.getPostWithComments.execute({ id: parsed.data.id });
    res.status(200).json({
      id: post.id,
      content: post.content,
      comments: post.comments.map((comment) => ({
        id: comment.id,
        text: comment.text,
        postId: comment.postId,
      })),
    });
  }
}
