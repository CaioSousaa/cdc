import { describe, expect, it } from "vitest";
import { Post } from "../../../../domain/entities/post";
import { InMemoryPostRepository } from "../../in-memory/in-memory-post-repository";
import { ListPosts } from "./list-posts";

function makeSut() {
  const repository = new InMemoryPostRepository();
  const sut = new ListPosts(repository);
  return { sut, repository };
}

describe("ListPosts", () => {
  it("lista posts retornando o que foi criado", async () => {
    const { sut, repository } = makeSut();
    await repository.create(new Post("post 1"));

    const posts = await sut.execute();

    expect(posts).toHaveLength(1);
    expect(posts[0].content).toBe("post 1");
  });

  it("lista vazia quando não há posts", async () => {
    const { sut } = makeSut();

    const posts = await sut.execute();

    expect(posts).toEqual([]);
  });
});
