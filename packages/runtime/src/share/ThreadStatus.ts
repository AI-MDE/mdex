/** A note thread's state: open, or resolved (hidden, shown again on a switch). */
export const ThreadStatus = {
  Open: "open",
  Resolved: "resolved",
} as const;

export type ThreadStatusValue = typeof ThreadStatus[keyof typeof ThreadStatus];
