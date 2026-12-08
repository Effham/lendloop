import { Avatar, Style } from "@dicebear/core";
import lorelei from "@dicebear/styles/lorelei.json";

// DiceBear "Lorelei": ink line faces that stay readable at 32px, on the app's mint.
// The same seed always draws the same face, and everything is drawn locally, so no
// name or email is sent to a third-party avatar service.
const style = new Style(lorelei);

export function avatarFor(seed: string): string {
  return new Avatar(style, { seed, backgroundColor: ["d1f5e4"] }).toDataUri();
}
