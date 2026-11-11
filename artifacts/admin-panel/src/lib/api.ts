import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const DEFAULT_API_BASE_URL = 'https://northstate-blockchain-api.onrender.com';

function normalizeApiBaseUrl(value: string) {
  // Accept either the API origin or an origin accidentally configured with /api.
  return value.replace(/\/+$/, '').replace(/\/api$/i, '');
}

const apiBaseUrl = normalizeApiBaseUrl(configuredApiBaseUrl || DEFAULT_API_BASE_URL);

export function getAdminKey() {
  return localStorage.getItem('admin_key') ?? sessionStorage.getItem('admin_key');
}

export function setAdminKey(key: string) {
  localStorage.setItem('admin_key', key);
  sessionStorage.removeItem('admin_key');
}

export function clearAdminKey() {
  localStorage.removeItem('admin_key');
  sessionStorage.removeItem('admin_key');
  const base = import.meta.env.BASE_URL.replace(/\/$/, '') || '';
  window.location.href = `${base}/login`;
}

async function apiClient(endpoint: string, options: RequestInit = {}) {
  const key = getAdminKey();
  const headers = new Headers(options.headers);
  if (key) {
    headers.set('X-Admin-Key', key);
  }
  headers.set('Content-Type', 'application/json');

  let res: Response;
  const requestUrl = `${apiBaseUrl}/api/admin${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  try {
    res = await fetch(requestUrl, {
      ...options,
      headers,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Cannot reach the support API at ${apiBaseUrl}. Check the Render service and CORS settings, then retry. (${detail})`,
    );
  }

  if (res.status === 401) {
    throw new Error('Unauthorized');
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error || `API Error: ${res.statusText}`);
  }

  return res.json();
}

// Data Shapes
export interface AdminStats {
  totalUsers: number;
  pendingDeposits: number;
  pendingWithdrawals: number;
  pendingKyc: number;
  pendingInvestments: number;
  totalTransactions: number;
}

export interface MiningInvestment {
  id: string;
  clerkUserId: string;
  displayName: string;
  email: string;
  symbol: string;
  assetName: string;
  requestedAmount: number;
  approvedAmount: number | null;
  units: number | null;
  entryPrice: number;
  currentValue: number;
  gainLoss: number;
  status: 'pending' | 'active' | 'rejected';
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export function useAdminMiningInvestments() {
  return useQuery<MiningInvestment[]>({
    queryKey: ['admin', 'mining-investments'],
    queryFn: () => apiClient('/mining-investments'),
    refetchInterval: 5000,
  });
}

function useMiningInvestmentMutation(action: 'approve' | 'reject' | 'update') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: Record<string, unknown> }) =>
      apiClient(action === 'update' ? `/mining-investments/${id}` : `/mining-investments/${id}/${action}`, {
        method: action === 'update' ? 'PATCH' : 'POST',
        body: JSON.stringify(data ?? {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'mining-investments'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    },
  });
}

export function useApproveMiningInvestment() { return useMiningInvestmentMutation('approve'); }
export function useRejectMiningInvestment() { return useMiningInvestmentMutation('reject'); }
export function useUpdateMiningInvestment() { return useMiningInvestmentMutation('update'); }

export interface User {
  id: string;
  clerkUserId: string;
  displayName: string;
  email: string;
  verificationStatus: 'unverified' | 'pending' | 'verified';
  referralCode: string | null;
  totalHoldings: number;
  createdAt: string;
  accountStatus: 'active' | 'suspended' | 'frozen' | 'deleted';
  tradeOutcomeMode: 'auto' | 'always_win' | 'always_lose';
}

export interface Transaction {
  id: string;
  clerkUserId: string;
  displayName: string;
  email: string;
  type: 'deposit' | 'withdrawal' | 'send';
  asset: string;
  amount: number;
  destination: string | null;
  txHash: string | null;
  proofPath: string | null;
  status: 'pending' | 'completed' | 'failed';
  createdAt: string;
}

