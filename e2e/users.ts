// The two Clerk test users. auth.setup.ts creates them in your development app if missing.
export const USER = {
  email: process.env.E2E_CLERK_USER_EMAIL ?? "lendloop+clerk_test@example.com",
  first: "Test",
  last: "Neighbour",
  state: "playwright/.clerk/user.json",
};
export const ADMIN = {
  email: process.env.E2E_CLERK_ADMIN_EMAIL ?? "lendloop-admin+clerk_test@example.com",
  first: "Test",
  last: "Admin",
  state: "playwright/.clerk/admin.json",
};
