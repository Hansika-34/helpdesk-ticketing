import { setActivePinia } from "pinia";
import pinia from "@/pinia";
import { useAuthStore } from "@/stores/auth";
import { useUserStore } from "@/stores/user";

// Ensure Pinia is active for all utility / router usage
setActivePinia(pinia);

export function getAuthStore() {
  return useAuthStore();
}

export function getUserStore() {
  return useUserStore();
}