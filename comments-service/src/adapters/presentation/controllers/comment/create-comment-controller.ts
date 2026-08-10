import { Request, Response } from "express";
import { z } from "zod";
import { DomainError } from "../../../../domain/entities/comment";
import { CreateComment } from "../../../../usecases/comment/usecases/create-comment/create-comment";
import { AppError } from "../../../errors/app-error";

const bodySchema = z.object({
  text: z.string({ required_error: "text é obrigatório" }).min(1, "text é obrigatório"),
  postId: z.number({
    required_error: "postId é obrigatório",
    invalid_type_error: "postId é obrigatório",
  }),
});

export class CreateCommentController {
  constructor(private readonly createComment: CreateComment) {}

  async handle(req: Request, res: Response): Promise<void> {
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.errors[0]?.message ?? "payload inválido");
    }

    try {
      const comment = await this.createComment.execute(parsed.data);
      res.status(201).json({ id: comment.id, text: comment.text, postId: comment.postId });
    } catch (error) {
      if (error instanceof DomainError) {
        throw new AppError(error.message);
      }
      throw error;
    }
  }
}
