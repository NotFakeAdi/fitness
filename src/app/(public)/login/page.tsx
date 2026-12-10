import type { Metadata } from "next";
import { LoginCard, type LoginError } from "@/features/auth/login-card";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS = new Set<LoginError>(["revoked", "signups_paused", "auth_failed"]);

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const rawError = one(sp.error);
  const error = rawError && ERRORS.has(rawError as LoginError) ? (rawError as LoginError) : null;
  return <LoginCard error={error} next={one(sp.next)} />;
}
