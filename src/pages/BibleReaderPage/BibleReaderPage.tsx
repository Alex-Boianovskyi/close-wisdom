import { type FC, useEffect, useMemo, useRef, useState } from 'react';
import { hapticFeedback } from '@tma.js/sdk-react';

import { Page } from '@/components/Page.tsx';
import { BIBLE_BOOKS, type BibleBook } from '@/data/newTestament.ts';
import { bem } from '@/css/bem.ts';

import './BibleReaderPage.css';

const [b, e] = bem('bible-reader');

type ViewMode = 'library' | 'reader' | 'saved' | 'info';
type TestamentTab = 'NT' | 'OT';
type PickerMode = 'chapter' | 'verse' | null;

interface SavedVerseItem {
  bookId: string;
  bookName: string;
  shortName: string;
  chapterNum: number;
  verseNum: number;
  text: string;
}

interface ReaderStorage {
  bookId: string;
  chapterNum: number;
  selectedVerse: number;
  fontSize: number;
  savedVerses: SavedVerseItem[];
}

const STORAGE_KEY = 'close_wisdom_beta_flow_v1';

const BOOK_DESCRIPTIONS: Record<string, string> = {
  genesis: 'Книга початків: сотворення світу, патріархи та завіт.',
  exodus: 'Вихід із єгипетського рабства, закон і скинія.',
  leviticus: 'Порядок служіння, жертви та святість народу.',
  numbers: 'Переписи, мандрівка пустинею та шлях до обіцяної землі.',
  deuteronomy: 'Повторення закону та настанови Мойсея перед входом у край.',
  psalms: 'Збірка молитов, хвали, роздумів і псалмів надії.',
  proverbs: 'Практична життєва мудрість, розсудливість і праведність.',
  isaiah: 'Пророцтва про заклик до правди, суд і спасіння.',
  matthew: 'Євангеліє про Ісуса Христа як обіцяного Месію та Царя.',
  mark: 'Динамічне свідчення про служіння й жертву Ісуса Христа.',
  luke: 'Детальна розповідь про життя, вчення та милосердя Ісуса.',
  john: 'Глибоке богословське свідчення про Слово, світло, віру й життя.',
  acts: 'Поширення Євангелія та життя перших апостольських громад.',
  romans: 'Виклад правди з віри, благодаті та нового життя в Христі.',
  '1corinthians': 'Настанови про єдність, духовні дари та шлях любові.',
};

function getBookDescription(book: BibleBook): string {
  return (
    BOOK_DESCRIPTIONS[book.id] ??
    `${book.testament === 'OT' ? 'Старий Заповіт' : 'Новий Заповіт'} • ${book.chapters.length} глав`
  );
}

