import "reflect-metadata";
import { DataSource } from "typeorm";
import { env } from "../../main/config/env";
import { CommentEntityDb } from "./entities/comment/comment-entity-db";

export const dataSource = new DataSource({
  type: "postgres",
  host: env.DB_HOST,
  port: env.DB_PORT,
  username: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  synchronize: false,
  entities: [CommentEntityDb],
  migrations: [__dirname + "/migrations/*.{ts,js}"],
});
