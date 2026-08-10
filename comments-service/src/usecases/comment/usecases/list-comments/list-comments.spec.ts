import { describe, expect, it } from "vitest";
import { Comment } from "../../../../domain/entities/comment";
import { InMemoryCommentRepository } from "../../in-memory/in-memory-comment-repository";
import { ListComments } from "./list-comments";

function makeSut() {
  const repository = new InMemoryCommentRepository();
  const sut = new ListComments(repository);
  return { sut, repository };
}

describe("ListComments", () => {
  it("lista comentários retornando o que foi criado", async () => {
    const { sut, repository } = makeSut();
    await repository.create(new Comment("comentário 1", 1));

    const comments = await sut.execute();

    expect(comments).toHaveLength(1);
    expect(comments[0].text).toBe("comentário 1");
    expect(comments[0].postId).toBe(1);
  });

  it("lista vazia quando não há comentários", async () => {
    const { sut } = makeSut();

    const comments = await sut.execute();

    expect(comments).toEqual([]);
  });
});
