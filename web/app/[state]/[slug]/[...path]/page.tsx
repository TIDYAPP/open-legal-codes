import CodeView from './code-view';

export const dynamic = 'force-static';

export default async function CodePage({
  params,
}: {
  params: Promise<{ state: string; slug: string; path: string[] }>;
}) {
  const { path } = await params;
  return <CodeView codePath={path.join('/')} />;
}
