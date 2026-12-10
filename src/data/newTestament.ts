import booksData from './bible_ohienko.json';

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

export const BIBLE_BOOKS: BibleBook[] = booksData as BibleBook[];
