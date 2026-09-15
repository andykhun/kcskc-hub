import api from "./api";

export async function getMyAccount() {
  const response = await api.get("/account/me");
  return response.data;
}

export async function updateMyAccount(username, email) {
  const response = await api.put("/account/me", { username, email });
  return response.data;
}

export async function changeMyPassword(currentPassword, newPassword) {
  const response = await api.patch("/account/me/password", { currentPassword, newPassword });
  return response.data;
}

export async function generateMy2FA() {
  const response = await api.post("/2fa/generate");
  return response.data;
}

export async function verifyMy2FASetup(token) {
  const response = await api.post("/2fa/verify-setup", { token });
  return response.data;
}

export async function disableMy2FA() {
  const response = await api.delete("/account/me/2fa");
  return response.data;
}