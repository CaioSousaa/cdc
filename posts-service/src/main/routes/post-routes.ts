import { NextFunction, Request, Response, Router } from "express";
import { makeCreatePostController } from "../factories/create-post-factory";
import { makeGetPostWithCommentsController } from "../factories/get-post-with-comments-factory";
import { makeListPostsController } from "../factories/list-posts-factory";

function adapt(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export const postRoutes = Router();

postRoutes.post(
  "/posts",
  adapt((req, res) => makeCreatePostController().handle(req, res))
);

postRoutes.get(
  "/posts",
  adapt((req, res) => makeListPostsController().handle(req, res))
);

postRoutes.get(
  "/posts/:id",
  adapt((req, res) => makeGetPostWithCommentsController().handle(req, res))
);
