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

  console.log(
    `[comments-service] conectado em postgres://${env.DB_USER}@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`
  );

  app.listen(env.PORT, () => {
    console.log(`[comments-service] escutando em http://localhost:${env.PORT}`);
  });
}

bootstrap();
