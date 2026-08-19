import api from "./api";

export async function getDocuments(search = "", category = "", person_id = "") {
  const response = await api.get("/documents", {
    params: {
      search,
      category,
      person_id,
    },
  });

  return response.data;
}

export async function uploadDocument(formData) {
  // Let Axios handle the headers automatically!
  const response = await api.post("/documents", formData);

  return response.data;
}

export async function deleteDocument(id) {
  const response = await api.delete(`/documents/${id}`);
  return response.data;
}

// <-- NEW: Added updateDocument using your api instance -->
export async function updateDocument(id, documentData) {
  const response = await api.put(`/documents/${id}`, documentData);
  return response.data;
}

export function downloadDocument(id) {
  window.open(`http://localhost:3000/documents/${id}/download`);
}

// Returns a URL that serves the file inline (not as a forced download), for
// embedding in an <img> or <iframe> preview.
export function getPreviewUrl(id) {
  return `http://localhost:3000/documents/${id}/preview`;
}