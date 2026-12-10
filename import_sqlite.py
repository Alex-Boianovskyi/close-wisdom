import json
import sqlite3
from pathlib import Path

USJ_DIR = Path("/Users/oleksandrboianovskyi/bible-import/ohienko/usj")
SCHEMA_PATH = Path("schema_sqlite.sql")
DB_PATH = Path("ohienko.sqlite")

EXPORT_ALL_PATH = Path("bible_ohienko.json")
EXPORT_OT_PATH = Path("old_testament.json")
EXPORT_NT_PATH = Path("new_testament.json")

# Повний канон: 39 книг Старого Завіту + 27 книг Нового Завіту (66 книг)
BOOK_META = {
    # --- Старий Заповіт (OT) ---
    "gen": ("genesis", "Буття", "Бут.", "OT", 1),
    "exo": ("exodus", "Вихід", "Вих.", "OT", 2),
    "lev": ("leviticus", "Левит", "Лев.", "OT", 3),
    "num": ("numbers", "Числа", "Чис.", "OT", 4),
    "deu": ("deuteronomy", "Повторення Закону", "Повт.", "OT", 5),
    "jos": ("joshua", "Ісуса Навина", "Іс. Нав.", "OT", 6),
    "jdg": ("judges", "Суддів", "Суд.", "OT", 7),
    "rut": ("ruth", "Рут", "Рут", "OT", 8),
    "1sa": ("1samuel", "1-а Самуїлова", "1 Сам.", "OT", 9),
    "2sa": ("2samuel", "2-а Самуїлова", "2 Сам.", "OT", 10),
    "1ki": ("1kings", "1-а Царів", "1 Цар.", "OT", 11),
    "2ki": ("2kings", "2-а Царів", "2 Цар.", "OT", 12),
    "1ch": ("1chronicles", "1-а Хронік", "1 Хр.", "OT", 13),
    "2ch": ("2chronicles", "2-а Хронік", "2 Хр.", "OT", 14),
    "ezr": ("ezra", "Ездри", "Езд.", "OT", 15),
    "neh": ("nehemiah", "Неемії", "Неем.", "OT", 16),
    "est": ("esther", "Естер", "Ест.", "OT", 17),
    "job": ("job", "Йова", "Йов", "OT", 18),
    "psa": ("psalms", "Псалми", "Пс.", "OT", 19),
    "pro": ("proverbs", "Приповісті Соломонові", "Прип.", "OT", 20),
    "ecc": ("ecclesiastes", "Екклезіяст", "Еккл.", "OT", 21),
    "sng": ("songofsolomon", "Пісня над піснями", "Пісн.", "OT", 22),
    "isa": ("isaiah", "Ісаї", "Іс.", "OT", 23),
    "jer": ("jeremiah", "Єремії", "Єр.", "OT", 24),
    "lam": ("lamentations", "Плач Єремії", "Плач", "OT", 25),
    "ezk": ("ezekiel", "Єзекіїля", "Єз.", "OT", 26),
    "dan": ("daniel", "Даниїла", "Дан.", "OT", 27),
    "hos": ("hosea", "Осії", "Ос.", "OT", 28),
    "jol": ("joel", "Йоіла", "Йоіл", "OT", 29),
    "amo": ("amos", "Амоса", "Ам.", "OT", 30),
    "oba": ("obadiah", "Овдія", "Овд.", "OT", 31),
    "jon": ("jonah", "Йони", "Йона", "OT", 32),
    "mic": ("micah", "Михея", "Мих.", "OT", 33),
    "nam": ("nahum", "Наума", "Наум", "OT", 34),
    "hab": ("habakkuk", "Авакума", "Ав.", "OT", 35),
    "zep": ("zephaniah", "Софонії", "Соф.", "OT", 36),
    "hag": ("haggai", "Огія", "Ог.", "OT", 37),
    "zec": ("zechariah", "Захарії", "Зах.", "OT", 38),
    "mal": ("malachi", "Малахії", "Мал.", "OT", 39),

    # --- Новий Заповіт (NT) ---
    "mat": ("matthew", "Євангеліє від Матвія", "Матвія", "NT", 40),
    "mrk": ("mark", "Євангеліє від Марка", "Марка", "NT", 41),
    "luk": ("luke", "Євангеліє від Луки", "Луки", "NT", 42),
    "jhn": ("john", "Євангеліє від Івана", "Івана", "NT", 43),
    "act": ("acts", "Дії Святих Апостолів", "Дії", "NT", 44),
    "rom": ("romans", "Послання до Римлян", "Рим.", "NT", 45),
    "1co": ("1corinthians", "1-е послання до Коринтян", "1 Кор.", "NT", 46),
    "2co": ("2corinthians", "2-е послання до Коринтян", "2 Кор.", "NT", 47),
    "gal": ("galatians", "Послання до Галатів", "Гал.", "NT", 48),
    "eph": ("ephesians", "Послання до Ефесян", "Еф.", "NT", 49),
    "php": ("philippians", "Послання до Филип'ян", "Фил.", "NT", 50),
    "col": ("colossians", "Послання до Колосян", "Кол.", "NT", 51),
    "1th": ("1thessalonians", "1-е послання до Солунян", "1 Сол.", "NT", 52),
    "2th": ("2thessalonians", "2-е послання до Солунян", "2 Сол.", "NT", 53),
    "1ti": ("1timothy", "1-е послання до Тимофія", "1 Тим.", "NT", 54),
    "2ti": ("2timothy", "2-е послання до Тимофія", "2 Тим.", "NT", 55),
    "tit": ("titus", "Послання до Тита", "Тит.", "NT", 56),
    "phm": ("philemon", "Послання до Филимона", "Филим.", "NT", 57),
    "heb": ("hebrews", "Послання до Євреїв", "Євр.", "NT", 58),
    "jas": ("james", "Соборне послання Якова", "Як.", "NT", 59),
    "1pe": ("1peter", "1-е соборне послання Петра", "1 Петр.", "NT", 60),
    "2pe": ("2peter", "2-е соборне послання Петра", "2 Петр.", "NT", 61),
    "1jn": ("1john", "1-е соборне послання Івана", "1 Ів.", "NT", 62),
    "2jn": ("2john", "2-е соборне послання Івана", "2 Ів.", "NT", 63),
    "3jn": ("3john", "3-е соборне послання Івана", "3 Ів.", "NT", 64),
    "jud": ("jude", "Соборне послання Юди", "Юд.", "NT", 65),
    "rev": ("revelation", "Об'явлення Івана Богослова", "Об'яв.", "NT", 66),
}


