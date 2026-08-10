import { Router } from "express";
import { commentRoutes } from "./comment-routes";

export const routes = Router();

routes.use(commentRoutes);
