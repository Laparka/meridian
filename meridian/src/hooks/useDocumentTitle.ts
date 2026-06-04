import { useEffect } from 'react';
import { DEFAULT_TITLE } from '../lib/app-meta.ts';

export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    document.title = title || DEFAULT_TITLE;
    return () => { document.title = DEFAULT_TITLE; };
  }, [title]);
}