def parse_usj_book(usj_path: Path) -> list[dict]:
    data = json.loads(usj_path.read_text(encoding="utf-8"))
    content = data.get("content", [])
    verses: list[dict] = []

    current_chapter: int | None = None
    current_verse: int | None = None
    current_buf: list[str] = []

    def flush_verse() -> None:
        nonlocal current_buf
        if current_chapter is not None and current_verse is not None:
            txt = " ".join("".join(current_buf).split())
            if txt:
                verses.append(
                    {
                        "chapter": current_chapter,
                        "verse": current_verse,
                        "text": txt,
                    }
                )
        current_buf = []

    def walk(nodes) -> None:
        nonlocal current_chapter, current_verse
        if isinstance(nodes, str):
            if current_verse is not None:
                current_buf.append(nodes)
            return
        if isinstance(nodes, list):
            for item in nodes:
                walk(item)
            return
        if isinstance(nodes, dict):
            node_type = nodes.get("type")
            if node_type == "note":
                return
            if node_type == "chapter":
                flush_verse()
                current_verse = None
                num_raw = nodes.get("number")
                if num_raw is not None and str(num_raw).isdigit():
                    current_chapter = int(num_raw)
                return
            if node_type == "verse":
                flush_verse()
                num_raw = nodes.get("number")
                if num_raw is not None and str(num_raw).isdigit():
                    current_verse = int(num_raw)
                return
            walk(nodes.get("content", []))

    walk(content)
    flush_verse()
    return verses


