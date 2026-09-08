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
  const response = await api.post("/documents", formData);
  return response.data;
}

export async function deleteDocument(id) {
  const response = await api.delete(`/documents/${id}`);
  return response.data;
}

export async function updateDocument(id, documentData) {
  const response = await api.put(`/documents/${id}`, documentData);
  return response.data;
}

export function downloadDocument(id) {
  window.open(`http://localhost:3000/documents/${id}/download`);
}

export function getPreviewUrl(id) {
  return `http://localhost:3000/documents/${id}/preview`;
}