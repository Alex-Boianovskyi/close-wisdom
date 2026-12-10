import {
  type FC,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  backButton,
  hapticFeedback,
  openTelegramLink,
} from '@tma.js/sdk-react';

import { Page } from '@/components/Page.tsx';
import { BIBLE_BOOKS, type BibleBook } from '@/data/newTestament.ts';
import { bem } from '@/css/bem.ts';

import './BibleReaderPage.css';

const [b, e] = bem('bible-reader');

type MainTab = 'home' | 'favorites' | 'about';
type Testament = 'NT' | 'OT';
type ActiveSheet = 'chapter' | 'typography' | null;

interface FavoriteVerse {
  id: string; // `${bookId}:${chapter}:${verse}`
  bookId: string;
  chapter: number;
  verse: number;
  text: string;
}

interface SelectedVerseState {
  bookId: string;
  chapter: number;
  verse: number;
  text: string;
}

interface PersistedState {
  hasStartedReading: boolean;
  lastRead: { bookId: string; chapter: number };
  fontSizeIndex: number;
  lineHeight: number;
  favorites: FavoriteVerse[];
}

const STORAGE_KEY = 'close_wisdom_tma_v1';

const FONT_SIZES = [
  { label: 'Малий', px: 15 },
  { label: 'Середній', px: 17 },
  { label: 'Великий', px: 19 },
  { label: 'Дуже великий', px: 22 },
] as const;

const QUICK_CHIPS = ['любов', 'світло', 'Ів 3:16', 'Господь'];

function triggerHaptic(type: 'light' | 'selection' = 'selection') {
  try {
    if (type === 'selection' && hapticFeedback.selectionChanged.isAvailable()) {
      hapticFeedback.selectionChanged();
    } else if (type === 'light' && hapticFeedback.impactOccurred.isAvailable()) {
      hapticFeedback.impactOccurred('light');
    }
  } catch {
    // Ignore outside Telegram
  }
}

function loadPersistedState(): PersistedState {
  const johnBook = BIBLE_BOOKS.find((bItem) => bItem.id === 'john') ?? BIBLE_BOOKS[0];
  const fallback: PersistedState = {
    hasStartedReading: false,
    lastRead: {
      bookId: johnBook?.id ?? 'genesis',
      chapter: johnBook?.chapters.some((c) => c.number === 3) ? 3 : 1,
    },
    fontSizeIndex: 1,
    lineHeight: 1.75,
    favorites: [],
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;

    const matchedBook =
      BIBLE_BOOKS.find((bItem) => bItem.id === parsed.lastRead?.bookId) ??
      johnBook ??
      BIBLE_BOOKS[0];
    const matchedChapter =
      matchedBook?.chapters.find((c) => c.number === parsed.lastRead?.chapter) ??
      matchedBook?.chapters[0];

    const fontSizeIndex =
      typeof parsed.fontSizeIndex === 'number' &&
      parsed.fontSizeIndex >= 0 &&
      parsed.fontSizeIndex < FONT_SIZES.length
        ? parsed.fontSizeIndex
        : 1;

    const lineHeight = parsed.lineHeight === 1.55 ? 1.55 : 1.75;
    const favorites = Array.isArray(parsed.favorites) ? parsed.favorites : [];

    return {
      hasStartedReading: Boolean(parsed.hasStartedReading),
      lastRead: {
        bookId: matchedBook?.id ?? 'genesis',
        chapter: matchedChapter?.number ?? 1,
      },
      fontSizeIndex,
      lineHeight,
      favorites,
    };
  } catch {
    return fallback;
  }
}