function loadStorage(): ReaderStorage {
  const defaultBook =
    BIBLE_BOOKS.find((item) => item.id === 'john') ?? BIBLE_BOOKS[0];

  const fallback: ReaderStorage = {
    bookId: defaultBook?.id ?? 'genesis',
    chapterNum: defaultBook?.chapters.some((c) => c.number === 3) ? 3 : 1,
    selectedVerse: 1,
    fontSize: 17,
    savedVerses: [],
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ReaderStorage>;

    const bookObj =
      BIBLE_BOOKS.find((item) => item.id === parsed.bookId) ?? defaultBook ?? BIBLE_BOOKS[0];
    if (!bookObj) return fallback;

    const matchedChapter =
      bookObj.chapters.find((ch) => ch.number === parsed.chapterNum) ?? bookObj.chapters[0];
    const chapterNum = matchedChapter?.number ?? 1;

    const maxVerse = matchedChapter?.verses[matchedChapter.verses.length - 1]?.number ?? 1;
    const selectedVerse = Math.min(
      Math.max(1, typeof parsed.selectedVerse === 'number' ? parsed.selectedVerse : 1),
      maxVerse,
    );

    const fontSize = Math.min(
      Math.max(14, typeof parsed.fontSize === 'number' ? parsed.fontSize : 17),
      24,
    );

    const savedVerses = Array.isArray(parsed.savedVerses) ? parsed.savedVerses : [];

    return {
      bookId: bookObj.id,
      chapterNum,
      selectedVerse,
      fontSize,
      savedVerses,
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
  const initial = useMemo(() => loadStorage(), []);

  const [viewMode, setViewMode] = useState<ViewMode>('library');
  const [testamentTab, setTestamentTab] = useState<TestamentTab>('NT');
  const [bookId, setBookId] = useState<string>(initial.bookId);
  const [chapterNum, setChapterNum] = useState<number>(initial.chapterNum);
  const [selectedVerse, setSelectedVerse] = useState<number>(initial.selectedVerse);
  const [fontSize, setFontSize] = useState<number>(initial.fontSize);
  const [savedVerses, setSavedVerses] = useState<SavedVerseItem[]>(initial.savedVerses);

  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pickerMode, setPickerMode] = useState<PickerMode>(null);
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

  const booksInTab = useMemo(
    () => BIBLE_BOOKS.filter((book) => book.testament === testamentTab),
    [testamentTab],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const matchedBooks = BIBLE_BOOKS.filter(
      (bItem) =>
        bItem.name.toLowerCase().includes(q) || bItem.shortName.toLowerCase().includes(q),
    ).slice(0, 8);

    const matchedVerses: Array<{
      bookId: string;
      bookName: string;
      shortName: string;
      chapter: number;
      verse: number;
      text: string;
    }> = [];

    for (const bItem of BIBLE_BOOKS) {
      for (const ch of bItem.chapters) {
        for (const v of ch.verses) {
          if (v.text.toLowerCase().includes(q)) {
            matchedVerses.push({
              bookId: bItem.id,
              bookName: bItem.name,
              shortName: bItem.shortName,
              chapter: ch.number,
              verse: v.number,
              text: v.text,
            });
            if (matchedVerses.length >= 25) break;
          }
        }
        if (matchedVerses.length >= 25) break;
      }
      if (matchedVerses.length >= 25) break;
    }

    return { matchedBooks, matchedVerses };
  }, [searchQuery]);

  useEffect(() => {
    try {
      const payload: ReaderStorage = {
        bookId: currentBook.id,
        chapterNum: currentChapter.number,
        selectedVerse,
        fontSize,
        savedVerses,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [currentBook.id, currentChapter.number, selectedVerse, fontSize, savedVerses]);

  useEffect(() => {
    if (viewMode !== 'reader') return;
    const el = verseRefs.current[selectedVerse];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedVerse, currentBook.id, currentChapter.number, viewMode]);

  const openBookInReader = (
    targetBookId: string,
    targetChapter = 1,
    targetVerse = 1,
  ) => {
    const targetBook = BIBLE_BOOKS.find((item) => item.id === targetBookId);
    if (!targetBook) return;
    const ch =
      targetBook.chapters.find((c) => c.number === targetChapter) ?? targetBook.chapters[0];
    setBookId(targetBook.id);
    setChapterNum(ch?.number ?? 1);
    setSelectedVerse(targetVerse);
    setTestamentTab(targetBook.testament);
    setSearchOpen(false);
    setViewMode('reader');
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

  const isVerseSaved = (vNum: number) =>
    savedVerses.some(
      (item) =>
        item.bookId === currentBook.id &&
        item.chapterNum === currentChapter.number &&
        item.verseNum === vNum,
    );

  const toggleSaveVerse = (verseNumber: number, verseText: string) => {
    setSavedVerses((prev) => {
      const exists = prev.some(
        (item) =>
          item.bookId === currentBook.id &&
          item.chapterNum === currentChapter.number &&
          item.verseNum === verseNumber,
      );
      if (exists) {
        return prev.filter(
          (item) =>
            !(
              item.bookId === currentBook.id &&
              item.chapterNum === currentChapter.number &&
              item.verseNum === verseNumber
            ),
        );
      }
      return [
        {
          bookId: currentBook.id,
          bookName: currentBook.name,
          shortName: currentBook.shortName,
          chapterNum: currentChapter.number,
          verseNum: verseNumber,
          text: verseText,
        },
        ...prev,
      ];
    });
    triggerHaptic('selection');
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
        <header className={e('top-bar')}>
          {viewMode === 'reader' ? (
            <>
              <div className={e('reader-top-left')}>
                <button
                  type="button"
                  className={e('back-btn')}
                  onClick={() => {
                    setViewMode('library');
                    triggerHaptic('selection');
                  }}
                >
                  ← Книги
                </button>
                <button
                  type="button"
                  className={e('chip')}
                  onClick={() => {
                    setPickerMode('chapter');
                    triggerHaptic('selection');
                  }}
                >
                  Розд. {currentChapter.number} ▾
                </button>
                <button
                  type="button"
                  className={e('chip')}
                  onClick={() => {
                    setPickerMode('verse');
                    triggerHaptic('selection');
                  }}
                >
                  Вірш {selectedVerse} ▾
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
                >
                  A+
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={e('brand')}>
                <div className={e('brand-icon')}>📖</div>
                <div>
                  <div className={e('brand-title')}>Біблія</div>
                  <div className={e('brand-sub')}>
                    Переклад Огієнка • {BIBLE_BOOKS.length} книг
                  </div>
                </div>
              </div>

              <button
                type="button"
                className={e('search-btn')}
                onClick={() => {
                  setSearchOpen(true);
                  triggerHaptic('selection');
                }}
              >
                <span>🔍</span>
                <span>Пошук</span>
              </button>
            </>
          )}
        </header>

        {viewMode === 'library' && (
          <main className={e('library')}>
            <section className={e('continue-card')}>
              <span className={e('continue-badge')}>ПРОДОВЖИТИ ЧИТАННЯ</span>
              <h1 className={e('continue-title')}>
                {currentBook.name}, Глава {currentChapter.number}
              </h1>
              <p className={e('continue-desc')}>
                {currentChapter.title ?? getBookDescription(currentBook)}
              </p>
              <div className={e('continue-footer')}>
                <button
                  type="button"
                  className={e('continue-cta')}
                  onClick={() =>
                    openBookInReader(currentBook.id, currentChapter.number, selectedVerse)
                  }
                >
                  <span>Відкрити главу</span>
                  <span>→</span>
                </button>
                <span className={e('continue-meta')}>{currentBook.chapters.length} глав</span>
              </div>
            </section>

            <div className={e('segmented')} role="tablist" aria-label="Завіт">
              <button
                type="button"
                role="tab"
                aria-selected={testamentTab === 'NT'}
                className={e('segment-btn', { active: testamentTab === 'NT' })}
                onClick={() => {
                  setTestamentTab('NT');
                  triggerHaptic('selection');
                }}
              >
                Новий Завіт
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={testamentTab === 'OT'}
                className={e('segment-btn', { active: testamentTab === 'OT' })}
                onClick={() => {
                  setTestamentTab('OT');
                  triggerHaptic('selection');
                }}
              >
                Старий Завіт
              </button>
            </div>

            <div className={e('section-head')}>
              <span className={e('section-label')}>
                {testamentTab === 'OT' ? 'КНИГИ СТАРОГО ЗАВІТУ' : 'КНИГИ НОВОГО ЗАВІТУ'}
              </span>
              <span className={e('section-count')}>{booksInTab.length} книг</span>
            </div>

            <div className={e('book-cards')}>
              {booksInTab.map((book, idx) => (
                <button
                  key={book.id}
                  type="button"
                  className={e('book-card', { current: book.id === currentBook.id })}
                  onClick={() => openBookInReader(book.id, 1, 1)}
                >
                  <span className={e('book-num')}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className={e('book-info')}>
                    <div className={e('book-name')}>{book.name}</div>
                    <div className={e('book-desc')}>{getBookDescription(book)}</div>
                  </div>
                  <span className={e('chapters-pill')}>{book.chapters.length} глав</span>
                  <span className={e('chevron')}>›</span>
                </button>
              ))}
            </div>
          </main>
        )}

        {viewMode === 'reader' && (
          <>
            <section className={e('chapter-banner')}>
              <div className={e('book-kicker')}>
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
                const saved = isVerseSaved(verse.number);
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
                        <div className={e('verse-btns')}>
                          <button
                            type="button"
                            className={e('action-ghost')}
                            onClick={() => toggleSaveVerse(verse.number, verse.text)}
                          >
                            {saved ? 'Збережено ★' : 'Зберегти'}
                          </button>
                          <button
                            type="button"
                            className={e('action-primary')}
                            onClick={() => void handleCopyVerse(verse.number, verse.text)}
                          >
                            {copiedVerse === verse.number ? 'Скопійовано ✓' : 'Копіювати'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </main>

            <div className={e('chapter-stepper')}>
              <button
                type="button"
                className={e('step-btn')}
                onClick={handlePrevChapter}
                disabled={!canGoPrevChapter}
              >
                « Попередня глава
              </button>
              <button
                type="button"
                className={e('step-btn', 'primary')}
                onClick={handleNextChapter}
                disabled={!canGoNextChapter}
              >
                Наступна глава »
              </button>
            </div>

            <div className={e('verse-stepper')}>
              <button
                type="button"
                className={e('step-btn')}
                onClick={handlePrevVerse}
                disabled={isFirstVerseEver}
              >
                ‹ Попередній вірш
              </button>
              <button
                type="button"
                className={e('step-btn')}
                onClick={handleNextVerse}
                disabled={isLastVerseEver}
              >
                Наступний вірш ›
              </button>
            </div>
          </>
        )}

        {viewMode === 'saved' && (
          <main className={e('panel-view')}>
            <h1 className={e('panel-title')}>Збережені вірші</h1>
            {savedVerses.length === 0 ? (
              <div className={e('empty-box')}>
                Поки що немає збережених віршів. Натисніть на будь-який вірш під час читання та оберіть «Зберегти».
              </div>
            ) : (
              <div className={e('saved-list')}>
                {savedVerses.map((item) => (
                  <div
                    key={`${item.bookId}-${item.chapterNum}-${item.verseNum}`}
                    className={e('saved-card')}
                  >
                    <div className={e('saved-head')}>
                      <button
                        type="button"
                        className={e('saved-link')}
                        onClick={() =>
                          openBookInReader(item.bookId, item.chapterNum, item.verseNum)
                        }
                      >
                        {item.shortName} {item.chapterNum}:{item.verseNum} →
                      </button>
                      <button
                        type="button"
                        className={e('saved-remove')}
                        onClick={() =>
                          setSavedVerses((prev) =>
                            prev.filter(
                              (s) =>
                                !(
                                  s.bookId === item.bookId &&
                                  s.chapterNum === item.chapterNum &&
                                  s.verseNum === item.verseNum
                                ),
                            ),
                          )
                        }
                      >
                        Видалити
                      </button>
                    </div>
                    <p className={e('saved-text')}>{item.text}</p>
                  </div>
                ))}
              </div>
            )}
          </main>
        )}

        {viewMode === 'info' && (
          <main className={e('panel-view')}>
            <h1 className={e('panel-title')}>Про видання</h1>
            <div className={e('info-card')}>
              <p>
                <strong>Переклад:</strong> Біблія в перекладі митрополита Івана Огієнка (повний канон — 66 книг Старого та Нового Завітів).
              </p>
              <p>
                <strong>Проєкт:</strong> Close Wisdom — читалка Святого Письма з локальним збереженням позиції читання, розміру шрифту та закладок.
              </p>
            </div>
          </main>
        )}

        <nav className={e('bottom-nav')} aria-label="Основна навігація">
          <button
            type="button"
            className={e('nav-tab', {
              active: viewMode === 'library' || viewMode === 'reader',
            })}
            onClick={() => {
              setViewMode('library');
              triggerHaptic('selection');
            }}
          >
            <span className={e('nav-icon')}>📖</span>
            <span>Біблія</span>
          </button>

          <button
            type="button"
            className={e('nav-tab', { active: viewMode === 'saved' })}
            onClick={() => {
              setViewMode('saved');
              triggerHaptic('selection');
            }}
          >
            <span className={e('nav-icon')}>🔖</span>
            <span>Збережене</span>
          </button>

          <button
            type="button"
            className={e('nav-tab', { active: viewMode === 'info' })}
            onClick={() => {
              setViewMode('info');
              triggerHaptic('selection');
            }}
          >
            <span className={e('nav-icon')}>ⓘ</span>
            <span>Інфо</span>
          </button>
        </nav>

        {searchOpen && (
          <div className={e('modal-overlay')} onClick={() => setSearchOpen(false)}>
            <div className={e('modal-sheet')} onClick={(ev) => ev.stopPropagation()}>
              <div className={e('modal-header')}>
                <h2 className={e('modal-title')}>Пошук по Біблії</h2>
                <button
                  type="button"
                  className={e('modal-close')}
                  onClick={() => setSearchOpen(false)}
                >
                  ✕
                </button>
              </div>
              <div className={e('modal-body')}>
                <input
                  type="search"
                  className={e('search-input')}
                  placeholder="Назва книги або слово у вірші..."
                  value={searchQuery}
                  onChange={(ev) => setSearchQuery(ev.target.value)}
                  autoFocus
                />

                {searchResults && (
                  <div className={e('search-results')}>
                    {searchResults.matchedBooks.length > 0 && (
                      <div className={e('search-group')}>
                        <div className={e('search-group-title')}>Книги</div>
                        {searchResults.matchedBooks.map((bItem) => (
                          <button
                            key={bItem.id}
                            type="button"
                            className={e('search-item')}
                            onClick={() => openBookInReader(bItem.id, 1, 1)}
                          >
                            <strong>{bItem.name}</strong>
                            <span>{bItem.chapters.length} глав</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.matchedVerses.length > 0 && (
                      <div className={e('search-group')}>
                        <div className={e('search-group-title')}>Вірші</div>
                        {searchResults.matchedVerses.map((vItem) => (
                          <button
                            key={`${vItem.bookId}-${vItem.chapter}-${vItem.verse}`}
                            type="button"
                            className={e('search-item', 'verse')}
                            onClick={() =>
                              openBookInReader(vItem.bookId, vItem.chapter, vItem.verse)
                            }
                          >
                            <span className={e('search-ref')}>
                              {vItem.shortName} {vItem.chapter}:{vItem.verse}
                            </span>
                            <span className={e('search-snippet')}>{vItem.text}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.matchedBooks.length === 0 &&
                      searchResults.matchedVerses.length === 0 && (
                        <div className={e('empty-box')}>Нічого не знайдено.</div>
                      )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {pickerMode && (
          <div className={e('modal-overlay')} onClick={() => setPickerMode(null)}>
            <div className={e('modal-sheet')} onClick={(ev) => ev.stopPropagation()}>
              <div className={e('modal-header')}>
                <h2 className={e('modal-title')}>
                  {pickerMode === 'chapter'
                    ? `${currentBook.name} — Глава`
                    : `${currentBook.shortName} ${currentChapter.number} — Вірш`}
                </h2>
                <button
                  type="button"
                  className={e('modal-close')}
                  onClick={() => setPickerMode(null)}
                >
                  ✕
                </button>
              </div>
              <div className={e('modal-body')}>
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