export interface KycSubmission {
  id: string;
  clerkUserId: string;
  displayName: string;
  email: string;
  fullName: string;
  country: string;
  city: string;
  occupation: string;
  ssn: string;
  documentType: string;
  documentImageBase64?: string;
  status: 'pending' | 'verified' | 'rejected';
  submittedAt: string;
}

// Hooks

export function useAdminStats() {
  return useQuery<AdminStats>({
    queryKey: ['admin', 'stats'],
    queryFn: () => apiClient('/stats'),
    refetchInterval: 10000, // Real-time feel
  });
}

export function useAdminUsers() {
  return useQuery<User[]>({
    queryKey: ['admin', 'users'],
    queryFn: () => apiClient('/users'),
    // Keep new signups visible without requiring an admin page reload.
    refetchInterval: 15000,
    staleTime: 5000,
    retry: 2,
    refetchOnWindowFocus: true,
  });
}

export interface UserDetail {
  id: string;
  clerkUserId: string;
  displayName: string;
  email: string;
  verificationStatus: string;
  totalHoldings: number;
  createdAt: string;
  tradeOutcomeMode: 'auto' | 'always_win' | 'always_lose';
  holdings: Array<{
    symbol: string; name: string; amount: number; value: number;
    allocation: number; change24h: number; color: string;
  }>;
  transactions: Array<{
    id: string; type: string; asset: string; amount: number; status: string; createdAt: string;
  }>;
  kyc: KycSubmission | null;
}

export function useAdminUserDetail(userId: string) {
  return useQuery<UserDetail>({
    queryKey: ['admin', 'users', userId],
    queryFn: () => apiClient(`/users/${userId}`),
    enabled: !!userId,
  });
}

