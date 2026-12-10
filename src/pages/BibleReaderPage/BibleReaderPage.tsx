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
  initData,
  openTelegramLink,
  useSignal,
} from '@tma.js/sdk-react';

import { Page } from '@/components/Page.tsx';
import { BIBLE_BOOKS, type BibleBook } from '@/data/newTestament.ts';
import { bem } from '@/css/bem.ts';

import './BibleReaderPage.css';

const [b, e] = bem('bible-reader');

type MainTab = 'home' | 'plans' | 'favorites' | 'profile';
type Testament = 'NT' | 'OT';
type ActiveSheet = 'chapter' | 'typography' | null;
type ReminderFrequency = 'daily' | 'weekdays' | 'plan';

interface FavoriteVerse {
  id: string; // `${bookId}:${chapter}:${verse}`
  bookId: string;
  chapter: number;
  verse: number;
  text: string;
}

interface ReadingPlanDef {
  id: string;
  title: string;
  subtitle: string;
  totalDays: number;
  bookId: string;
  startChapter: number;
  tag: string;
}

interface ReminderConfig {
  enabled: boolean;
  time: string;
  frequency: ReminderFrequency;
}

interface PersistedV2State {
  hasStartedReading: boolean;
  lastRead: { bookId: string; chapter: number };
  fontSizeIndex: number;
  lineHeight: number;
  favorites: FavoriteVerse[];
  readChapters: string[]; // `${bookId}:${chapter}`
  streakDays: number;
  lastVisitDate: string;
  activePlanId: string;
  completedPlanDays: Record<string, number[]>;
  reminder: ReminderConfig;
}

const STORAGE_KEY = 'close_wisdom_tma_v2';

const FONT_SIZES = [
  { label: 'Малий', px: 15 },
  { label: 'Середній', px: 17 },
  { label: 'Великий', px: 19 },
  { label: 'Дуже великий', px: 22 },
] as const;

const QUICK_CHIPS = ['любов', 'світло', 'Ів 3:16', 'Господь'];

const READING_PLANS: ReadingPlanDef[] = [
  {
    id: 'psalms-30',
    title: 'Псалми на 30 днів',
    subtitle: 'Щоденні молитви, хвала та роздуми з Книги Псалмів',
    totalDays: 30,
    bookId: 'psalms',
    startChapter: 1,
    tag: '30 днів',
  },
  {
    id: 'nt-90',
    title: 'Новий Заповіт за 90 днів',
    subtitle: 'Послідовне читання книг Нового Завіту у зручному темпі',
    totalDays: 90,
    bookId: 'matthew',
    startChapter: 1,
    tag: '90 днів',
  },
  {
    id: 'proverbs-31',
    title: 'Приповісті на місяць',
    subtitle: 'Один розділ мудрості щодня протягом місяця',
    totalDays: 31,
    bookId: 'proverbs',
    startChapter: 1,
    tag: '31 день',
  },
  {
    id: 'gospels-acts-40',
    title: 'Євангелія та Дії за 40 днів',
    subtitle: 'Життя Ісуса Христа та становлення першої церкви',
    totalDays: 40,
    bookId: 'john',
    startChapter: 1,
    tag: '40 днів',
  },
];

const REMINDER_PRESETS = ['08:00', '13:00', '21:30'];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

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

function formatVerseRanges(nums: number[]): string {
  if (nums.length === 0) return '';
  const sorted = [...new Set(nums)].sort((a, bNum) => a - bNum);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i <= sorted.length; i += 1) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = curr;
      prev = curr;
    }
  }
  return ranges.join(', ');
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

