import { getQueue, clearQueue } from './offlineStorage';
import api from './api'; // Your standard Axios setup

export async function syncOfflineScans() {
  if (!navigator.onLine) return;

  const queue = await getQueue();
  if (queue.length === 0) return;

  console.log(`Syncing ${queue.length} offline scans...`);
  const successfulIds = [];

  for (const scan of queue) {
    try {
      // Hit your standard attendance route
      await api.post('/attendance/scan', {
        qr_token: scan.token,
        event_id: scan.eventId,
        check_in_time: scan.scannedAt
      });
      successfulIds.push(scan.id);
    } catch (error) {
      console.error("Sync failed for token:", scan.token, error);
      // If it's a 400 (duplicate/invalid), you might want to delete it anyway.
      // If it's a 500/network error, leave it in IndexedDB for the next retry.
    }
  }

  if (successfulIds.length > 0) {
    await clearQueue(successfulIds);
  }
}