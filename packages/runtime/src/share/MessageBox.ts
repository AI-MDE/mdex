/** Which of a person's messages: those sent to them, or those they sent. */
export const MessageBox = {
  In: "in",
  Sent: "sent",
} as const;

export type MessageBoxValue = typeof MessageBox[keyof typeof MessageBox];