function highlightMatch(text: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark key={i} className={e('mark')}>
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

export const BibleReaderPage: FC = () => {
  const initial = useMemo(() => loadPersistedState(), []);

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [isReading, setIsReading] = useState<boolean>(false);
  const [testament, setTestament] = useState<Testament>('NT');

  const [hasStartedReading, setHasStartedReading] = useState<boolean>(
    initial.hasStartedReading,
  );
  const [lastRead, setLastRead] = useState(initial.lastRead);
  const [currentBookId, setCurrentBookId] = useState<string>(initial.lastRead.bookId);
  const [currentChapterNum, setCurrentChapterNum] = useState<number>(
    initial.lastRead.chapter,
  );

  const [selectedVerse, setSelectedVerse] = useState<SelectedVerseState | null>(null);
  const [flashVerseNum, setFlashVerseNum] = useState<number | null>(null);

  const [fontSizeIndex, setFontSizeIndex] = useState<number>(initial.fontSizeIndex);
  const [lineHeight, setLineHeight] = useState<number>(initial.lineHeight);
  const [favorites, setFavorites] = useState<FavoriteVerse[]>(initial.favorites);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [sheetBookId, setSheetBookId] = useState<string>(initial.lastRead.bookId);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const contentRef = useRef<HTMLElement | null>(null);
  const verseRefs = useRef<Record<number, HTMLParagraphElement | null>>({});
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  };

  useEffect(() => {
    try {
      const payload: PersistedState = {
        hasStartedReading,
        lastRead,
        fontSizeIndex,
        lineHeight,
        favorites,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [hasStartedReading, lastRead, fontSizeIndex, lineHeight, favorites]);

  // Telegram Native BackButton integration when in reader
  useEffect(() => {
    try {
      if (!backButton.isSupported()) return;
      if (isReading) {
        backButton.show();
        const off = backButton.onClick(() => {
          setIsReading(false);
          setSelectedVerse(null);
          setActiveSheet(null);
        });
        return () => {
          off();
        };
      }
      backButton.hide();
    } catch {
      // Ignore outside Telegram
    }
  }, [isReading]);

  const currentBook = useMemo(
    () => BIBLE_BOOKS.find((bItem) => bItem.id === currentBookId) ?? BIBLE_BOOKS[0],
    [currentBookId],
  );

  const currentChapter = useMemo(
    () =>
      currentBook.chapters.find((c) => c.number === currentChapterNum) ??
      currentBook.chapters[0],
    [currentBook, currentChapterNum],
  );

  const sheetBook = useMemo(
    () => BIBLE_BOOKS.find((bItem) => bItem.id === sheetBookId) ?? currentBook,
    [sheetBookId, currentBook],
  );

  const lastReadBook = useMemo(
    () => BIBLE_BOOKS.find((bItem) => bItem.id === lastRead.bookId) ?? BIBLE_BOOKS[0],
    [lastRead.bookId],
  );

  const booksInTestament = useMemo(
    () => BIBLE_BOOKS.filter((bItem) => bItem.testament === testament),
    [testament],
  );

  const currentFont = FONT_SIZES[fontSizeIndex] ?? FONT_SIZES[1];

  // Live search across all 66 books (references like "Ів 3:16" + full-text)
  const searchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];

    const lowerQ = q.toLowerCase();
    const refMatch = lowerQ.match(/^([1-3]?\s*[а-яіїєґa-z]+)\.?\s*(\d+)[:\s]+(\d+)$/i);
    const hits: Array<{
      book: BibleBook;
      chapter: number;
      verse: number;
      text: string;
    }> = [];

    for (const book of BIBLE_BOOKS) {
      const shortClean = book.shortName.toLowerCase().replace(/\./g, '');
      const nameLower = book.name.toLowerCase();

      for (const ch of book.chapters) {
        for (const v of ch.verses) {
          const refText = `${shortClean} ${ch.number}:${v.number}`;
          const isRefHit =
            Boolean(refMatch) &&
            (shortClean.startsWith(refMatch![1].replace(/\s+/g, '')) ||
              nameLower.includes(refMatch![1])) &&
            ch.number === Number(refMatch![2]) &&
            v.number === Number(refMatch![3]);

          const isTextHit =
            v.text.toLowerCase().includes(lowerQ) || refText.includes(lowerQ);

          if (isRefHit || isTextHit) {
            hits.push({
              book,
              chapter: ch.number,
              verse: v.number,
              text: v.text,
            });
            if (hits.length >= 40) return hits;
          }
        }
      }
    }

    return hits;
  }, [searchQuery]);

  const switchMainTab = (tab: MainTab) => {
    setIsReading(false);
    setActiveTab(tab);
    setSelectedVerse(null);
    setActiveSheet(null);
    triggerHaptic('selection');
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  };

  const openReader = (bookId: string, chapter: number, targetVerse: number | null = null) => {
    const targetBook = BIBLE_BOOKS.find((bItem) => bItem.id === bookId) ?? BIBLE_BOOKS[0];
    const targetChapter =
      targetBook.chapters.find((c) => c.number === chapter) ?? targetBook.chapters[0];

    setIsReading(true);
    setCurrentBookId(targetBook.id);
    setCurrentChapterNum(targetChapter.number);
    setLastRead({ bookId: targetBook.id, chapter: targetChapter.number });
    setHasStartedReading(true);
    setSelectedVerse(null);
    setFlashVerseNum(targetVerse);
    setActiveSheet(null);
    triggerHaptic('light');

    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }

    if (targetVerse) {
      window.setTimeout(() => {
        const el = verseRefs.current[targetVerse];
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 120);
    }
  };

  const openContinueReading = () => {
    if (!hasStartedReading) {
      const genesis = BIBLE_BOOKS.find((bItem) => bItem.id === 'genesis') ?? BIBLE_BOOKS[0];
      openReader(genesis.id, 1);
    } else {
      openReader(lastRead.bookId, lastRead.chapter);
    }
  };

  const openChapterSheet = (bookId: string) => {
    setSheetBookId(bookId);
    setActiveSheet('chapter');
    triggerHaptic('selection');
  };

  const handleSelectVerse = (verseNum: number, text: string) => {
    if (selectedVerse && selectedVerse.verse === verseNum) {
      setSelectedVerse(null);
      triggerHaptic('selection');
      return;
    }
    setSelectedVerse({
      bookId: currentBook.id,
      chapter: currentChapter.number,
      verse: verseNum,
      text,
    });
    triggerHaptic('selection');
  };

  const isSelectedVerseBookmarked = useMemo(() => {
    if (!selectedVerse) return false;
    const id = `${selectedVerse.bookId}:${selectedVerse.chapter}:${selectedVerse.verse}`;
    return favorites.some((f) => f.id === id);
  }, [selectedVerse, favorites]);

  const toggleSelectedVerseBookmark = () => {
    if (!selectedVerse) return;
    const id = `${selectedVerse.bookId}:${selectedVerse.chapter}:${selectedVerse.verse}`;
    setFavorites((prev) => {
      const exists = prev.some((f) => f.id === id);
      if (exists) {
        showToast('Видалено з обраного');
        return prev.filter((f) => f.id !== id);
      }
      showToast('Збережено в обране');
      return [
        {
          id,
          bookId: selectedVerse.bookId,
          chapter: selectedVerse.chapter,
          verse: selectedVerse.verse,
          text: selectedVerse.text,
        },
        ...prev,
      ];
    });
    triggerHaptic('light');
  };

  const copySelectedVerse = async () => {
    if (!selectedVerse) return;
    const book = BIBLE_BOOKS.find((bItem) => bItem.id === selectedVerse.bookId) ?? currentBook;
    const formatted = `«${selectedVerse.text}» — ${book.name} ${selectedVerse.chapter}:${selectedVerse.verse}`;
    try {
      await navigator.clipboard.writeText(formatted);
    } catch {
      // Fallback ignored
    }
    showToast('Вірш скопійовано в буфер обміну');
    setSelectedVerse(null);
    triggerHaptic('light');
  };

  const shareSelectedVerse = () => {
    if (!selectedVerse) return;
    const book = BIBLE_BOOKS.find((bItem) => bItem.id === selectedVerse.bookId) ?? currentBook;
    const shareText = `«${selectedVerse.text}» — ${book.name} ${selectedVerse.chapter}:${selectedVerse.verse}`;
    const shareUrl = `https://t.me/share/url?url=&text=${encodeURIComponent(shareText)}`;
    try {
      if (openTelegramLink.isAvailable()) {
        openTelegramLink(shareUrl);
      } else {
        window.open(shareUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      showToast('Посилання для поширення готове');
    }
    setSelectedVerse(null);
    triggerHaptic('light');
  };

  const copyFavoriteItem = async (item: FavoriteVerse) => {
    const book = BIBLE_BOOKS.find((bItem) => bItem.id === item.bookId) ?? BIBLE_BOOKS[0];
    try {
      await navigator.clipboard.writeText(
        `«${item.text}» — ${book.name} ${item.chapter}:${item.verse}`,
      );
    } catch {
      // Ignore
    }
    showToast('Цитату скопійовано');
    triggerHaptic('light');
  };

  const currentChapterIdx = currentBook.chapters.findIndex(
    (c) => c.number === currentChapter.number,
  );
  const canGoPrevChapter = currentChapterIdx > 0;
  const canGoNextChapter = currentChapterIdx < currentBook.chapters.length - 1;

  return (
    <Page back={false}>
      <div className={b()}>
        <main ref={contentRef} className={e('viewport')}>
          {/* ==================== 1. HOME SCREEN ("Читати") ==================== */}
          {!isReading && activeTab === 'home' && (
            <section className={e('home')}>
              {/* Search Bar + Quick Chips */}
              <div className={e('search-block')}>
                <div className={e('search-box')}>
                  <svg
                    className={e('search-icon')}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    viewBox="0 0 24 24"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
                  </svg>
                  <input
                    type="text"
                    className={e('search-input')}
                    value={searchQuery}
                    onChange={(ev) => setSearchQuery(ev.target.value)}
                    placeholder="Пошук слова або посилання (напр. Ів 3:16)"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className={e('search-clear')}
                      onClick={() => setSearchQuery('')}
                      aria-label="Очистити пошук"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className={e('chips-row')}>
                  <span className={e('chips-label')}>Швидко:</span>
                  {QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className={e('quick-chip')}
                      onClick={() => {
                        setSearchQuery(chip);
                        triggerHaptic('selection');
                      }}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search Results OR Default Home Content */}
              {searchQuery.trim() ? (
                <div className={e('search-results')}>
                  <div className={e('section-label')}>
                    Знайдено: {searchResults.length}
                    {searchResults.length >= 40 ? '+' : ''}
                  </div>

                  {searchResults.length === 0 ? (
                    <div className={e('empty-card')}>
                      <div className={e('empty-emoji')}>🔍</div>
                      <div className={e('empty-title')}>Нічого не знайдено</div>
                      <p className={e('empty-desc')}>
                        Перевірте написання слова або спробуйте формат посилання, наприклад{' '}
                        <b>Ів 3:16</b> чи <b>любов</b>.
                      </p>
                    </div>
                  ) : (
                    <div className={e('results-list')}>
                      {searchResults.map((hit) => (
                        <button
                          key={`${hit.book.id}:${hit.chapter}:${hit.verse}`}
                          type="button"
                          className={e('result-card')}
                          onClick={() => openReader(hit.book.id, hit.chapter, hit.verse)}
                        >
                          <div className={e('result-head')}>
                            <span className={e('result-ref')}>
                              {hit.book.name} {hit.chapter}:{hit.verse}
                            </span>
                            <span className={e('result-open')}>Відкрити →</span>
                          </div>
                          <p className={e('result-text')}>
                            {highlightMatch(hit.text, searchQuery)}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Continue Reading / First-Time Start Card */}
                  <div className={e('continue-card')}>
                    <div className={e('continue-top')}>
                      <div>
                        <div className={e('continue-badge')}>
                          <span>📖</span>
                          <span>
                            {hasStartedReading ? 'Продовжити читання' : 'Почати читання'}
                          </span>
                        </div>
                        <h2 className={e('continue-title')}>
                          {hasStartedReading ? lastReadBook.name : 'Буття'}
                        </h2>
                        <p className={e('continue-sub')}>
                          {hasStartedReading
                            ? `Глава ${lastRead.chapter} • ${
                                lastReadBook.testament === 'NT'
                                  ? 'Новий Заповіт'
                                  : 'Старий Заповіт'
                              }`
                            : 'Глава 1 • Рекомендований старт'}
                        </p>
                      </div>

                      <div className={e('continue-icon-box')}>🔖</div>
                    </div>

                    <button
                      type="button"
                      className={e('continue-btn')}
                      onClick={openContinueReading}
                    >
                      <span>
                        {hasStartedReading
                          ? `Продовжити з Глави ${lastRead.chapter}`
                          : 'Почати з Буття 1'}
                      </span>
                      <span>→</span>
                    </button>
                  </div>

                  {/* Books Section + Testament Segmented Control */}
                  <div className={e('books-section')}>
                    <div className={e('books-header')}>
                      <h3 className={e('section-label')}>Книги Біблії</h3>
                      <span className={e('books-count')}>
                        {booksInTestament.length} книг
                      </span>
                    </div>

                    <div className={e('segmented')} role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={testament === 'NT'}
                        className={e('segment', { active: testament === 'NT' })}
                        onClick={() => {
                          setTestament('NT');
                          triggerHaptic('selection');
                        }}
                      >
                        Новий Заповіт
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={testament === 'OT'}
                        className={e('segment', { active: testament === 'OT' })}
                        onClick={() => {
                          setTestament('OT');
                          triggerHaptic('selection');
                        }}
                      >
                        Старий Заповіт
                      </button>
                    </div>

                    <div className={e('books-list')}>
                      {booksInTestament.map((book) => (
                        <button
                          key={book.id}
                          type="button"
                          className={e('book-row')}
                          onClick={() => openChapterSheet(book.id)}
                        >
                          <div>
                            <div className={e('book-name')}>{book.name}</div>
                            <div className={e('book-meta')}>
                              {book.chapters.length} глав
                            </div>
                          </div>
                          <div className={e('book-right')}>
                            <span className={e('book-short')}>{book.shortName}</span>
                            <span className={e('chevron')}>›</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* ==================== 2. READING SCREEN (Core Loop) ==================== */}
          {isReading && (
            <section className={e('reader')}>
              {/* Sticky Reader Sub-Header */}
              <div className={e('reader-header')}>
                <div className={e('reader-header-left')}>
                  <button
                    type="button"
                    className={e('reader-back')}
                    onClick={() => {
                      setIsReading(false);
                      setSelectedVerse(null);
                      triggerHaptic('selection');
                    }}
                  >
                    ‹ Назад
                  </button>

                  <button
                    type="button"
                    className={e('chapter-trigger')}
                    onClick={() => openChapterSheet(currentBook.id)}
                  >
                    <span>
                      {currentBook.shortName} {currentChapter.number}
                    </span>
                    <span className={e('caret')}>▾</span>
                  </button>
                </div>

                <button
                  type="button"
                  className={e('aa-btn')}
                  onClick={() => {
                    setActiveSheet('typography');
                    triggerHaptic('selection');
                  }}
                >
                  Aa
                </button>
              </div>

              {/* Chapter Heading & Verses */}
              <div className={e('reader-body')}>
                <div className={e('chapter-head')}>
                  <span className={e('chapter-kicker')}>{currentBook.name}</span>
                  <h1 className={e('chapter-title')}>Глава {currentChapter.number}</h1>
                </div>

                <div
                  className={e('verses')}
                  style={{
                    fontSize: `${currentFont.px}px`,
                    lineHeight,
                  }}
                >
                  {currentChapter.verses.map((vObj) => {
                    const isSelected = selectedVerse?.verse === vObj.number;
                    const isFav = favorites.some(
                      (f) =>
                        f.id ===
                        `${currentBook.id}:${currentChapter.number}:${vObj.number}`,
                    );
                    const isFlash = flashVerseNum === vObj.number;

                    return (
                      <p
                        key={vObj.number}
                        ref={(el) => {
                          verseRefs.current[vObj.number] = el;
                        }}
                        className={e('verse', {
                          selected: isSelected,
                          flash: isFlash,
                        })}
                        onClick={() => handleSelectVerse(vObj.number, vObj.text)}
                      >
                        <sup className={e('verse-num')}>{vObj.number}</sup>
                        {vObj.text}
                        {isFav && <span className={e('verse-fav-mark')}> 🔖</span>}
                      </p>
                    );
                  })}
                </div>

                {/* Prev / Next Chapter Navigation */}
                <div className={e('chapter-nav')}>
                  <button
                    type="button"
                    className={e('chapter-nav-btn')}
                    disabled={!canGoPrevChapter}
                    onClick={() => {
                      if (canGoPrevChapter) {
                        openReader(
                          currentBook.id,
                          currentBook.chapters[currentChapterIdx - 1].number,
                        );
                      }
                    }}
                  >
                    ‹ Попередня
                  </button>
                  <button
                    type="button"
                    className={e('chapter-nav-btn', 'primary')}
                    disabled={!canGoNextChapter}
                    onClick={() => {
                      if (canGoNextChapter) {
                        openReader(
                          currentBook.id,
                          currentBook.chapters[currentChapterIdx + 1].number,
                        );
                      }
                    }}
                  >
                    Наступна глава ›
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* ==================== 3. FAVORITES SCREEN ("Обране") ==================== */}
          {!isReading && activeTab === 'favorites' && (
            <section className={e('favorites')}>
              <div className={e('fav-header')}>
                <div>
                  <h2 className={e('page-title')}>Обрані вірші</h2>
                  <p className={e('page-sub')}>
                    Натисніть на вірш, щоб відкрити його в главі
                  </p>
                </div>
                <span className={e('fav-badge')}>{favorites.length}</span>
              </div>

              {favorites.length === 0 ? (
                <div className={e('empty-card')}>
                  <div className={e('empty-icon-box')}>🔖</div>
                  <h3 className={e('empty-title')}>Поки немає обраних віршів</h3>
                  <p className={e('empty-desc')}>
                    Натисніть на будь-який вірш під час читання, щоб зберегти його сюди для
                    швидкого повернення.
                  </p>
                  <button
                    type="button"
                    className={e('primary-btn')}
                    onClick={() => switchMainTab('home')}
                  >
                    Перейти до читання
                  </button>
                </div>
              ) : (
                <div className={e('fav-list')}>
                  {favorites.map((item) => {
                    const book =
                      BIBLE_BOOKS.find((bItem) => bItem.id === item.bookId) ??
                      BIBLE_BOOKS[0];
                    return (
                      <div key={item.id} className={e('fav-card')}>
                        <div className={e('fav-card-head')}>
                          <button
                            type="button"
                            className={e('fav-link')}
                            onClick={() =>
                              openReader(item.bookId, item.chapter, item.verse)
                            }
                          >
                            {book.name} {item.chapter}:{item.verse} →
                          </button>
                          <div className={e('fav-actions')}>
                            <button
                              type="button"
                              className={e('fav-icon-btn')}
                              onClick={() => void copyFavoriteItem(item)}
                              title="Копіювати"
                            >
                              ⧉
                            </button>
                            <button
                              type="button"
                              className={e('fav-icon-btn', 'danger')}
                              onClick={() => {
                                setFavorites((prev) =>
                                  prev.filter((f) => f.id !== item.id),
                                );
                                showToast('Видалено з обраного');
                              }}
                              title="Видалити"
                            >
                              🗑
                            </button>
                          </div>
                        </div>
                        <p
                          className={e('fav-text')}
                          onClick={() =>
                            openReader(item.bookId, item.chapter, item.verse)
                          }
                        >
                          «{item.text}»
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ==================== 4. ABOUT SCREEN ("Про додаток") ==================== */}
          {!isReading && activeTab === 'about' && (
            <section className={e('about')}>
              <div>
                <h2 className={e('page-title')}>Про додаток</h2>
                <p className={e('page-sub')}>Налаштування читання та інформація</p>
              </div>

              <div className={e('card')}>
                <div className={e('card-head-row')}>
                  <span className={e('section-label')}>Переклад Біблії</span>
                  <span className={e('version-pill')}>v1.0 Beta</span>
                </div>
                <p className={e('card-title')}>
                  Біблія в перекладі митрополита Івана Огієнка
                </p>
                <p className={e('card-desc')}>
                  Повний канон ({BIBLE_BOOKS.length} книг Старого та Нового Завітів).
                  Текст оптимізовано для швидкого читання та миттєвого пошуку всередині
                  Telegram.
                </p>
              </div>

              {/* Synced Font Size Control */}
              <div className={e('card')}>
                <div className={e('card-head-row')}>
                  <span className={e('setting-label')}>Розмір шрифту тексту</span>
                  <span className={e('setting-val')}>
                    {currentFont.label} ({currentFont.px}px)
                  </span>
                </div>
                <div className={e('font-grid')}>
                  {FONT_SIZES.map((f, idx) => (
                    <button
                      key={f.px}
                      type="button"
                      className={e('font-option', { active: idx === fontSizeIndex })}
                      onClick={() => {
                        setFontSizeIndex(idx);
                        triggerHaptic('selection');
                      }}
                    >
                      {f.px}px
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </main>

        {/* FLOATING VERSE ACTION BAR */}
        {isReading && selectedVerse && (
          <div className={e('verse-bar')}>
            <div className={e('verse-bar-head')}>
              <span className={e('verse-bar-ref')}>
                {currentBook.name} {selectedVerse.chapter}:{selectedVerse.verse}
              </span>
              <button
                type="button"
                className={e('verse-bar-cancel')}
                onClick={() => setSelectedVerse(null)}
              >
                Скасувати
              </button>
            </div>

            <div className={e('verse-bar-grid')}>
              <button
                type="button"
                className={e('verse-bar-btn', { active: isSelectedVerseBookmarked })}
                onClick={toggleSelectedVerseBookmark}
              >
                <span>🔖</span>
                <span>{isSelectedVerseBookmarked ? 'В обраному ✓' : 'В обране'}</span>
              </button>

              <button
                type="button"
                className={e('verse-bar-btn')}
                onClick={() => void copySelectedVerse()}
              >
                <span>⧉</span>
                <span>Копіювати</span>
              </button>

              <button
                type="button"
                className={e('verse-bar-btn', 'primary')}
                onClick={shareSelectedVerse}
              >
                <span>↗</span>
                <span>Поділитися</span>
              </button>
            </div>
          </div>
        )}

        {/* BOTTOM TAB BAR (3 Tabs: Читати, Обране, Про додаток) */}
        {!isReading && (
          <nav className={e('tab-bar')} aria-label="Навігація">
            <button
              type="button"
              className={e('tab-btn', { active: activeTab === 'home' })}
              onClick={() => switchMainTab('home')}
            >
              <span className={e('tab-icon')}>📖</span>
              <span>Читати</span>
            </button>

            <button
              type="button"
              className={e('tab-btn', { active: activeTab === 'favorites' })}
              onClick={() => switchMainTab('favorites')}
            >
              <span className={e('tab-icon')}>🔖</span>
              <span>Обране</span>
            </button>

            <button
              type="button"
              className={e('tab-btn', { active: activeTab === 'about' })}
              onClick={() => switchMainTab('about')}
            >
              <span className={e('tab-icon')}>ⓘ</span>
              <span>Про додаток</span>
            </button>
          </nav>
        )}

        {/* ==================== BOTTOM SHEETS ==================== */}
        {activeSheet && (
          <>
            <div
              className={e('sheet-backdrop')}
              onClick={() => setActiveSheet(null)}
            />

            {activeSheet === 'chapter' && (
              <div className={e('sheet-panel')}>
                <div className={e('sheet-grabber')} />
                <div className={e('sheet-header')}>
                  <div>
                    <span className={e('sheet-kicker')}>Оберіть главу</span>
                    <h3 className={e('sheet-title')}>{sheetBook.name}</h3>
                  </div>
                  <button
                    type="button"
                    className={e('sheet-close')}
                    onClick={() => setActiveSheet(null)}
                  >
                    ✕
                  </button>
                </div>

                <div className={e('chapter-grid')}>
                  {sheetBook.chapters.map((ch) => {
                    const isCurrent =
                      sheetBook.id === currentBook.id &&
                      ch.number === currentChapter.number;
                    return (
                      <button
                        key={ch.number}
                        type="button"
                        className={e('chapter-cell', { active: isCurrent })}
                        onClick={() => openReader(sheetBook.id, ch.number)}
                      >
                        {ch.number}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeSheet === 'typography' && (
              <div className={e('sheet-panel')}>
                <div className={e('sheet-grabber')} />
                <div className={e('sheet-header')}>
                  <h3 className={e('sheet-title')}>Вигляд тексту</h3>
                  <button
                    type="button"
                    className={e('sheet-close')}
                    onClick={() => setActiveSheet(null)}
                  >
                    ✕
                  </button>
                </div>

                <div className={e('typo-body')}>
                  <div>
                    <div className={e('card-head-row')}>
                      <span className={e('page-sub')}>Розмір шрифту</span>
                      <span className={e('setting-val')}>
                        {currentFont.label} ({currentFont.px}px)
                      </span>
                    </div>
                    <div className={e('font-grid')}>
                      {FONT_SIZES.map((f, idx) => (
                        <button
                          key={f.px}
                          type="button"
                          className={e('font-option', { active: idx === fontSizeIndex })}
                          onClick={() => {
                            setFontSizeIndex(idx);
                            triggerHaptic('selection');
                          }}
                        >
                          {f.px}px
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className={e('page-sub')} style={{ display: 'block', marginBottom: 8 }}>
                      Міжрядковий інтервал
                    </span>
                    <div className={e('lh-grid')}>
                      <button
                        type="button"
                        className={e('lh-option', { active: lineHeight === 1.55 })}
                        onClick={() => {
                          setLineHeight(1.55);
                          triggerHaptic('selection');
                        }}
                      >
                        Компактний
                      </button>
                      <button
                        type="button"
                        className={e('lh-option', { active: lineHeight === 1.75 })}
                        onClick={() => {
                          setLineHeight(1.75);
                          triggerHaptic('selection');
                        }}
                      >
                        Вільний
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* TOAST */}
        {toastMessage && (
          <div className={e('toast')}>
            <div className={e('toast-pill')}>{toastMessage}</div>
          </div>
        )}
      </div>
    </Page>
  );
};
