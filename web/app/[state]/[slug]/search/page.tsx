import { Suspense } from 'react';
import SearchView from './search-view';

export const dynamic = 'force-static';

export default function SearchPage() {
  return (
    <Suspense fallback={<div><p className="text-muted">Loading...</p></div>}>
      <SearchView />
    </Suspense>
  );
}
