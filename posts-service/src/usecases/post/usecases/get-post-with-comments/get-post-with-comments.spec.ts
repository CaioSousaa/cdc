import { describe, expect, it } from "vitest";
import { Post, PostComment } from "../../../../domain/entities/post";
import { InMemoryPostRepository } from "../../in-memory/in-memory-post-repository";
import { GetPostWithComments } from "./get-post-with-comments";

function makeSut() {
  const repository = new InMemoryPostRepository();
  const sut = new GetPostWithComments(repository);
  return { sut, repository };
}

describe("GetPostWithComments", () => {
  it("devolve post existente com seus comentários", async () => {
    const { sut, repository } = makeSut();
    const created = await repository.create(
      new Post("post com comentários", undefined, [
        new PostComment(1, "primeiro", 1),
        new PostComment(2, "segundo", 1),
      ])
    );

    const post = await sut.execute({ id: created.id! });

    expect(post.comments).toHaveLength(2);
  });

  it("devolve comments vazio quando post não tem comentários", async () => {
    const { sut, repository } = makeSut();
    const created = await repository.create(new Post("post sem comentários"));

    const post = await sut.execute({ id: created.id! });

    expect(post.comments).toEqual([]);
  });

  it("lança erro 404 quando post não existe", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ id: 999 })).rejects.toMatchObject({ statusCode: 404 });
  });
});
