import { Request, Response } from "express";
import { z } from "zod";
import { DomainError } from "../../../../domain/entities/post";
import { CreatePost } from "../../../../usecases/post/usecases/create-post/create-post";
import { AppError } from "../../../errors/app-error";

const bodySchema = z.object({
  content: z.string({ required_error: "content é obrigatório" }).min(1, "content é obrigatório"),
});

export class CreatePostController {
  constructor(private readonly createPost: CreatePost) {}

  async handle(req: Request, res: Response): Promise<void> {
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("content é obrigatório");
    }

    try {
      const post = await this.createPost.execute(parsed.data);
      res.status(201).json({ id: post.id, content: post.content });
    } catch (error) {
      if (error instanceof DomainError) {
        throw new AppError(error.message);
      }
      throw error;
    }
  }
}