function loadInitialState(): PersistedV2State {
  const johnBook = BIBLE_BOOKS.find((bItem) => bItem.id === 'john') ?? BIBLE_BOOKS[0];
  const today = getTodayIso();

  const fallback: PersistedV2State = {
    hasStartedReading: false,
    lastRead: {
      bookId: johnBook?.id ?? 'genesis',
      chapter: johnBook?.chapters.some((c) => c.number === 3) ? 3 : 1,
    },
    fontSizeIndex: 1,
    lineHeight: 1.75,
    favorites: [],
    readChapters: [],
    streakDays: 1,
    lastVisitDate: today,
    activePlanId: READING_PLANS[0].id,
    completedPlanDays: {},
    reminder: {
      enabled: true,
      time: '08:00',
      frequency: 'daily',
    },
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedV2State>;

    const matchedBook =
      BIBLE_BOOKS.find((bItem) => bItem.id === parsed.lastRead?.bookId) ??
      johnBook ??
      BIBLE_BOOKS[0];
    const matchedChapter =
      matchedBook?.chapters.find((c) => c.number === parsed.lastRead?.chapter) ??
      matchedBook?.chapters[0];

    let streakDays =
      typeof parsed.streakDays === 'number' && parsed.streakDays > 0
        ? parsed.streakDays
        : 1;

    if (parsed.lastVisitDate && parsed.lastVisitDate !== today) {
      const prevTime = Date.parse(`${parsed.lastVisitDate}T00:00:00Z`);
      const nowTime = Date.parse(`${today}T00:00:00Z`);
      const diffDays = Math.round((nowTime - prevTime) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) {
        streakDays += 1;
      } else if (diffDays > 1) {
        // М'яка мотивація: зберігаємо попередню серію як підказку або м'яко починаємо новий цикл
        streakDays = 1;
      }
    }

    return {
      hasStartedReading: Boolean(parsed.hasStartedReading),
      lastRead: {
        bookId: matchedBook?.id ?? 'genesis',
        chapter: matchedChapter?.number ?? 1,
      },
      fontSizeIndex:
        typeof parsed.fontSizeIndex === 'number' &&
        parsed.fontSizeIndex >= 0 &&
        parsed.fontSizeIndex < FONT_SIZES.length
          ? parsed.fontSizeIndex
          : 1,
      lineHeight: parsed.lineHeight === 1.55 ? 1.55 : 1.75,
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      readChapters: Array.isArray(parsed.readChapters) ? parsed.readChapters : [],
      streakDays,
      lastVisitDate: today,
      activePlanId:
        typeof parsed.activePlanId === 'string' &&
        READING_PLANS.some((p) => p.id === parsed.activePlanId)
          ? parsed.activePlanId
          : READING_PLANS[0].id,
      completedPlanDays:
        parsed.completedPlanDays && typeof parsed.completedPlanDays === 'object'
          ? parsed.completedPlanDays
          : {},
      reminder: {
        enabled:
          typeof parsed.reminder?.enabled === 'boolean'
            ? parsed.reminder.enabled
            : true,
        time:
          typeof parsed.reminder?.time === 'string' && parsed.reminder.time
            ? parsed.reminder.time
            : '08:00',
        frequency:
          parsed.reminder?.frequency === 'weekdays' ||
          parsed.reminder?.frequency === 'plan'
            ? parsed.reminder.frequency
            : 'daily',
      },
    };
  } catch {
    return fallback;
  }
}

