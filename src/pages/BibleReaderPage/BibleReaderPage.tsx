import { type FC, useEffect, useMemo, useRef, useState } from 'react';
import { hapticFeedback } from '@tma.js/sdk-react';

import { Page } from '@/components/Page.tsx';
import {
  BIBLE_BOOKS,
  type TestamentFilter,
} from '@/data/newTestament.ts';
import { bem } from '@/css/bem.ts';

import './BibleReaderPage.css';

const [b, e] = bem('bible-reader');

type PickerMode = 'book' | 'chapter' | 'verse' | null;

const STORAGE_KEY = 'close_wisdom_bible_state_v1';

interface SavedReaderState {
  bookId: string;
  chapterNum: number;
  selectedVerse: number;
  fontSize: number;
}

function loadSavedState(): SavedReaderState {
  const fallback: SavedReaderState = {
    bookId: BIBLE_BOOKS[0]?.id ?? 'genesis',
    chapterNum: 1,
    selectedVerse: 1,
    fontSize: 17,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedReaderState>;

    const matchedBook =
      BIBLE_BOOKS.find((item) => item.id === parsed.bookId) ?? BIBLE_BOOKS[0];
    if (!matchedBook) return fallback;

    const matchedChapter =
      matchedBook.chapters.find((ch) => ch.number === parsed.chapterNum) ??
      matchedBook.chapters[0];
    const chapterNum = matchedChapter?.number ?? 1;

    const maxVerse = matchedChapter?.verses[matchedChapter.verses.length - 1]?.number ?? 1;
    const rawVerse = typeof parsed.selectedVerse === 'number' ? parsed.selectedVerse : 1;
    const selectedVerse = Math.min(Math.max(1, rawVerse), maxVerse);

    const rawFont = typeof parsed.fontSize === 'number' ? parsed.fontSize : 17;
    const fontSize = Math.min(Math.max(14, rawFont), 24);

    return {
      bookId: matchedBook.id,
      chapterNum,
      selectedVerse,
      fontSize,
    };
  } catch {
    return fallback;
  }
}

function triggerHaptic(type: 'light' | 'selection' = 'selection') {
  try {
    if (type === 'selection' && hapticFeedback.selectionChanged.isAvailable()) {
      hapticFeedback.selectionChanged();
    } else if (type === 'light' && hapticFeedback.impactOccurred.isAvailable()) {
      hapticFeedback.impactOccurred('light');
    }
  } catch {
    // Ignore outside Telegram environment
  }
}