def main() -> None:
    if not USJ_DIR.exists():
        raise FileNotFoundError(f"Не знайдено папку {USJ_DIR}.")

    conn = sqlite3.connect(DB_PATH)
    conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))

    with conn:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO translations (code, name, language)
            VALUES (?, ?, ?)
            ON CONFLICT(code) DO UPDATE SET name = excluded.name
            """,
            ("ohienko", "Біблія в перекладі Івана Огієнка", "uk"),
        )
        cur.execute("SELECT id FROM translations WHERE code = 'ohienko'")
        translation_id = cur.fetchone()[0]

        all_books = []
        ot_books = []
        nt_books = []
        total_verses = 0
        missing_files = []

        for usfm_code, (slug, name, short_name, testament, book_order) in BOOK_META.items():
            usj_file = USJ_DIR / f"{usfm_code}.json"
            if not usj_file.exists():
                missing_files.append(usfm_code)
                continue

            parsed = parse_usj_book(usj_file)
            cur.execute(
                """
                INSERT INTO books (translation_id, slug, usfm_code, name, short_name, testament, book_order)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(translation_id, slug) DO UPDATE SET
                    name = excluded.name,
                    short_name = excluded.short_name,
                    testament = excluded.testament,
                    book_order = excluded.book_order
                """,
                (translation_id, slug, usfm_code.upper(), name, short_name, testament, book_order),
            )
            cur.execute(
                "SELECT id FROM books WHERE translation_id = ? AND slug = ?",
                (translation_id, slug),
            )
            book_id = cur.fetchone()[0]

            chapters_dict: dict[int, list[dict]] = {}
            for v in parsed:
                chapters_dict.setdefault(v["chapter"], []).append(
                    {"number": v["verse"], "text": v["text"]}
                )

            frontend_chapters = []
            for chap_num in sorted(chapters_dict.keys()):
                cur.execute(
                    """
                    INSERT INTO chapters (book_id, chapter_number, title)
                    VALUES (?, ?, ?)
                    ON CONFLICT(book_id, chapter_number) DO NOTHING
                    """,
                    (book_id, chap_num, None),
                )
                cur.execute(
                    "SELECT id FROM chapters WHERE book_id = ? AND chapter_number = ?",
                    (book_id, chap_num),
                )
                chapter_id = cur.fetchone()[0]

                verse_tuples = [
                    (chapter_id, v["number"], v["text"]) for v in chapters_dict[chap_num]
                ]
                cur.executemany(
                    """
                    INSERT INTO verses (chapter_id, verse_number, text)
                    VALUES (?, ?, ?)
                    ON CONFLICT(chapter_id, verse_number) DO UPDATE SET text = excluded.text
                    """,
                    verse_tuples,
                )
                total_verses += len(verse_tuples)
                frontend_chapters.append(
                    {"number": chap_num, "verses": chapters_dict[chap_num]}
                )

            book_obj = {
                "id": slug,
                "name": name,
                "shortName": short_name,
                "testament": testament,
                "chapters": frontend_chapters,
            }
            all_books.append(book_obj)
            if testament == "OT":
                ot_books.append(book_obj)
            else:
                nt_books.append(book_obj)

    EXPORT_ALL_PATH.write_text(json.dumps(all_books, ensure_ascii=False, indent=2), encoding="utf-8")
    EXPORT_OT_PATH.write_text(json.dumps(ot_books, ensure_ascii=False, indent=2), encoding="utf-8")
    EXPORT_NT_PATH.write_text(json.dumps(nt_books, ensure_ascii=False, indent=2), encoding="utf-8")
    conn.close()

    print(f"Готово! Книг: {len(all_books)} (OT: {len(ot_books)}, NT: {len(nt_books)}), віршів: {total_verses}")
    if missing_files:
        print(f"Не знайдено файли: {', '.join(missing_files)}")


if __name__ == "__main__":
    main()
