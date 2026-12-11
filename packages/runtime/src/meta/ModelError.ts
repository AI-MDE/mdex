/** A design that does not load: every problem, each with its file. */
export class ModelError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`The application's design is not valid:\n${problems.map((p) => `  ${p}`).join("\n")}`);
    this.name = "ModelError";
    this.problems = problems;
  }
}

/** What a fault in the design does when the application starts (MODEL_ERROR). A const object, not an `enum`: Node runs
 *  the runtime's TypeScript by stripping its types, and an enum is code it can't strip. */
export const OnModelError = {
  /** The part the fault is in is left out, and the fault reported; the rest of the application runs. */
  LeaveOut: "leave-out",
  /** The application doesn't start; every fault is listed. */
  Stop: "stop",
} as const;
export type OnModelError = (typeof OnModelError)[keyof typeof OnModelError];
