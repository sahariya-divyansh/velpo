import { redirect } from "next/navigation";

/** Admins sign in like everyone else; the admin role comes from ADMIN_EMAILS. */
export default function AdminLogin() {
  redirect("/login?next=/admin");
}
