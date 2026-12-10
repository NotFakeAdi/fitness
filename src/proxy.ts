import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/config";

/**
 * Auth gate (Next 16 proxy, formerly middleware).
 *
 * - Supabase not configured: everything passes through (local-only builds and
 *   the e2e suite rely on this).
 * - App routes (/dashboard, /training, /food, /progress, /profile, /people) and /admin
 *   need a signed-in, non-revoked user; otherwise -> /login?next=<path>.
 * - /admin additionally needs role 'admin' (else -> /dashboard).
 * - Signed in on /login -> /dashboard.
 * - The user is validated with auth.getUser() (Auth server), never getSession().
 */
const APP_PREFIXES = ["/dashboard", "/training", "/food", "/progress", "/profile", "/people", "/admin"];

const matchesPrefix = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export async function proxy(request: NextRequest) {
  if (!isSupabaseConfigured()) return NextResponse.next();

  const path = request.nextUrl.pathname;
  const isProtected = APP_PREFIXES.some((p) => matchesPrefix(path, p));
  const isLogin = path === "/login";
  if (!isProtected && !isLogin) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(toSet, headers) {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  // Redirect while keeping any refreshed / cleared auth cookies.
  const redirectTo = (pathname: string, params: Record<string, string> = {}, clearAuth = false) => {
    const url = request.nextUrl.clone();
    url.pathname = pathname;
    url.search = "";
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = NextResponse.redirect(url);
    for (const c of response.cookies.getAll()) res.cookies.set(c);
    if (clearAuth) {
      for (const c of request.cookies.getAll()) if (c.name.startsWith("sb-")) res.cookies.delete(c.name);
    }
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  };

  const { data } = await supabase.auth.getUser();
  const user = data.user;

  if (!user) {
    if (isProtected) return redirectTo("/login", { next: `${path}${request.nextUrl.search}` });
    return response;
  }

  if (isLogin) return redirectTo("/dashboard");

  // One small read per protected request: revoked users are signed out here.
  const { data: profile } = await supabase.from("profiles").select("status, role").eq("id", user.id).maybeSingle();
  if (profile?.status === "revoked") {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return redirectTo("/login", { error: "revoked" }, true);
  }
  if (matchesPrefix(path, "/admin") && profile?.role !== "admin") return redirectTo("/dashboard");

  return response;
}

export const config = {
  matcher: [
    // Everything except Next internals, API routes, the OAuth callback, PWA files and static assets.
    "/((?!_next/static|_next/image|api/|auth/callback|favicon\\.ico|icon\\.png|apple-icon\\.png|icons/|manifest\\.webmanifest|sw\\.js|robots\\.txt|sitemap\\.xml|.*\\.(?:png|jpe?g|gif|svg|webp|avif|ico|txt|xml|js|css|map|woff2?)$).*)",
  ],
};
