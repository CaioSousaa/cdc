import { NextFunction, Request, Response } from "express";
import { AppError } from "../../adapters/errors/app-error";

export function errorHandler(
  error: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  console.error(error.stack);
  res.status(500).json({ error: "erro interno do servidor" });
}
