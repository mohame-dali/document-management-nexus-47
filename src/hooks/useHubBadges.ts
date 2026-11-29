import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/apiService';
import { getUnreadCount } from '@/services/messageService';
import { useAuth } from '@/contexts/AuthContext';

export interface HubBadgesResult {
  unreadMessages: number;
  pendingDeclarations: number;
  pendingIncoming: number;
  refetch: () => Promise<void>;
  refetchBadges: () => Promise<void>;
}

/**
 * Hook centralisé pour récupérer tous les compteurs de badges.
 * Utilisé par les hubs pour afficher les badges sur les onglets.
 *
 * ⚠️ Utilise staleTime élevé pour éviter les appels API excessifs.
 * ⚠️ Ne casse pas si un endpoint n'existe pas (retourne 0 silencieusement).
 */
export const useHubBadges = (): HubBadgesResult => {
  const { currentUser } = useAuth();
  const isRHRole = ['Admin', 'Director', 'AdminDepartment'].includes(currentUser?.role || '');

  // Compteur messages non lus (endpoint existant)
  const { data: unreadData, refetch: refetchUnread } = useQuery({
    queryKey: ['unread-messages-count'],
    queryFn: getUnreadCount,
    enabled: Boolean(currentUser),
    staleTime: 60 * 1000, // 1 min
    refetchInterval: 2 * 60 * 1000, // 2 min
    retry: false,
  });

  // Compteur déclarations en attente (si endpoint existe - réservé aux rôles RH)
  const { data: pendingDeclarations, refetch: refetchPendingDeclarations } = useQuery({
    queryKey: ['hub-badge-pending-declarations'],
    queryFn: async () => {
      try {
        const response = await api.get('/attendance/declarations/pending/count');
        return response.data?.data?.count || response.data?.count || 0;
      } catch {
        return 0;
      }
    },
    enabled: isRHRole, // ✅ Ne s'exécute que pour les rôles RH
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
    retry: false,
  });

  // Compteur courriers entrants en attente (si endpoint existe)
  const { data: pendingIncoming, refetch: refetchPendingIncoming } = useQuery({
    queryKey: ['hub-badge-pending-incoming'],
    queryFn: async () => {
      try {
        const response = await api.get('/incoming-documents/pending/count');
        return response.data?.data?.count || response.data?.count || 0;
      } catch {
        return 0;
      }
    },
    enabled: Boolean(currentUser),
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
    retry: false,
  });

  const refetchBadges = useCallback(async () => {
    try {
      await Promise.allSettled([
        refetchUnread(),
        isRHRole ? refetchPendingDeclarations() : Promise.resolve(),
        refetchPendingIncoming(),
      ]);
    } catch {
      // Non-blocking badge refresh
    }
  }, [refetchUnread, refetchPendingDeclarations, refetchPendingIncoming, isRHRole]);

  return {
    unreadMessages: unreadData?.count || 0,
    pendingDeclarations: pendingDeclarations || 0,
    pendingIncoming: pendingIncoming || 0,
    refetch: refetchBadges,
    refetchBadges,
  };
};

export default useHubBadges;
