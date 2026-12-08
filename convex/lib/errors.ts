import { ConvexError } from "convex/values";

// A validation error tied to one form field, so the app can show it under that field.
// The message is also the error's text, so logs and tests read it like any other error.
export function fieldError(field: string, message: string) {
  return new ConvexError({ field, message });
}
