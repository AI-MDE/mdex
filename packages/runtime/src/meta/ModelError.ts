/** A design that does not load: every problem, each with its file. */
export class ModelError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`The application's design is not valid:\n${problems.map((p) => `  ${p}`).join("\n")}`);
    this.name = "ModelError";
    this.problems = problems;
  }
}
