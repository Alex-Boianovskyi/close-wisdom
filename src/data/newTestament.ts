import booksData from './ohienko_books.json';

export interface Verse {
  number: number;
  text: string;
}

export interface Chapter {
  number: number;
  title?: string;
  verses: Verse[];
}

export interface BibleBook {
  id: string;
  name: string;
  shortName: string;
  testament: 'OT' | 'NT';
  chapters: Chapter[];
}

export type TestamentFilter = 'ALL' | 'OT' | 'NT';

export const BIBLE_BOOKS: BibleBook[] = booksData as BibleBook[];
export const OLD_TESTAMENT_BOOKS: BibleBook[] = BIBLE_BOOKS.filter(
  (book) => book.testament === 'OT',
);
export const NEW_TESTAMENT_BOOKS: BibleBook[] = BIBLE_BOOKS.filter(
  (book) => book.testament === 'NT',
);