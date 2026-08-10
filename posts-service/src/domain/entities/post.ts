export class DomainError extends Error {}

const MAX_CONTENT_LENGTH = 5000;

export class Post {
  public readonly id?: number;
  public readonly content: string;
  public readonly comments: PostComment[];

  constructor(content: string, id?: number, comments: PostComment[] = []) {
    if (!content || content.trim().length === 0) {
      throw new DomainError("content é obrigatório");
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      throw new DomainError(`content excede o limite de ${MAX_CONTENT_LENGTH} caracteres`);
    }

    this.content = content;
    this.id = id;
    this.comments = comments;
  }
}

export class PostComment {
  constructor(
    public readonly id: number,
    public readonly text: string,
    public readonly postId: number
  ) {}
}
