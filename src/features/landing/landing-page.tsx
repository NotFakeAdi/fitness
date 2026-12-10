import { ClosingCta, Features, Hero, LandingFooter, LandingNav, Privacy } from "./sections";

/**
 * Public landing page. A server component with no data fetching, so the route
 * can be prerendered as static HTML. Wire it in from src/app/(public)/page.tsx:
 *   export default function Page() { return <LandingPage />; }
 */
export function LandingPage() {
  return (
    <div className="min-h-dvh text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-peach focus:px-3 focus:py-2 focus:font-semibold focus:text-bg">
        Skip to content
      </a>
      <LandingNav />
      <main id="main">
        <Hero />
        <Features />
        <Privacy />
        <ClosingCta />
      </main>
      <LandingFooter />
    </div>
  );
}
