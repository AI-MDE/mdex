/** Application-owned API boundary. Security, user-task assignments and business operations remain with the app. */
export interface ApplicationServiceProvider {
  executeOperation(operation: string, input: unknown, context: Record<string, unknown>): Promise<unknown>;
  notifyActivityCreated(activity: Record<string, unknown>): Promise<void>;
}