export const BibleReaderPage: FC = () => {
  const initial = useMemo(() => loadInitialState(), []);
  const tgInitData = useSignal(initData.state);
  const tgUser = tgInitData?.user;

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

  // Multi-verse selection in current chapter
  const [selectedVerseNums, setSelectedVerseNums] = useState<number[]>([]);
  const [flashVerseNum, setFlashVerseNum] = useState<number | null>(null);

  const [fontSizeIndex, setFontSizeIndex] = useState<number>(initial.fontSizeIndex);
  const [lineHeight, setLineHeight] = useState<number>(initial.lineHeight);
  const [favorites, setFavorites] = useState<FavoriteVerse[]>(initial.favorites);
  const [readChapters, setReadChapters] = useState<string[]>(initial.readChapters);

  const [streakDays] = useState<number>(initial.streakDays);
  const [activePlanId, setActivePlanId] = useState<string>(initial.activePlanId);
  const [completedPlanDays, setCompletedPlanDays] = useState<Record<string, number[]>>(
    initial.completedPlanDays,
  );
  const [reminder, setReminder] = useState<ReminderConfig>(initial.reminder);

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
    }, 2300);
  };

  useEffect(() => {
    try {
      const payload: PersistedV2State = {
        hasStartedReading,
        lastRead,
        fontSizeIndex,
        lineHeight,
        favorites,
        readChapters,
        streakDays,
        lastVisitDate: getTodayIso(),
        activePlanId,
        completedPlanDays,
        reminder,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [
    hasStartedReading,
    lastRead,
    fontSizeIndex,
    lineHeight,
    favorites,
    readChapters,
    streakDays,
    activePlanId,
    completedPlanDays,
    reminder,
  ]);

  useEffect(() => {
    try {
      if (!backButton.isSupported()) return;
      if (isReading) {
        backButton.show();
        const off = backButton.onClick(() => {
          setIsReading(false);
          setSelectedVerseNums([]);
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

  // Free progress calculation across chapters
  const progressStats = useMemo(() => {
    const readSet = new Set(readChapters);
    let totalChapters = 0;
    let otTotal = 0;
    let otRead = 0;
    let ntTotal = 0;
    let ntRead = 0;

    for (const book of BIBLE_BOOKS) {
      for (const ch of book.chapters) {
        totalChapters += 1;
        const isDone = readSet.has(`${book.id}:${ch.number}`);
        if (book.testament === 'OT') {
          otTotal += 1;
          if (isDone) otRead += 1;
        } else {
          ntTotal += 1;
          if (isDone) ntRead += 1;
        }
      }
    }

    const totalRead = otRead + ntRead;
    const totalPct =
      totalChapters > 0 ? Math.round((totalRead / totalChapters) * 100) : 0;
    const otPct = otTotal > 0 ? Math.round((otRead / otTotal) * 100) : 0;
    const ntPct = ntTotal > 0 ? Math.round((ntRead / ntTotal) * 100) : 0;

    return {
      totalRead,
      totalChapters,
      totalPct,
      otRead,
      otTotal,
      otPct,
      ntRead,
      ntTotal,
      ntPct,
    };
  }, [readChapters]);

  const currentChapterKey = `${currentBook.id}:${currentChapter.number}`;
  const isCurrentChapterRead = readChapters.includes(currentChapterKey);

  const toggleCurrentChapterRead = () => {
    setReadChapters((prev) => {
      if (prev.includes(currentChapterKey)) {
        showToast('Позначку прочитаної глави знято');
        return prev.filter((item) => item !== currentChapterKey);
      }
      showToast(`Главу ${currentChapter.number} позначено прочитаною ✓`);
      return [...prev, currentChapterKey];
    });
    triggerHaptic('light');
  };

  // Search across all 66 books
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
    setSelectedVerseNums([]);
    setActiveSheet(null);
    triggerHaptic('selection');
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  };

  const openReader = (
    bookId: string,
    chapter: number,
    targetVerse: number | null = null,
  ) => {
    const targetBook = BIBLE_BOOKS.find((bItem) => bItem.id === bookId) ?? BIBLE_BOOKS[0];
    const targetChapter =
      targetBook.chapters.find((c) => c.number === chapter) ?? targetBook.chapters[0];

    setIsReading(true);
    setCurrentBookId(targetBook.id);
    setCurrentChapterNum(targetChapter.number);
    setLastRead({ bookId: targetBook.id, chapter: targetChapter.number });
    setHasStartedReading(true);
    setSelectedVerseNums(targetVerse ? [targetVerse] : []);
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

  const toggleVerseSelection = (verseNum: number) => {
    setSelectedVerseNums((prev) => {
      if (prev.includes(verseNum)) {
        return prev.filter((n) => n !== verseNum);
      }
      return [...prev, verseNum].sort((a, bNum) => a - bNum);
    });
    triggerHaptic('selection');
  };

  const canFillRange = useMemo(() => {
    if (selectedVerseNums.length < 2) return false;
    const min = selectedVerseNums[0];
    const max = selectedVerseNums[selectedVerseNums.length - 1];
    return max - min + 1 > selectedVerseNums.length;
  }, [selectedVerseNums]);

  const fillVerseRange = () => {
    if (selectedVerseNums.length < 2) return;
    const min = selectedVerseNums[0];
    const max = selectedVerseNums[selectedVerseNums.length - 1];
    const availableNums = new Set(currentChapter.verses.map((v) => v.number));
    const filled: number[] = [];
    for (let n = min; n <= max; n += 1) {
      if (availableNums.has(n)) filled.push(n);
    }
    setSelectedVerseNums(filled);
    triggerHaptic('light');
    showToast(`Виділено вірші ${min}–${max}`);
  };

  const selectedVersesData = useMemo(() => {
    if (selectedVerseNums.length === 0) return [];
    const setNums = new Set(selectedVerseNums);
    return currentChapter.verses.filter((v) => setNums.has(v.number));
  }, [selectedVerseNums, currentChapter]);

  const formattedMultiRef = useMemo(() => {
    if (selectedVerseNums.length === 0) return '';
    return `${currentBook.shortName} ${currentChapter.number}:${formatVerseRanges(selectedVerseNums)}`;
  }, [selectedVerseNums, currentBook.shortName, currentChapter.number]);

  const formattedMultiPassage = useMemo(() => {
    if (selectedVersesData.length === 0) return '';
    const joinedText = selectedVersesData
      .map((v) => `${v.number}. ${v.text}`)
      .join(' ');
    return `«${joinedText}» — ${currentBook.name} ${currentChapter.number}:${formatVerseRanges(selectedVerseNums)}`;
  }, [selectedVersesData, currentBook.name, currentChapter.number, selectedVerseNums]);

  const areAllSelectedBookmarked = useMemo(() => {
    if (selectedVersesData.length === 0) return false;
    return selectedVersesData.every((v) =>
      favorites.some(
        (f) => f.id === `${currentBook.id}:${currentChapter.number}:${v.number}`,
      ),
    );
  }, [selectedVersesData, favorites, currentBook.id, currentChapter.number]);

  const toggleBookmarkSelectedPassage = () => {
    if (selectedVersesData.length === 0) return;

    if (areAllSelectedBookmarked) {
      const targetIds = new Set(
        selectedVersesData.map(
          (v) => `${currentBook.id}:${currentChapter.number}:${v.number}`,
        ),
      );
      setFavorites((prev) => prev.filter((f) => !targetIds.has(f.id)));
      showToast('Вибрані вірші видалено з обраного');
    } else {
      const newItems: FavoriteVerse[] = selectedVersesData.map((v) => ({
        id: `${currentBook.id}:${currentChapter.number}:${v.number}`,
        bookId: currentBook.id,
        chapter: currentChapter.number,
        verse: v.number,
        text: v.text,
      }));
      setFavorites((prev) => {
        const existingIds = new Set(prev.map((f) => f.id));
        const uniqueNew = newItems.filter((item) => !existingIds.has(item.id));
        return [...uniqueNew, ...prev];
      });
      showToast(
        selectedVersesData.length > 1
          ? `Збережено в обране (${selectedVersesData.length} віршів)`
          : 'Збережено в обране',
      );
    }
    triggerHaptic('light');
  };

  const copySelectedPassage = async () => {
    if (!formattedMultiPassage) return;
    try {
      await navigator.clipboard.writeText(formattedMultiPassage);
    } catch {
      // Ignore
    }
    showToast(
      selectedVersesData.length > 1
        ? `Уривок (${selectedVersesData.length} віршів) скопійовано`
        : 'Вірш скопійовано в буфер обміну',
    );
    setSelectedVerseNums([]);
    triggerHaptic('light');
  };

  const shareSelectedPassage = () => {
    if (!formattedMultiPassage) return;
    const shareUrl = `https://t.me/share/url?url=&text=${encodeURIComponent(formattedMultiPassage)}`;
    try {
      if (openTelegramLink.isAvailable()) {
        openTelegramLink(shareUrl);
      } else {
        window.open(shareUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      showToast('Уривок готовий до надсилання');
    }
    setSelectedVerseNums([]);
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

  // Reading plans logic
  const activePlan = useMemo(
    () => READING_PLANS.find((p) => p.id === activePlanId) ?? READING_PLANS[0],
    [activePlanId],
  );

  const doneDaysForActivePlan = completedPlanDays[activePlan.id] ?? [];
  const nextPlanDay = useMemo(() => {
    for (let d = 1; d <= activePlan.totalDays; d += 1) {
      if (!doneDaysForActivePlan.includes(d)) return d;
    }
    return activePlan.totalDays;
  }, [doneDaysForActivePlan, activePlan.totalDays]);

  const planCompletionPct = Math.round(
    (doneDaysForActivePlan.length / activePlan.totalDays) * 100,
  );

  const getPlanChapterForDay = (plan: ReadingPlanDef, day: number): number => {
    const targetBook = BIBLE_BOOKS.find((bItem) => bItem.id === plan.bookId);
    const maxCh = targetBook?.chapters.length ?? 1;
    const computed = plan.startChapter + (day - 1);
    return Math.min(Math.max(1, computed), maxCh);
  };

  const togglePlanDayComplete = (planId: string, day: number) => {
    setCompletedPlanDays((prev) => {
      const current = prev[planId] ?? [];
      const exists = current.includes(day);
      const updated = exists
        ? current.filter((d) => d !== day)
        : [...current, day].sort((a, bNum) => a - bNum);
      showToast(
        exists
          ? `День ${day} позначено як невиконаний`
          : `День ${day} завершено ✓`,
      );
      return {
        ...prev,
        [planId]: updated,
      };
    });
    triggerHaptic('light');
  };

  // Telegram user profile display data
  const profileName = useMemo(() => {
    if (!tgUser) return 'Гість Telegram';
    const full = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim();
    return full || tgUser.username || 'Читач Telegram';
  }, [tgUser]);

  const profileInitials = useMemo(() => {
    const parts = profileName.split(/\s+/).filter(Boolean);
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'CW';
  }, [profileName]);

  const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  const todayWeekdayIdx = (new Date().getDay() + 6) % 7; // 0 = Пн ... 6 = Нд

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
                  {/* Continue Reading Card + Gentle Streak Pill */}
                  <div className={e('continue-card')}>
                    <div className={e('continue-top')}>
                      <div>
                        <div className={e('continue-badge-row')}>
                          <span className={e('continue-badge')}>
                            📖 {hasStartedReading ? 'Продовжити читання' : 'Почати читання'}
                          </span>
                          <span className={e('streak-chip')}>
                            🌱 {streakDays}{' '}
                            {streakDays === 1 ? 'день ритму' : 'днів у ритмі'}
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

          {/* ==================== 2. PLANS SCREEN ("Плани") ==================== */}
          {!isReading && activeTab === 'plans' && (
            <section className={e('plans')}>
              <div>
                <h2 className={e('page-title')}>Плани читання</h2>
                <p className={e('page-sub')}>
                  Готові треки та вільний прогрес по книгах і главах
                </p>
              </div>

              {/* Active Plan Highlight Card */}
              <div className={e('plan-hero')}>
                <div className={e('plan-hero-head')}>
                  <span className={e('plan-tag')}>{activePlan.tag}</span>
                  <span className={e('plan-pct')}>{planCompletionPct}%</span>
                </div>
                <h3 className={e('plan-hero-title')}>{activePlan.title}</h3>
                <p className={e('plan-hero-sub')}>{activePlan.subtitle}</p>

                <div className={e('progress-track')}>
                  <div
                    className={e('progress-fill')}
                    style={{ width: `${planCompletionPct}%` }}
                  />
                </div>
                <div className={e('progress-meta')}>
                  <span>
                    Завершено днів: {doneDaysForActivePlan.length} з {activePlan.totalDays}
                  </span>
                  <span>День {nextPlanDay}</span>
                </div>

                <div className={e('plan-hero-actions')}>
                  <button
                    type="button"
                    className={e('primary-btn')}
                    onClick={() =>
                      openReader(
                        activePlan.bookId,
                        getPlanChapterForDay(activePlan, nextPlanDay),
                      )
                    }
                  >
                    Відкрити уривок дня {nextPlanDay} →
                  </button>
                  <button
                    type="button"
                    className={e('secondary-btn')}
                    onClick={() =>
                      togglePlanDayComplete(activePlan.id, nextPlanDay)
                    }
                  >
                    {doneDaysForActivePlan.includes(nextPlanDay)
                      ? 'День виконано ✓'
                      : '✓ Завершити день'}
                  </button>
                </div>
              </div>

              {/* All Reading Tracks */}
              <div className={e('books-section')}>
                <div className={e('section-label')}>Готові треки</div>
                <div className={e('plans-list')}>
                  {READING_PLANS.map((plan) => {
                    const doneCount = (completedPlanDays[plan.id] ?? []).length;
                    const pct = Math.round((doneCount / plan.totalDays) * 100);
                    const isSelected = plan.id === activePlan.id;

                    return (
                      <div
                        key={plan.id}
                        className={e('plan-item-card', { active: isSelected })}
                        onClick={() => {
                          setActivePlanId(plan.id);
                          triggerHaptic('selection');
                        }}
                      >
                        <div className={e('plan-item-top')}>
                          <div>
                            <div className={e('plan-item-title')}>{plan.title}</div>
                            <div className={e('plan-item-sub')}>{plan.subtitle}</div>
                          </div>
                          <span className={e('plan-item-pct')}>{pct}%</span>
                        </div>
                        <div className={e('progress-track', 'compact')}>
                          <div
                            className={e('progress-fill')}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Free Progress Card */}
              <div className={e('card')}>
                <div className={e('card-head-row')}>
                  <span className={e('section-label')}>Вільний прогрес</span>
                  <span className={e('setting-val')}>{progressStats.totalPct}%</span>
                </div>
                <p className={e('card-desc')}>
                  Прочитано глав: <b>{progressStats.totalRead}</b> з{' '}
                  <b>{progressStats.totalChapters}</b>. Позначайте глави під час читання
                  у своєму темпі.
                </p>

                <div className={e('free-progress-rows')}>
                  <div className={e('free-row')}>
                    <div className={e('free-row-head')}>
                      <span>Новий Заповіт</span>
                      <span>
                        {progressStats.ntRead}/{progressStats.ntTotal} ({progressStats.ntPct}%)
                      </span>
                    </div>
                    <div className={e('progress-track', 'compact')}>
                      <div
                        className={e('progress-fill')}
                        style={{ width: `${progressStats.ntPct}%` }}
                      />
                    </div>
                  </div>

                  <div className={e('free-row')}>
                    <div className={e('free-row-head')}>
                      <span>Старий Заповіт</span>
                      <span>
                        {progressStats.otRead}/{progressStats.otTotal} ({progressStats.otPct}%)
                      </span>
                    </div>
                    <div className={e('progress-track', 'compact')}>
                      <div
                        className={e('progress-fill')}
                        style={{ width: `${progressStats.otPct}%` }}
                      />
                    </div>
                  </div>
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
                    Виділіть один або кілька віршів під час читання та натисніть «В
                    обране».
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

          {/* ==================== 4. PROFILE SCREEN ("Профіль") ==================== */}
          {!isReading && activeTab === 'profile' && (
            <section className={e('profile')}>
              {/* Telegram User Header */}
              <div className={e('profile-card')}>
                {tgUser?.photo_url ? (
                  <img
                    src={tgUser.photo_url}
                    alt={profileName}
                    className={e('avatar-img')}
                  />
                ) : (
                  <div className={e('avatar-fallback')}>{profileInitials}</div>
                )}

                <div className={e('profile-meta')}>
                  <div className={e('profile-name')}>{profileName}</div>
                  <div className={e('profile-sub')}>
                    {tgUser?.username
                      ? `@${tgUser.username} • Переклад І. Огієнка`
                      : 'Telegram Mini App • Переклад І. Огієнка'}
                  </div>
                </div>
              </div>

              {/* Gentle Streak & Soft Stats */}
              <div className={e('card')}>
                <div className={e('card-head-row')}>
                  <span className={e('section-label')}>Ритм читання</span>
                  <span className={e('setting-val')}>
                    {streakDays} {streakDays === 1 ? 'день' : 'днів'} поспіль
                  </span>
                </div>
                <p className={e('card-desc')}>
                  Без жорстких штрафів: пропущений день — це спокійний день паузи.
                  Повертайтесь у зручний момент.
                </p>

                <div className={e('week-row')}>
                  {weekDays.map((dayLabel, idx) => {
                    const isRestDay = idx === 2 && todayWeekdayIdx > 2;
                    const isActiveDay = idx <= todayWeekdayIdx && !isRestDay;
                    return (
                      <div
                        key={dayLabel}
                        className={e('week-cell', {
                          active: isActiveDay,
                          rest: isRestDay,
                        })}
                      >
                        <span className={e('week-name')}>{dayLabel}</span>
                        <span className={e('week-dot')}>
                          {isRestDay ? '☁️' : isActiveDay ? '✓' : '·'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bot Reminders Schedule */}
              <div className={e('card')}>
                <div className={e('reminder-head')}>
                  <div>
                    <div className={e('setting-label')}>Нагадування через бота</div>
                    <div className={e('page-sub')}>
                      Гнучкий розклад сповіщень у Telegram
                    </div>
                  </div>
                  <button
                    type="button"
                    className={e('toggle-pill', { on: reminder.enabled })}
                    onClick={() => {
                      setReminder((prev) => ({ ...prev, enabled: !prev.enabled }));
                      triggerHaptic('selection');
                    }}
                  >
                    {reminder.enabled ? 'Увімкнено' : 'Вимкнено'}
                  </button>
                </div>

                {reminder.enabled && (
                  <div className={e('reminder-body')}>
                    <div>
                      <span className={e('mini-label')}>Час доби</span>
                      <div className={e('time-presets')}>
                        {REMINDER_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={e('time-chip', {
                              active: reminder.time === preset,
                            })}
                            onClick={() => {
                              setReminder((prev) => ({ ...prev, time: preset }));
                              triggerHaptic('selection');
                            }}
                          >
                            {preset}
                          </button>
                        ))}
                        <input
                          type="time"
                          className={e('time-input')}
                          value={reminder.time}
                          onChange={(ev) =>
                            setReminder((prev) => ({
                              ...prev,
                              time: ev.target.value || '08:00',
                            }))
                          }
                        />
                      </div>
                    </div>

                    <div>
                      <span className={e('mini-label')}>Частота</span>
                      <div className={e('freq-grid')}>
                        <button
                          type="button"
                          className={e('freq-btn', {
                            active: reminder.frequency === 'daily',
                          })}
                          onClick={() =>
                            setReminder((prev) => ({ ...prev, frequency: 'daily' }))
                          }
                        >
                          Щодня
                        </button>
                        <button
                          type="button"
                          className={e('freq-btn', {
                            active: reminder.frequency === 'weekdays',
                          })}
                          onClick={() =>
                            setReminder((prev) => ({ ...prev, frequency: 'weekdays' }))
                          }
                        >
                          У будні
                        </button>
                        <button
                          type="button"
                          className={e('freq-btn', {
                            active: reminder.frequency === 'plan',
                          })}
                          onClick={() =>
                            setReminder((prev) => ({ ...prev, frequency: 'plan' }))
                          }
                        >
                          За планом
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={e('secondary-btn', 'full')}
                      onClick={() => {
                        triggerHaptic('light');
                        showToast(
                          `Нагадування збережено на ${reminder.time} (${
                            reminder.frequency === 'daily'
                              ? 'щодня'
                              : reminder.frequency === 'weekdays'
                                ? 'у будні'
                                : 'за планом'
                          })`,
                        );
                      }}
                    >
                      Перевірити сповіщення бота
                    </button>
                  </div>
                )}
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

        {/* ==================== 2. READING SCREEN (Core Loop) ==================== */}
        {isReading && (
          <div className={e('reader-fixed-layer')}>
            <section className={e('reader')}>
              <div className={e('reader-header')}>
                <div className={e('reader-header-left')}>
                  <button
                    type="button"
                    className={e('reader-back')}
                    onClick={() => {
                      setIsReading(false);
                      setSelectedVerseNums([]);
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

                <div className={e('reader-header-right')}>
                  <button
                    type="button"
                    className={e('read-check-btn', { done: isCurrentChapterRead })}
                    onClick={toggleCurrentChapterRead}
                    title="Позначити главу прочитаною"
                  >
                    {isCurrentChapterRead ? '✓ Прочитано' : '✓ Главу'}
                  </button>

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
              </div>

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
                    const isSelected = selectedVerseNums.includes(vObj.number);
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
                        onClick={() => toggleVerseSelection(vObj.number)}
                      >
                        <sup className={e('verse-num')}>{vObj.number}</sup>
                        {vObj.text}
                        {isFav && <span className={e('verse-fav-mark')}> 🔖</span>}
                      </p>
                    );
                  })}
                </div>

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

            {/* MULTI-VERSE FLOATING ACTION BAR */}
            {selectedVerseNums.length > 0 && (
              <div className={e('verse-bar')}>
                <div className={e('verse-bar-head')}>
                  <div className={e('verse-bar-left')}>
                    <span className={e('verse-bar-ref')}>{formattedMultiRef}</span>
                    {selectedVerseNums.length > 1 && (
                      <span className={e('verse-bar-count')}>
                        ({selectedVerseNums.length} віршів)
                      </span>
                    )}
                  </div>

                  <div className={e('verse-bar-right')}>
                    {canFillRange && (
                      <button
                        type="button"
                        className={e('verse-bar-range-btn')}
                        onClick={fillVerseRange}
                      >
                        Заповнити діапазон
                      </button>
                    )}
                    <button
                      type="button"
                      className={e('verse-bar-cancel')}
                      onClick={() => setSelectedVerseNums([])}
                    >
                      Скасувати
                    </button>
                  </div>
                </div>

                <div className={e('verse-bar-grid')}>
                  <button
                    type="button"
                    className={e('verse-bar-btn', {
                      active: areAllSelectedBookmarked,
                    })}
                    onClick={toggleBookmarkSelectedPassage}
                  >
                    <span>🔖</span>
                    <span>
                      {areAllSelectedBookmarked ? 'В обраному ✓' : 'В обране'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={e('verse-bar-btn')}
                    onClick={() => void copySelectedPassage()}
                  >
                    <span>⧉</span>
                    <span>Копіювати</span>
                  </button>

                  <button
                    type="button"
                    className={e('verse-bar-btn', 'primary')}
                    onClick={shareSelectedPassage}
                  >
                    <span>↗</span>
                    <span>Поділитися</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* BOTTOM TAB BAR (4 Tabs: Читати, Плани, Обране, Профіль) */}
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
              className={e('tab-btn', { active: activeTab === 'plans' })}
              onClick={() => switchMainTab('plans')}
            >
              <span className={e('tab-icon')}>📅</span>
              <span>Плани</span>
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
              className={e('tab-btn', { active: activeTab === 'profile' })}
              onClick={() => switchMainTab('profile')}
            >
              <span className={e('tab-icon')}>👤</span>
              <span>Профіль</span>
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
                    const isReadCh = readChapters.includes(
                      `${sheetBook.id}:${ch.number}`,
                    );
                    return (
                      <button
                        key={ch.number}
                        type="button"
                        className={e('chapter-cell', {
                          active: isCurrent,
                          read: isReadCh && !isCurrent,
                        })}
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
                    <span
                      className={e('page-sub')}
                      style={{ display: 'block', marginBottom: 8 }}
                    >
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
