/** Whether a user may log in at all: a disabled user is refused whatever its roles and links. */
export const UserStatus = {
  Active: "active",
  Disabled: "disabled",
} as const;

export type UserStatusValue = (typeof UserStatus)[keyof typeof UserStatus];

export const isUserStatus = (value: unknown): value is UserStatusValue =>
  Object.values(UserStatus).includes(value as UserStatusValue);
