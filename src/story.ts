// The old beans' story: eight pages, one read at each old place you open. The pages you have read stay with your
// profile, so the story goes on in your next game where it stopped in this one.

import { storeGet, storeSet } from './couch';

const KEY = 'beanopocene.pages';
export const PAGES = 8;

export const pagesRead = (): number => {
  const n = Number(storeGet(KEY));
  return Number.isInteger(n) && n > 0 ? Math.min(PAGES, n) : 0;
};

/** One more page is read. */
export function readPage(): void {
  if (pagesRead() < PAGES) storeSet(KEY, String(pagesRead() + 1));
}
