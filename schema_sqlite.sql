PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS translations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    code        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    language    TEXT NOT NULL DEFAULT 'uk',
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS books (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    translation_id  INTEGER NOT NULL REFERENCES translations(id) ON DELETE CASCADE,
    slug            TEXT NOT NULL,
    usfm_code       TEXT,
    name            TEXT NOT NULL,
    short_name      TEXT NOT NULL,
    testament       TEXT NOT NULL CHECK (testament IN ('OT', 'NT')),
    book_order      INTEGER NOT NULL,

    UNIQUE (translation_id, slug),
    UNIQUE (translation_id, book_order)
);

CREATE TABLE IF NOT EXISTS chapters (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id         INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    chapter_number  INTEGER NOT NULL CHECK (chapter_number > 0),
    title           TEXT,

    UNIQUE (book_id, chapter_number)
);

CREATE TABLE IF NOT EXISTS verses (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    chapter_id      INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    verse_number    INTEGER NOT NULL CHECK (verse_number > 0),
    text            TEXT NOT NULL,

    UNIQUE (chapter_id, verse_number)
);

CREATE INDEX IF NOT EXISTS idx_books_translation_order ON books(translation_id, book_order);
CREATE INDEX IF NOT EXISTS idx_chapters_book ON chapters(book_id, chapter_number);
CREATE INDEX IF NOT EXISTS idx_verses_chapter ON verses(chapter_id, verse_number);