import { Request, Response } from "express";
import { ListPosts } from "../../../../usecases/post/usecases/list-posts/list-posts";

export class ListPostsController {
  constructor(private readonly listPosts: ListPosts) { }

  async handle(req: Request, res: Response): Promise<void> {
    const posts = await this.listPosts.execute();
    res.status(200).json(posts.map((post) => ({ id: post.id, content: post.content })));
  }
}
