import "reflect-metadata";
import { DataSource } from "typeorm";
import { env } from "../../main/config/env";
import { CommentEntityDb } from "./entities/post/comment-entity-db";
import { PostEntityDb } from "./entities/post/post-entity-db";

export const dataSource = new DataSource({
  type: "postgres",
  host: env.DB_HOST,
  port: env.DB_PORT,
  username: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  synchronize: false,
  entities: [PostEntityDb, CommentEntityDb],
  migrations: [__dirname + "/migrations/*.{ts,js}"],
});
