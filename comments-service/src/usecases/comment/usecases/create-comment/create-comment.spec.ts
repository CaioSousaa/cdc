import { describe, expect, it } from "vitest";
import { InMemoryCommentRepository } from "../../in-memory/in-memory-comment-repository";
import { CreateComment } from "./create-comment";

function makeSut() {
  const repository = new InMemoryCommentRepository();
  const sut = new CreateComment(repository);
  return { sut, repository };
}

describe("CreateComment", () => {
  it("cria comentário válido e devolve id preenchido", async () => {
    const { sut } = makeSut();

    const comment = await sut.execute({ text: "Excelente vídeo!", postId: 1 });

    expect(comment.id).toBeDefined();
    expect(comment.text).toBe("Excelente vídeo!");
    expect(comment.postId).toBe(1);
  });

  it("rejeita text vazio", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ text: "", postId: 1 })).rejects.toThrow();
  });

  it("rejeita text acima do limite", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ text: "a".repeat(2001), postId: 1 })).rejects.toThrow();
  });

  it("rejeita postId zero", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ text: "válido", postId: 0 })).rejects.toThrow();
  });

  it("rejeita postId negativo", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ text: "válido", postId: -1 })).rejects.toThrow();
  });

  it("rejeita postId não inteiro", async () => {
    const { sut } = makeSut();

    await expect(sut.execute({ text: "válido", postId: 1.5 })).rejects.toThrow();
  });
});
