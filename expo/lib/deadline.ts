/** Thrown when a request got no answer in time. */
export class DeadlineError extends Error {
  constructor() {
    super("No answer in time");
    this.name = "DeadlineError";
  }
}

/**
 * The promise, or a DeadlineError when it has not settled in time. Screens wrap their first load in this, so a
 * request that never answers becomes the screen's error state with "Opnieuw proberen" instead of placeholders
 * that stay forever.
 */
export function withDeadline<T>(promise: Promise<T>, ms = 20_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DeadlineError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("Request failed"));
      },
    );
  });
}
