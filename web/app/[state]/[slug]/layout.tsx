import JurisdictionShell from './jurisdiction-shell';

// All data for /[state]/[slug]/* is loaded client-side from /api/v1/*, so
// cache the static HTML shell at the edge instead of invoking a serverless
// function on every repeat request.
export const dynamic = 'force-static';

export default async function JurisdictionLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ state: string; slug: string }>;
}) {
  const { state, slug } = await params;
  return (
    <JurisdictionShell state={state} slug={slug}>
      {children}
    </JurisdictionShell>
  );
}
