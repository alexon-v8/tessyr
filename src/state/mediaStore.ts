const MEDIA_DB_NAME = 'tessyr_media_db';
const MEDIA_STORE_NAME = 'note_images';
const MEDIA_DB_VERSION = 1;

const memoryBlobFallback = new Map<string, Blob>();
const objectUrlCache = new Map<string, string>();

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
          db.createObjectStore(MEDIA_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function compressImageToJpeg(
  file: File | Blob,
  maxWidth = 800,
  quality = 0.7,
): Promise<Blob> {
  if (
    typeof document === 'undefined' ||
    typeof createImageBitmap !== 'function'
  ) {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, width, height);

    const compressed = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    });
    return compressed ?? file;
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

export async function saveNoteImage(file: File | Blob): Promise<string> {
  const compressed = await compressImageToJpeg(file);
  const id = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const db = await openMediaDb();
  if (!db) {
    memoryBlobFallback.set(id, compressed);
    return id;
  }

  return new Promise<string>((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      store.put(compressed, id);
      tx.oncomplete = () => resolve(id);
      tx.onerror = () => {
        memoryBlobFallback.set(id, compressed);
        resolve(id);
      };
    } catch {
      memoryBlobFallback.set(id, compressed);
      resolve(id);
    }
  });
}

async function readNoteImageBlob(imageId: string): Promise<Blob | null> {
  if (!imageId) return null;
  const fallback = memoryBlobFallback.get(imageId);
  if (fallback) return fallback;

  const db = await openMediaDb();
  if (!db) return null;

  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      const req = store.get(imageId);
      req.onsuccess = () => {
        const result = req.result;
        resolve(result instanceof Blob ? result : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  if (typeof FileReader === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export async function getNoteImageUrl(imageId: string): Promise<string | null> {
  const cached = objectUrlCache.get(imageId);
  if (cached) return cached;

  const blob = await readNoteImageBlob(imageId);
  if (!blob) return null;

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(imageId, url);
    return url;
  }

  return blobToDataUrl(blob);
}

export async function deleteNoteImage(imageId: string): Promise<void> {
  if (!imageId) return;

  const cachedUrl = objectUrlCache.get(imageId);
  if (cachedUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(cachedUrl);
    objectUrlCache.delete(imageId);
  }
  memoryBlobFallback.delete(imageId);

  const db = await openMediaDb();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      store.delete(imageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
