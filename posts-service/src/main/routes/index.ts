import { Router } from "express";
import { postRoutes } from "./post-routes";

export const routes = Router();

routes.use(postRoutes);
