// File location: frontend/src/services/offlineStorage.js
import { openDB } from 'idb';

const dbPromise = openDB('qr-scanner-db', 1, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('sync-queue')) {
      db.createObjectStore('sync-queue', { keyPath: 'id', autoIncrement: true });
    }
  },
});

export async function addScanToQueue(token, eventId) {
  const db = await dbPromise;
  await db.put('sync-queue', { 
    token, 
    eventId, 
    scannedAt: new Date().toISOString() 
  });
}

export async function getQueue() {
  const db = await dbPromise;
  return db.getAll('sync-queue');
}

export async function clearQueue(idsToDelete) {
  const db = await dbPromise;
  const tx = db.transaction('sync-queue', 'readwrite');
  idsToDelete.forEach(id => tx.store.delete(id));
  await tx.done;
}

// In offlineStorage.js (or directly in Attendance.js if you prefer)
export async function getQueueCount() {
  const db = await dbPromise;
  const count = await db.count('sync-queue');
  return count;
}