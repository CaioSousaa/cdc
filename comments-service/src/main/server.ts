import "reflect-metadata";
import express from "express";
import { env } from "./config/env";
import { dataSource } from "../infra/db/data-source";
import { errorHandler } from "./middleware/error-handler";
import { requestLogger } from "./middleware/request-logger";
import { routes } from "./routes";

async function bootstrap(): Promise<void> {
  await dataSource.initialize();

  const app = express();
  app.use(express.json());
  app.use(requestLogger);
  app.use(routes);
  app.use(errorHandler);

  app.listen(env.PORT, () => {
    console.log(`comments-service rodando na porta ${env.PORT}`);
    console.log(`conectado ao banco ${env.DB_NAME}@${env.DB_HOST}:${env.DB_PORT}`);
  });
}

bootstrap();
