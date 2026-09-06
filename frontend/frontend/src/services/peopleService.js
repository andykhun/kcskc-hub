import api from "./api";

export async function getPeople(page = 1, limit = 50, search = "", type = "All") {
  try {
    // 1. Pass the parameters to the backend
    const response = await api.get(`/people?page=${page}&limit=${limit}&search=${search}&type=${type}`);
    
    // 2. Cache the paginated response
    // We rename the key slightly so it doesn't conflict with your old flat-array cache
    localStorage.setItem("offline_people_paginated", JSON.stringify(response.data));
    
    // 3. Return the full object: { data: [...], total, page, totalPages }
    return response.data;
    
  } catch (error) {
    console.warn("Network unreachable. Loading people from offline cache.");
    const cachedData = localStorage.getItem("offline_people_paginated");
    
    // 4. If we have cache, return it. If not, return a safe empty pagination object
    // so the React UI doesn't crash trying to map over 'undefined'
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

export async function getPersonByQR(token) {
  const response = await api.get(`/people/qr/${token}`);
  return response.data;
}

export async function searchPeople(query) {
    const response = await api.get(`/people/search?q=${query}`);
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

// PERMANENTLY DELETE a person from the trash
export const hardDeletePerson = async (id) => {
    const response = await api.delete(`/people/trash/${id}`);
    return response.data;
};