export function useUpdateAdminUserStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, status }: {
      userId: string;
      status: 'active' | 'suspended' | 'frozen';
    }) => apiClient(`/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'users', variables.userId] });
    },
  });
}

export function useDeleteAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => apiClient(`/users/${userId}`, { method: 'DELETE' }),
    onSuccess: (_data, userId) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.removeQueries({ queryKey: ['admin', 'users', userId] });
    },
  });
}

export function useAdjustAdminUserBalance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, direction, amount, reason, asset }: {
      userId: string;
      direction: 'credit' | 'debit';
      amount: string;
      reason: string;
      asset?: string;
    }) => apiClient(`/users/${userId}/balance-adjustment`, {
      method: 'POST',
      body: JSON.stringify({ direction, amount, reason, asset: asset ?? 'USDT' }),
    }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'users', variables.userId] });
    },
  });
}

export function useSetUserTradingMode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, mode }: { userId: string; mode: 'auto' | 'always_win' | 'always_lose' }) =>
      apiClient(`/users/${userId}/trading-mode`, {
        method: 'PATCH',
        body: JSON.stringify({ mode }),
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'users', variables.userId] });
    },
  });
}

export function useCleanupDemoHoldings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient('/cleanup-demo-holdings', { method: 'POST' }) as Promise<{ removed: number }>,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}

export function useCleanupLegacyBalanceBase() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient('/cleanup-legacy-balance-base', { method: 'POST' }) as Promise<{ reset: number }>,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}

export function useAdminTransactions() {
  return useQuery<Transaction[]>({
    queryKey: ['admin', 'transactions'],
    queryFn: () => apiClient('/transactions'),
  });
}

export function useAdminKyc() {
  return useQuery<KycSubmission[]>({
    queryKey: ['admin', 'kyc'],
    queryFn: () => apiClient('/kyc'),
  });
}

// Trading
export interface AdminTrade {
  id: number;
  clerkUserId: string;
  displayName: string;
  email: string;
  asset: string;
  direction: 'long' | 'short';
  amount: number;
  timeframeSecs: number;
  status: 'active' | 'completed';
  result: 'win' | 'loss' | null;
  adminOverride: 'win' | 'loss' | null;
  entryPrice: number;
  exitPrice: number | null;
  payout: number | null;
  payoutRate: number;
  createdAt: string;
  expiresAt: string;
  settledAt: string | null;
}

export interface AdminTradingStats {
  totalTrades: number;
  activeTrades: number;
  wins: number;
  losses: number;
  totalVolume: number;
}

export function useAdminTrades() {
  return useQuery<AdminTrade[]>({
    queryKey: ['admin', 'trading', 'trades'],
    queryFn: () => apiClient('/trading/trades'),
    refetchInterval: 5000,
  });
}

export function useAdminTradingStats() {
  return useQuery<AdminTradingStats>({
    queryKey: ['admin', 'trading', 'stats'],
    queryFn: () => apiClient('/trading/stats'),
    refetchInterval: 5000,
  });
}

export function useSetTradeOutcome() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, outcome }: { id: number; outcome: 'win' | 'loss' }) =>
      apiClient(`/trading/trades/${id}/outcome`, { method: 'PATCH', body: JSON.stringify({ outcome }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'trading'] });
    },
  });
}

// Support chat
export function saveAdminPushSubscription(subscription: PushSubscriptionJSON) {
  return apiClient('/push/subscribe', {
    method: 'POST',
    body: JSON.stringify(subscription),
  });
}

export interface SupportMessage {
  id: number;
  threadId: number;
  senderRole: 'user' | 'admin';
  content: string;
  originalContent?: string;
  translated?: boolean;
  createdAt: string;
}

export interface SupportThreadItem {
  userId: string;
  displayName: string;
  email: string;
  threadId: number;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
}

export interface SupportThreadDetail {
  userId: string;
  displayName: string;
  email: string;
  threadId: number;
  targetLanguage: string;
  messages: SupportMessage[];
}

export function useAdminSupportThreads() {
  return useQuery<SupportThreadItem[]>({
    queryKey: ['admin', 'support'],
    queryFn: () => apiClient('/support').then((d: { threads: SupportThreadItem[] }) => d.threads),
    refetchInterval: 5000,
  });
}

export function useAdminSupportThread(userId: string, language = "my") {
  return useQuery<SupportThreadDetail>({
    queryKey: ['admin', 'support', userId, language],
    queryFn: () => apiClient(`/support/${encodeURIComponent(userId)}?language=${encodeURIComponent(language)}`),
    enabled: !!userId,
    refetchInterval: 3000,
  });
}

export function useAdminSupportSetLanguage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, targetLanguage }: { userId: string; targetLanguage: string }) =>
      apiClient(`/support/${encodeURIComponent(userId)}/language`, {
        method: 'PATCH',
        body: JSON.stringify({ targetLanguage }),
      }),
    onSuccess: (_data: unknown, variables: { userId: string; targetLanguage: string }) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'support'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'support', variables.userId] });
    },
  });
}

export function useAdminSupportReply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, content }: { userId: string; content: string }) =>
      apiClient(`/support/${userId}/reply`, { method: 'POST', body: JSON.stringify({ content }) }),
    onSuccess: (_data: unknown, variables: { userId: string; content: string }) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'support'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'support', variables.userId] });
    },
  });
}

export function useUpdateAdminSupportMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, messageId, content }: { userId: string; messageId: number; content: string }) =>
      apiClient(`/support/${encodeURIComponent(userId)}/messages/${messageId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content }),
      }),
    onSuccess: (_data: unknown, variables: { userId: string; messageId: number; content: string }) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'support'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'support', variables.userId] });
    },
  });
}

export function useDeleteAdminSupportMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, messageId }: { userId: string; messageId: number }) =>
      apiClient(`/support/${encodeURIComponent(userId)}/messages/${messageId}`, {
        method: 'DELETE',
      }),
    onSuccess: (_data: unknown, variables: { userId: string; messageId: number }) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'support'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'support', variables.userId] });
    },
  });
}

// Mutations

export function useApproveTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient(`/transactions/${id}/approve`, { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'transactions'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    },
  });
}

export function useRejectTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient(`/transactions/${id}/reject`, { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'transactions'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    },
  });
}

export function useApproveKyc() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient(`/kyc/${id}/approve`, { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'kyc'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    },
  });
}

export function useRejectKyc() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient(`/kyc/${id}/reject`, { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'kyc'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    },
  });
}
