import { NextFunction, Request, Response, Router } from "express";
import { makeCreateCommentController } from "../factories/create-comment-factory";
import { makeListCommentsController } from "../factories/list-comments-factory";

function adapt(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export const commentRoutes = Router();

commentRoutes.post(
  "/comments",
  adapt((req, res) => makeCreateCommentController().handle(req, res))
);

commentRoutes.get(
  "/comments",
  adapt((req, res) => makeListCommentsController().handle(req, res))
);
