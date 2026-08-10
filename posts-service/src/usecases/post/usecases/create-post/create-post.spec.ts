import { describe, expect, it } from "vitest";
import { InMemoryPostRepository } from "../../in-memory/in-memory-post-repository";
import { CreatePost } from "./create-post";

function makeSut() {
  const repository = new InMemoryPostRepository();
  const sut = new CreatePost(repository);
  return { sut, repository };
}

describe("CreatePost", () => {
  it("cria post com conteúdo válido e devolve id preenchido", async () => {
    const { sut } = makeSut();

    const post = await sut.execute({ content: "post válido" });

    expect(post.id).toBeDefined();
    expect(post.content).toBe("post válido");
  });

  it("rejeita conteúdo vazio", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ content: "" })).rejects.toThrow();
  });

  it("rejeita conteúdo acima do limite", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ content: "a".repeat(5001) })).rejects.toThrow();
  });
});
