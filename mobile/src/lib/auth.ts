import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, loadToken, saveToken, clearToken, type Me } from "./api";

export function useMe() {
  return useQuery<Me | null>({
    queryKey: ["me"],
    queryFn: async () => {
      const token = await loadToken();
      if (!token) return null;
      try {
        return await api.get<Me>("/auth/me");
      } catch {
        await clearToken();
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function useAuthActions() {
  const qc = useQueryClient();
  return {
    async signIn(token: string) {
      await saveToken(token);
      await qc.invalidateQueries();
    },
    async signOut() {
      await clearToken();
      qc.clear();
    },
  };
}
