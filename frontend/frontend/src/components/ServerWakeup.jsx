export default function ServerWakeup() {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white p-6 rounded-lg text-center max-w-sm">
        <div className="animate-spin h-10 w-10 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
        <h3 className="text-lg font-bold mb-2">Waking up the system...</h3>
        <p className="text-gray-600 text-sm">
          The server sleeps when inactive. This initial connection can take up to 60 seconds.
        </p>
      </div>
    </div>
  );
}