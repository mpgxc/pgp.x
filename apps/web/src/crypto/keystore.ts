/**
 * Armazena identidades neste navegador via IndexedDB.
 *
 * Só guardamos a chave privada já criptografada com a senha do usuário (armor
 * OpenPGP). A chave desbloqueada vive apenas em memória, durante a operação.
 */
export interface StoredIdentity {
  nickname: string;
  fingerprint: string;
  armoredPrivateKey: string;
  armoredPublicKey: string;
  savedAt: string;
}

const DB_NAME = 'opensocial';
const STORE = 'identities';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'nickname' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export const keystore = {
  get: (nickname: string) => run<StoredIdentity | undefined>('readonly', (s) => s.get(nickname)),
  list: () => run<StoredIdentity[]>('readonly', (s) => s.getAll()),
  async save(identity: StoredIdentity) {
    await run('readwrite', (s) => s.put(identity));
    // Pede ao navegador para não descartar este armazenamento sob pressão de espaço.
    await navigator.storage?.persist?.().catch(() => false);
  },
  remove: (nickname: string) => run('readwrite', (s) => s.delete(nickname)),
};
