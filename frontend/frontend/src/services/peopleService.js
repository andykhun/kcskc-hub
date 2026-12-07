import api from "./api";

export async function getPeople(page = 1, limit = 50, search = "", type = "All") {
  try {
    const response = await api.get(`/people?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}&type=${encodeURIComponent(type)}`);

    localStorage.setItem("offline_people_paginated", JSON.stringify(response.data));

    return response.data;

  } catch (error) {
    console.warn("Network unreachable. Loading people from offline cache.");
    const cachedData = localStorage.getItem("offline_people_paginated");

    return cachedData ? JSON.parse(cachedData) : {
      data: [],
      total: 0,
      page: 1,
      totalPages: 1
    };
  }
}

export async function createPerson(person) {
  const response = await api.post("/people", person);
  return response.data;
}

export async function updatePerson(id, person) {
  const response = await api.put(`/people/${id}`, person);
  return response.data;
}

export async function deletePerson(id) {
  const response = await api.delete(`/people/${id}`);
  return response.data;
}

// One person by ID (uses GET /people/:id)
export async function getPerson(id) {
  const response = await api.get(`/people/${id}`);
  return response.data;
}

export async function getPersonByQR(token) {
  const response = await api.get(`/people/qr/${token}`);
  return response.data;
}

export async function searchPeople(query) {
    const response = await api.get(`/people/search?q=${encodeURIComponent(query)}`);
    return response.data;
}

export const bulkImportPeople = async (peopleList) => {
    const response = await api.post("/people/bulk", { peopleList });
    return response.data;
};

export const bulkDeletePeople = async (ids) => {
    const response = await api.post("/people/bulk-delete", { ids });
    return response.data;
};

export const getDeletedPeople = async () => {
    const response = await api.get("/people/trash");
    return response.data;
};

export const restorePerson = async (id) => {
    const response = await api.put(`/people/restore/${id}`);
    return response.data;
};

export const hardDeletePerson = async (id) => {
    const response = await api.delete(`/people/trash/${id}`);
    return response.data;
};

export const bulkRestorePeople = async (personIds) => {
  const response = await api.post("/people/bulk-restore", { personIds });
  return response.data;
};

export const bulkHardDeletePeople = async (personIds) => {
  const response = await api.post("/people/bulk-hard-delete", { personIds });
  return response.data;
};