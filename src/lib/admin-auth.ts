import { redirect } from "next/navigation";
import { currentUser, userFromRequest } from "./session";

/** Admins are signed-in users with role=admin (granted from ADMIN_EMAILS at sign-in). */
export async function isAdmin(): Promise<boolean> {
  return (await currentUser())?.role === "admin";
}

/** For admin pages and server actions. Returns the admin's email for the audit log. */
export async function requireAdmin(): Promise<string> {
  const u = await currentUser();
  if (!u) redirect("/login?next=/admin");
  if (u.role !== "admin") redirect("/account?error=not_admin");
  return u.email;
}

/** For admin route handlers. */
export async function isAdminRequest(req: Request): Promise<boolean> {
  return (await userFromRequest(req))?.role === "admin";
}
