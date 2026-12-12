export const env = (name: string): string | undefined => process.env[name];

export class NewsError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}