export const BibleReaderPage: FC = () => {
  const initialState = useMemo(() => loadSavedState(), []);

  const [bookId, setBookId] = useState<string>(initialState.bookId);
  const [chapterNum, setChapterNum] = useState<number>(initialState.chapterNum);
  const [selectedVerse, setSelectedVerse] = useState<number>(initialState.selectedVerse);
  const [fontSize, setFontSize] = useState<number>(initialState.fontSize);
  const [pickerMode, setPickerMode] = useState<PickerMode>(null);
  const [testamentFilter, setTestamentFilter] = useState<TestamentFilter>('ALL');
  const [copiedVerse, setCopiedVerse] = useState<number | null>(null);

  const verseRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const currentBook = useMemo(
    () => BIBLE_BOOKS.find((item) => item.id === bookId) ?? BIBLE_BOOKS[0],
    [bookId],
  );

  const currentChapter = useMemo(
    () =>
      currentBook.chapters.find((ch) => ch.number === chapterNum) ??
      currentBook.chapters[0],
    [currentBook, chapterNum],
  );

  const currentBookIndex = useMemo(
    () => BIBLE_BOOKS.findIndex((item) => item.id === currentBook.id),
    [currentBook],
  );

  const currentChapterIndex = useMemo(
    () => currentBook.chapters.findIndex((ch) => ch.number === currentChapter.number),
    [currentBook, currentChapter],
  );

  const filteredBooks = useMemo(() => {
    if (testamentFilter === 'ALL') return BIBLE_BOOKS;
    return BIBLE_BOOKS.filter((book) => book.testament === testamentFilter);
  }, [testamentFilter]);

  useEffect(() => {
    try {
      const payload: SavedReaderState = {
        bookId: currentBook.id,
        chapterNum: currentChapter.number,
        selectedVerse,
        fontSize,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private mode errors
    }
  }, [currentBook.id, currentChapter.number, selectedVerse, fontSize]);

  useEffect(() => {
    const el = verseRefs.current[selectedVerse];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedVerse, currentBook.id, currentChapter.number]);

  const openBookPicker = () => {
    setTestamentFilter(currentBook.testament);
    setPickerMode('book');
    triggerHaptic('selection');
  };

  const handleSelectBook = (nextBookId: string) => {
    const targetBook = BIBLE_BOOKS.find((item) => item.id === nextBookId);
    if (!targetBook) return;
    setBookId(targetBook.id);
    setChapterNum(targetBook.chapters[0]?.number ?? 1);
    setSelectedVerse(1);
    setPickerMode(null);
    triggerHaptic('light');
  };

  const handleSelectChapter = (nextChapterNum: number) => {
    setChapterNum(nextChapterNum);
    setSelectedVerse(1);
    setPickerMode(null);
    triggerHaptic('light');
  };

  const handleSelectVerse = (verseNumber: number) => {
    setSelectedVerse(verseNumber);
    setPickerMode(null);
    triggerHaptic('selection');
  };

  const handlePrevVerse = () => {
    if (selectedVerse > 1) {
      setSelectedVerse((v) => v - 1);
      triggerHaptic('selection');
      return;
    }
    if (currentChapterIndex > 0) {
      const prevCh = currentBook.chapters[currentChapterIndex - 1];
      setChapterNum(prevCh.number);
      setSelectedVerse(prevCh.verses[prevCh.verses.length - 1]?.number ?? 1);
      triggerHaptic('light');
    } else if (currentBookIndex > 0) {
      const prevBook = BIBLE_BOOKS[currentBookIndex - 1];
      const lastCh = prevBook.chapters[prevBook.chapters.length - 1];
      setBookId(prevBook.id);
      setChapterNum(lastCh.number);
      setSelectedVerse(lastCh.verses[lastCh.verses.length - 1]?.number ?? 1);
      triggerHaptic('light');
    }
  };

  const handleNextVerse = () => {
    const maxVerse = currentChapter.verses[currentChapter.verses.length - 1]?.number ?? 1;
    if (selectedVerse < maxVerse) {
      setSelectedVerse((v) => v + 1);
      triggerHaptic('selection');
      return;
    }
    if (currentChapterIndex < currentBook.chapters.length - 1) {
      const nextCh = currentBook.chapters[currentChapterIndex + 1];
      setChapterNum(nextCh.number);
      setSelectedVerse(1);
      triggerHaptic('light');
    } else if (currentBookIndex < BIBLE_BOOKS.length - 1) {
      const nextBook = BIBLE_BOOKS[currentBookIndex + 1];
      setBookId(nextBook.id);
      setChapterNum(nextBook.chapters[0]?.number ?? 1);
      setSelectedVerse(1);
      triggerHaptic('light');
    }
  };

  const canGoPrevChapter = currentChapterIndex > 0 || currentBookIndex > 0;
  const canGoNextChapter =
    currentChapterIndex < currentBook.chapters.length - 1 ||
    currentBookIndex < BIBLE_BOOKS.length - 1;

  const handlePrevChapter = () => {
    if (currentChapterIndex > 0) {
      const prevCh = currentBook.chapters[currentChapterIndex - 1];
      setChapterNum(prevCh.number);
      setSelectedVerse(1);
      triggerHaptic('light');
    } else if (currentBookIndex > 0) {
      const prevBook = BIBLE_BOOKS[currentBookIndex - 1];
      const lastCh = prevBook.chapters[prevBook.chapters.length - 1];
      setBookId(prevBook.id);
      setChapterNum(lastCh.number);
      setSelectedVerse(1);
      triggerHaptic('light');
    }
  };

  const handleNextChapter = () => {
    if (currentChapterIndex < currentBook.chapters.length - 1) {
      const nextCh = currentBook.chapters[currentChapterIndex + 1];
      setChapterNum(nextCh.number);
      setSelectedVerse(1);
      triggerHaptic('light');
    } else if (currentBookIndex < BIBLE_BOOKS.length - 1) {
      const nextBook = BIBLE_BOOKS[currentBookIndex + 1];
      setBookId(nextBook.id);
      setChapterNum(nextBook.chapters[0]?.number ?? 1);
      setSelectedVerse(1);
      triggerHaptic('light');
    }
  };

  const handleCopyVerse = async (verseNumber: number, verseText: string) => {
    const formatted = `«${verseText}» — ${currentBook.shortName} ${currentChapter.number}:${verseNumber}`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedVerse(verseNumber);
      triggerHaptic('light');
      setTimeout(() => setCopiedVerse(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const isFirstVerseEver =
    currentBookIndex === 0 && currentChapterIndex === 0 && selectedVerse <= 1;
  const maxVerseInChapter = currentChapter.verses[currentChapter.verses.length - 1]?.number ?? 1;
  const isLastVerseEver =
    currentBookIndex === BIBLE_BOOKS.length - 1 &&
    currentChapterIndex === currentBook.chapters.length - 1 &&
    selectedVerse >= maxVerseInChapter;

  return (
    <Page back={false}>
      <div className={b()}>
        <header className={e('header')}>
          <div className={e('selectors')}>
            <button
              type="button"
              className={e('pill', 'accent')}
              onClick={openBookPicker}
            >
              <span>{currentBook.shortName}</span>
              <span className={e('caret')}>▾</span>
            </button>

            <button
              type="button"
              className={e('pill')}
              onClick={() => {
                setPickerMode('chapter');
                triggerHaptic('selection');
              }}
            >
              <span>Розд. {currentChapter.number}</span>
              <span className={e('caret')}>▾</span>
            </button>

            <button
              type="button"
              className={e('pill')}
              onClick={() => {
                setPickerMode('verse');
                triggerHaptic('selection');
              }}
            >
              <span>Вірш {selectedVerse}</span>
              <span className={e('caret')}>▾</span>
            </button>
          </div>

          <div className={e('font-controls')} aria-label="Розмір шрифту">
            <button
              type="button"
              className={e('icon-btn')}
              onClick={() => {
                setFontSize((s) => Math.max(14, s - 1));
                triggerHaptic('selection');
              }}
              disabled={fontSize <= 14}
              title="Зменшити текст"
            >
              A-
            </button>
            <button
              type="button"
              className={e('icon-btn')}
              onClick={() => {
                setFontSize((s) => Math.min(24, s + 1));
                triggerHaptic('selection');
              }}
              disabled={fontSize >= 24}
              title="Збільшити текст"
            >
              A+
            </button>
          </div>
        </header>

        <section className={e('chapter-banner')}>
          <div className={e('book-label')}>
            {currentBook.testament === 'OT' ? 'Старий Заповіт' : 'Новий Заповіт'} • Переклад І. Огієнка
          </div>
          <h1 className={e('chapter-heading')}>
            {currentBook.name}, розділ {currentChapter.number}
          </h1>
          {currentChapter.title && (
            <p className={e('chapter-subtitle')}>{currentChapter.title}</p>
          )}
        </section>

        <main className={e('verses')} style={{ fontSize: `${fontSize}px` }}>
          {currentChapter.verses.map((verse) => {
            const isSelected = verse.number === selectedVerse;
            return (
              <div
                key={verse.number}
                ref={(el) => {
                  verseRefs.current[verse.number] = el;
                }}
                className={e('verse', { active: isSelected })}
                onClick={() => {
                  setSelectedVerse(verse.number);
                  triggerHaptic('selection');
                }}
              >
                <span className={e('verse-num')}>{verse.number}</span>
                <span className={e('verse-text')}>{verse.text}</span>

                {isSelected && (
                  <div
                    className={e('verse-actions')}
                    onClick={(ev) => ev.stopPropagation()}
                  >
                    <span className={e('verse-ref')}>
                      {currentBook.shortName} {currentChapter.number}:{verse.number}
                    </span>
                    <button
                      type="button"
                      className={e('copy-btn')}
                      onClick={() => void handleCopyVerse(verse.number, verse.text)}
                    >
                      {copiedVerse === verse.number ? 'Скопійовано ✓' : 'Копіювати'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </main>

        <nav className={e('nav-bar')} aria-label="Навігація по віршах і розділах">
          <div className={e('nav-group')}>
            <button
              type="button"
              className={e('nav-btn')}
              onClick={handlePrevChapter}
              disabled={!canGoPrevChapter}
              title="Попередній розділ"
            >
              « Розд.
            </button>
            <button
              type="button"
              className={e('nav-btn', 'primary')}
              onClick={handlePrevVerse}
              disabled={isFirstVerseEver}
            >
              ‹ Вірш
            </button>
          </div>

          <div className={e('nav-group')}>
            <button
              type="button"
              className={e('nav-btn', 'primary')}
              onClick={handleNextVerse}
              disabled={isLastVerseEver}
            >
              Вірш ›
            </button>
            <button
              type="button"
              className={e('nav-btn')}
              onClick={handleNextChapter}
              disabled={!canGoNextChapter}
              title="Наступний розділ"
            >
              Розд. »
            </button>
          </div>
        </nav>

        {pickerMode && (
          <div
            className={e('modal-overlay')}
            onClick={() => setPickerMode(null)}
          >
            <div
              className={e('modal-sheet')}
              onClick={(ev) => ev.stopPropagation()}
            >
              <div className={e('modal-header')}>
                <h2 className={e('modal-title')}>
                  {pickerMode === 'book' && 'Оберіть книгу'}
                  {pickerMode === 'chapter' && `${currentBook.name} — Розділ`}
                  {pickerMode === 'verse' &&
                    `${currentBook.shortName} ${currentChapter.number} — Вірш`}
                </h2>
                <button
                  type="button"
                  className={e('modal-close')}
                  onClick={() => setPickerMode(null)}
                  aria-label="Закрити"
                >
                  ✕
                </button>
              </div>

              {pickerMode === 'book' && (
                <div className={e('tabs')} role="tablist" aria-label="Завіт">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={testamentFilter === 'ALL'}
                    className={e('tab', { active: testamentFilter === 'ALL' })}
                    onClick={() => {
                      setTestamentFilter('ALL');
                      triggerHaptic('selection');
                    }}
                  >
                    Усі ({BIBLE_BOOKS.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={testamentFilter === 'OT'}
                    className={e('tab', { active: testamentFilter === 'OT' })}
                    onClick={() => {
                      setTestamentFilter('OT');
                      triggerHaptic('selection');
                    }}
                  >
                    Старий З.
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={testamentFilter === 'NT'}
                    className={e('tab', { active: testamentFilter === 'NT' })}
                    onClick={() => {
                      setTestamentFilter('NT');
                      triggerHaptic('selection');
                    }}
                  >
                    Новий З.
                  </button>
                </div>
              )}

              <div className={e('modal-body')}>
                {pickerMode === 'book' && (
                  <div className={e('book-list')}>
                    {filteredBooks.map((book) => (
                      <button
                        key={book.id}
                        type="button"
                        className={e('book-item', { selected: book.id === currentBook.id })}
                        onClick={() => handleSelectBook(book.id)}
                      >
                        <span className={e('book-item-name')}>{book.name}</span>
                        <span className={e('book-item-meta')}>
                          {book.testament === 'OT' ? 'СЗ' : 'НЗ'} • {book.chapters.length} розд.
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {pickerMode === 'chapter' && (
                  <div className={e('grid')}>
                    {currentBook.chapters.map((ch) => (
                      <button
                        key={ch.number}
                        type="button"
                        className={e('grid-item', {
                          selected: ch.number === currentChapter.number,
                        })}
                        onClick={() => handleSelectChapter(ch.number)}
                      >
                        {ch.number}
                      </button>
                    ))}
                  </div>
                )}

                {pickerMode === 'verse' && (
                  <div className={e('grid')}>
                    {currentChapter.verses.map((v) => (
                      <button
                        key={v.number}
                        type="button"
                        className={e('grid-item', { selected: v.number === selectedVerse })}
                        onClick={() => handleSelectVerse(v.number)}
                      >
                        {v.number}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Page>
  );
};
