/** Public pages (landing, login): no app shell, no local-DB bootstrap. */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh">{children}</div>;
}
