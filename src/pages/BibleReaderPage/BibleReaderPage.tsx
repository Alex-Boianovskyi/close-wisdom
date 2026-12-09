import { type FC, useEffect, useMemo, useRef, useState } from 'react';
import { hapticFeedback } from '@tma.js/sdk-react';

import { Page } from '@/components/Page.tsx';
import { NEW_TESTAMENT_BOOKS } from '@/data/newTestament.ts';
import { bem } from '@/css/bem.ts';

import './BibleReaderPage.css';

const [b, e] = bem('bible-reader');

type PickerMode = 'book' | 'chapter' | 'verse' | null;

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
  const [bookId, setBookId] = useState<string>(NEW_TESTAMENT_BOOKS[0].id);
  const [chapterNum, setChapterNum] = useState<number>(1);
  const [selectedVerse, setSelectedVerse] = useState<number>(1);
  const [fontSize, setFontSize] = useState<number>(17);
  const [pickerMode, setPickerMode] = useState<PickerMode>(null);
  const [copiedVerse, setCopiedVerse] = useState<number | null>(null);

  const verseRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const currentBook = useMemo(
    () => NEW_TESTAMENT_BOOKS.find((item) => item.id === bookId) ?? NEW_TESTAMENT_BOOKS[0],
    [bookId],
  );

  const currentChapter = useMemo(
    () =>
      currentBook.chapters.find((ch) => ch.number === chapterNum) ??
      currentBook.chapters[0],
    [currentBook, chapterNum],
  );

  const currentBookIndex = useMemo(
    () => NEW_TESTAMENT_BOOKS.findIndex((item) => item.id === currentBook.id),
    [currentBook],
  );

  const currentChapterIndex = useMemo(
    () => currentBook.chapters.findIndex((ch) => ch.number === currentChapter.number),
    [currentBook, currentChapter],
  );

  // Scroll smoothly to active verse whenever it changes
  useEffect(() => {
    const el = verseRefs.current[selectedVerse];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedVerse, currentBook.id, currentChapter.number]);

  const handleSelectBook = (nextBookId: string) => {
    const targetBook = NEW_TESTAMENT_BOOKS.find((item) => item.id === nextBookId);
    if (!targetBook) return;
    setBookId(targetBook.id);
    setChapterNum(targetBook.chapters[0].number);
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
    // Move to previous chapter's last verse if available
    if (currentChapterIndex > 0) {
      const prevCh = currentBook.chapters[currentChapterIndex - 1];
      setChapterNum(prevCh.number);
      setSelectedVerse(prevCh.verses[prevCh.verses.length - 1].number);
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
    // Move to next chapter's first verse if available
    if (currentChapterIndex < currentBook.chapters.length - 1) {
      const nextCh = currentBook.chapters[currentChapterIndex + 1];
      setChapterNum(nextCh.number);
      setSelectedVerse(1);
      triggerHaptic('light');
    }
  };

  const canGoPrevChapter = currentChapterIndex > 0 || currentBookIndex > 0;
  const canGoNextChapter =
    currentChapterIndex < currentBook.chapters.length - 1 ||
    currentBookIndex < NEW_TESTAMENT_BOOKS.length - 1;

  const handlePrevChapter = () => {
    if (currentChapterIndex > 0) {
      const prevCh = currentBook.chapters[currentChapterIndex - 1];
      setChapterNum(prevCh.number);
      setSelectedVerse(1);
      triggerHaptic('light');
    } else if (currentBookIndex > 0) {
      const prevBook = NEW_TESTAMENT_BOOKS[currentBookIndex - 1];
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
    } else if (currentBookIndex < NEW_TESTAMENT_BOOKS.length - 1) {
      const nextBook = NEW_TESTAMENT_BOOKS[currentBookIndex + 1];
      setBookId(nextBook.id);
      setChapterNum(nextBook.chapters[0].number);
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

  const canGoPrevVerse = selectedVerse > 1 || currentChapterIndex > 0;
  const maxVerseInChapter = currentChapter.verses[currentChapter.verses.length - 1]?.number ?? 1;
  const canGoNextVerse =
    selectedVerse < maxVerseInChapter || currentChapterIndex < currentBook.chapters.length - 1;

  return (
    <Page back={false}>
      <div className={b()}>
        {/* Sticky Top Controls */}
        <header className={e('header')}>
          <div className={e('selectors')}>
            <button
              type="button"
              className={e('pill', 'accent')}
              onClick={() => setPickerMode('book')}
            >
              <span>{currentBook.shortName}</span>
              <span>▾</span>
            </button>

            <button
              type="button"
              className={e('pill')}
              onClick={() => setPickerMode('chapter')}
            >
              <span>Розд. {currentChapter.number}</span>
              <span>▾</span>
            </button>

            <button
              type="button"
              className={e('pill')}
              onClick={() => setPickerMode('verse')}
            >
              <span>Вірш {selectedVerse}</span>
              <span>▾</span>
            </button>
          </div>

          <div className={e('font-controls')} aria-label="Розмір шрифту">
            <button
              type="button"
              className={e('icon-btn')}
              onClick={() => setFontSize((s) => Math.max(14, s - 1))}
              disabled={fontSize <= 14}
              title="Зменшити текст"
            >
              A-
            </button>
            <button
              type="button"
              className={e('icon-btn')}
              onClick={() => setFontSize((s) => Math.min(24, s + 1))}
              disabled={fontSize >= 24}
              title="Збільшити текст"
            >
              A+
            </button>
          </div>
        </header>

        {/* Chapter Header */}
        <div className={e('chapter-banner')}>
          <div className={e('book-label')}>Новий Заповіт • Переклад І. Огієнка</div>
          <h1 className={e('chapter-heading')}>
            {currentBook.name}, розділ {currentChapter.number}
          </h1>
          {currentChapter.title && (
            <p className={e('chapter-subtitle')}>{currentChapter.title}</p>
          )}
        </div>

        {/* Verses List */}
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
                <span>{verse.text}</span>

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
                      {copiedVerse === verse.number ? 'Скопійовано ✓' : 'Копіювати вірш'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </main>

        {/* Sticky Bottom Verse & Chapter Switcher */}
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
              disabled={!canGoPrevVerse}
            >
              ‹ Вірш
            </button>
          </div>

          <div className={e('nav-group')}>
            <button
              type="button"
              className={e('nav-btn', 'primary')}
              onClick={handleNextVerse}
              disabled={!canGoNextVerse}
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

        {/* Bottom Sheet Picker Modal */}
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

              <div className={e('modal-body')}>
                {pickerMode === 'book' && (
                  <div className={e('book-list')}>
                    {NEW_TESTAMENT_BOOKS.map((book) => (
                      <button
                        key={book.id}
                        type="button"
                        className={e('book-item', { selected: book.id === currentBook.id })}
                        onClick={() => handleSelectBook(book.id)}
                      >
                        <span className={e('book-item-name')}>{book.name}</span>
                        <span className={e('book-item-meta')}>
                          Розд.: {book.chapters.map((c) => c.number).join(', ')}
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
