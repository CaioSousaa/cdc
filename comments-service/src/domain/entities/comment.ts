export class DomainError extends Error {}

const MAX_TEXT_LENGTH = 2000;

export class Comment {
  public readonly id?: number;
  public readonly text: string;
  public readonly postId: number;

  constructor(text: string, postId: number, id?: number) {
    if (!text || text.trim().length === 0) {
      throw new DomainError("text é obrigatório");
    }
    if (text.length > MAX_TEXT_LENGTH) {
      throw new DomainError(`text excede o limite de ${MAX_TEXT_LENGTH} caracteres`);
    }
    if (!Number.isInteger(postId) || postId <= 0) {
      throw new DomainError("postId deve ser um inteiro positivo");
    }

    this.text = text;
    this.postId = postId;
    this.id = id;
  }
}
