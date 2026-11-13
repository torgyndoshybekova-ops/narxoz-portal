export interface ReaderLimitPolicy {
    getMaxBooks(): number;
    getPolicyName(): string;
}

export class StandardReaderPolicy implements ReaderLimitPolicy {
    getMaxBooks(): number { return 3; }
    getPolicyName(): string { return 'Standard (до 3 книг)'; }
}

export class ExtendedReaderPolicy implements ReaderLimitPolicy {
    getMaxBooks(): number { return 5; }
    getPolicyName(): string { return 'Extended (до 5 книг)'; }
}

export class Reader {
    constructor(
        public readonly id: string,
        public readonly name: string,
        public policy: ReaderLimitPolicy
    ) {}
}

export class BookItem {
    constructor(
        public readonly inventoryNumber: string,
        public readonly titleId: string,
        public isIssued: boolean = false
    ) {}
}

export class Issuance {
    constructor(
        public readonly id: string,
        public readonly readerId: string,
        public readonly inventoryNumber: string,
        public readonly titleId: string,
        public isActive: boolean = true
    ) {}
}

export class QueueItem {
    constructor(public readonly reader: Reader) {}
}

export class LibraryService {
    private readers: Map<string, Reader> = new Map();
    private items: Map<string, BookItem> = new Map();
    private issuances: Map<string, Issuance> = new Map();
    private waitQueues: Map<string, QueueItem[]> = new Map();
    private autoSeq = 0; // несколько автовыдач в одну миллисекунду не перезапишут друг друга

    addReader(reader: Reader): void {
        this.readers.set(reader.id, reader);
    }

    addBookItem(item: BookItem): void {
        this.items.set(item.inventoryNumber, item);
        if (!this.waitQueues.has(item.titleId)) {
            this.waitQueues.set(item.titleId, []);
        }
    }

    getReaderActiveIssuancesForTitle(readerId: string, titleId: string): Issuance[] {
        const result: Issuance[] = [];
        for (const issuance of this.issuances.values()) {
            if (issuance.readerId === readerId && issuance.titleId === titleId && issuance.isActive) {
                result.push(issuance);
            }
        }
        return result;
    }

    getTotalActiveIssuances(readerId: string): number {
        let count = 0;
        for (const issuance of this.issuances.values()) {
            if (issuance.readerId === readerId && issuance.isActive) {
                count++;
            }
        }
        return count;
    }

    issueBook(issuanceId: string, readerId: string, inventoryNumber: string): void {
        const reader = this.readers.get(readerId);
        const item = this.items.get(inventoryNumber);

        if (!reader || !item) {
            throw new Error("Читатель или экземпляр книги не найден.");
        }

        if (item.isIssued) {
            throw new Error("Экземпляр уже выдан.");
        }

        const existingForTitle = this.getReaderActiveIssuancesForTitle(readerId, item.titleId);
        if (existingForTitle.length > 0) {
            throw new Error("У читателя уже есть активная выдача этого названия книги.");
        }

        const currentActiveCount = this.getTotalActiveIssuances(readerId);
        if (currentActiveCount >= reader.policy.getMaxBooks()) {
            throw new Error("Превышен лимит книг для данного читателя.");
        }

        item.isIssued = true;
        const issuance = new Issuance(issuanceId, readerId, inventoryNumber, item.titleId, true);
        this.issuances.set(issuanceId, issuance);
    }

    returnBook(issuanceId: string): string | null {
        const issuance = this.issuances.get(issuanceId);
        if (!issuance || !issuance.isActive) {
            throw new Error("Активная выдача не найдена.");
        }

        const item = this.items.get(issuance.inventoryNumber);
        if (!item) {
            throw new Error("Экземпляр не найден.");
        }

        issuance.isActive = false;
        item.isIssued = false;

        const queue = this.waitQueues.get(item.titleId) || [];
        if (queue.length === 0) {
            return null;
        }

        let servedReaderId: string | null = null;
        const newQueue: QueueItem[] = [];
        let served = false;

        for (const qItem of queue) {
            if (!served) {
                const activeCount = this.getTotalActiveIssuances(qItem.reader.id);
                const hasThisBook = this.getReaderActiveIssuancesForTitle(qItem.reader.id, item.titleId).length > 0;

                if (activeCount < qItem.reader.policy.getMaxBooks() && !hasThisBook) {
                    servedReaderId = qItem.reader.id;
                    served = true;
                    item.isIssued = true;
                    const autoIssuance = new Issuance(`auto-${Date.now()}-${++this.autoSeq}`, servedReaderId, item.inventoryNumber, item.titleId, true);
                    this.issuances.set(autoIssuance.id, autoIssuance);
                } else {
                    newQueue.push(qItem);
                }
            } else {
                newQueue.push(qItem);
            }
        }

        this.waitQueues.set(item.titleId, newQueue);
        return servedReaderId;
    }

    addToQueue(titleId: string, reader: Reader): void {
        const queue = this.waitQueues.get(titleId) || [];
        // один читатель — одно место в очереди
        if (queue.some((q) => q.reader.id === reader.id)) return;
        queue.push(new QueueItem(reader));
        this.waitQueues.set(titleId, queue);
    }

    getQueue(titleId: string): QueueItem[] {
        return this.waitQueues.get(titleId) || [];
    }
}
