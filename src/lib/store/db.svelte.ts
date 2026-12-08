const NAME = 'napkin';
const STORE = 'games';

export type Saved = { id: string; game: string; status: 'live' | 'done'; updated: number };

let opening: Promise<IDBDatabase> | undefined;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

let persisting = false;

/** A whole game in one put, so a crash can never leave half a move behind */
export async function save<T extends Saved>(record: T) {
  if (!persisting) {
    persisting = true;
    navigator.storage?.persist?.().catch(() => {});
  }
  await run('readwrite', (store) => store.put($state.snapshot(record)));
}

export const load = <T extends Saved>(id: string) =>
  run<T | undefined>('readonly', (store) => store.get(id));

export const remove = (id: string) => run('readwrite', (store) => store.delete(id));

export async function live<T extends Saved>() {
  const all = await run<T[]>('readonly', (store) => store.getAll());
  return all.filter((game) => game.status === 'live').sort((a, b) => b.updated - a.updated);
}
