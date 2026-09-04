import api from "./api";

export async function getPeople() {
  try {
    const response = await api.get("/people");
    localStorage.setItem("offline_people", JSON.stringify(response.data));
    return response.data;
    
  } catch (error) {
    console.warn("Network unreachable. Loading people from offline cache.");
    const cachedData = localStorage.getItem("offline_people");
    
    return cachedData ? JSON.parse(cachedData) : [];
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