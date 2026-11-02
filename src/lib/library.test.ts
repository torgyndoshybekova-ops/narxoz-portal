import { LibraryService, Reader, BookItem, StandardReaderPolicy, ExtendedReaderPolicy } from './library-domain';

function runTests() {
    console.log("=== ЗАПУСК АВТОМАТИЧЕСКИХ ТЕСТОВ БИБЛИОТЕКИ ===");
    let passed = 0;
    let failed = 0;

    function test(name: string, assertion: () => void) {
        try {
            assertion();
            console.log(`[PASS] ${name}`);
            passed++;
        } catch (e) {
            console.error(`[FAIL] ${name} -> Ошибка: ${e instanceof Error ? e.message : String(e)}`);
            failed++;
        }
    }

    test("1. Успешная выдача книги читателю", () => {
        const lib = new LibraryService();
        const reader = new Reader("r1", "Алижан", new StandardReaderPolicy());
        const item = new BookItem("INV-001", "book-1", false);

        lib.addReader(reader);
        lib.addBookItem(item);
        lib.issueBook("loan-1", "r1", "INV-001");
        if (!item.isIssued) throw new Error("Экземпляр должен быть помечен как выданный");
    });

    test("2. Читатель не может иметь две активные выдачи одного названия", () => {
        const lib = new LibraryService();
        const reader = new Reader("r1", "Алижан", new StandardReaderPolicy());
        lib.addReader(reader);
        lib.addBookItem(new BookItem("INV-001", "book-1", false));
        lib.addBookItem(new BookItem("INV-002", "book-1", false));

        lib.issueBook("loan-1", "r1", "INV-001");
        
        let errorThrown = false;
        try {
            lib.issueBook("loan-2", "r1", "INV-002");
        } catch (e) {
            errorThrown = true;
        }
        if (!errorThrown) throw new Error("Должна быть ошибка при повторной выдаче того же названия");
    });

    test("3. Лимит для обычного читателя (3 книги)", () => {
        const lib = new LibraryService();
        const reader = new Reader("r1", "Алижан", new StandardReaderPolicy());
        lib.addReader(reader);

        for (let i = 1; i <= 3; i++) {
            lib.addBookItem(new BookItem(`INV-00${i}`, `book-${i}`, false));
            lib.issueBook(`loan-${i}`, "r1", `INV-00${i}`);
        }

        lib.addBookItem(new BookItem("INV-004", "book-4", false));
        let errorThrown = false;
        try {
            lib.issueBook("loan-4", "r1", "INV-004");
        } catch (e) {
            errorThrown = true;
        }
        if (!errorThrown) throw new Error("Лимит в 3 книги должен был сработать");
    });

    test("4. Расширенный читатель может взять до 5 книг", () => {
        const lib = new LibraryService();
        const reader = new Reader("r2", "Профессор", new ExtendedReaderPolicy());
        lib.addReader(reader);

        for (let i = 1; i <= 5; i++) {
            lib.addBookItem(new BookItem(`INV-EX-${i}`, `book-${i}`, false));
            lib.issueBook(`loan-ex-${i}`, "r2", `INV-EX-${i}`);
        }
        if (lib.getTotalActiveIssuances("r2") !== 5) throw new Error("Расширенный читатель должен иметь 5 книг");
    });

    test("5. Возврат возвращает книгу первому в очереди", () => {
        const lib = new LibraryService();
        const r1 = new Reader("r1", "Первый", new StandardReaderPolicy());
        const r2 = new Reader("r2", "Второй в очереди", new StandardReaderPolicy());
        
        lib.addReader(r1);
        lib.addReader(r2);
        lib.addBookItem(new BookItem("INV-001", "book-1", false));

        lib.issueBook("loan-1", "r1", "INV-001");
        lib.addToQueue("book-1", r2);

        lib.returnBook("loan-1");
        
        const r2Issuances = lib.getReaderActiveIssuancesForTitle("r2", "book-1");
        if (r2Issuances.length === 0) throw new Error("Книга должна была автоматически перейти второму читателю из очереди");
    });

    test("6. Особая сложность: пропуск первого в очереди при лимите и выдача второму", () => {
        const lib = new LibraryService();
        const r1 = new Reader("r1", "Первый (с лимитом)", new StandardReaderPolicy());
        const r2 = new Reader("r2", "Второй (без лимита)", new StandardReaderPolicy());

        lib.addReader(r1);
        lib.addReader(r2);

        for (let i = 1; i <= 3; i++) {
            lib.addBookItem(new BookItem(`INV-LIMIT-${i}`, `dummy-${i}`, false));
            lib.issueBook(`loan-lim-${i}`, "r1", `INV-LIMIT-${i}`);
        }

        lib.addBookItem(new BookItem("INV-TARGET", "target-book", false));
        lib.addToQueue("target-book", r1);
        lib.addToQueue("target-book", r2);

        const targetItem = new BookItem("INV-MAIN", "target-book", false);
        const tempReader = new Reader("rtemp", "Временный", new StandardReaderPolicy());
        lib.addReader(tempReader);
        lib.addBookItem(targetItem);
        lib.issueBook("loan-target", "rtemp", "INV-MAIN");

        lib.returnBook("loan-target");

        const queueAfter = lib.getQueue("target-book");
        if (queueAfter.length !== 1 || queueAfter[0].reader.id !== "r1") {
            throw new Error("r1 должен был остаться в очереди на своем первом месте из-за пропуска!");
        }

        const r2GotBook = lib.getReaderActiveIssuancesForTitle("r2", "target-book").length > 0;
        if (!r2GotBook) throw new Error("r2 должен был получить книгу, так как r1 пропущен из-за лимита");
    });

    test("7. Изоляция состояния: при ошибке лимита данные книги не портятся", () => {
        const lib = new LibraryService();
        const reader = new Reader("r1", "Алижан", new StandardReaderPolicy());
        lib.addReader(reader);

        for (let i = 1; i <= 3; i++) {
            lib.addBookItem(new BookItem(`INV-ISO-${i}`, `book-${i}`, false));
            lib.issueBook(`loan-iso-${i}`, "r1", `INV-ISO-${i}`);
        }

        const blockedItem = new BookItem("INV-BLOCKED", "book-4", false);
        lib.addBookItem(blockedItem);

        try {
            lib.issueBook("loan-blocked", "r1", "INV-BLOCKED");
        } catch (e) {}

        if (blockedItem.isIssued) throw new Error("Состояние книги не должно измениться при отклоненной операции");
    });

    test("8. Ошибка при попытке выдать уже занятый экземпляр", () => {
        const lib = new LibraryService();
        lib.addReader(new Reader("r1", "Читатель 1", new StandardReaderPolicy()));
        lib.addReader(new Reader("r2", "Читатель 2", new StandardReaderPolicy()));
        lib.addBookItem(new BookItem("INV-DUP", "book-1", false));

        lib.issueBook("loan-1", "r1", "INV-DUP");

        let errorThrown = false;
        try {
            lib.issueBook("loan-2", "r2", "INV-DUP");
        } catch (e) {
            errorThrown = true;
        }

        if (!errorThrown) throw new Error("Нельзя выдать уже выданный экземпляр книги");
    });

    console.log(`\nРезультаты тестов: Успешно: ${passed}, Ошибок: ${failed}`);
    if (failed > 0) process.exit(1);
}

runTests();
