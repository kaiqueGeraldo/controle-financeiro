import { apiRequest } from "./api";

export interface CreditCard {
  archived?: boolean;
  id: string;
  name: string;
  last4Digits: string;
  limit: number;
  closingDay: number;
  dueDay: number;
  color: string;
  brand: "MASTERCARD" | "VISA";
  currentInvoiceValue: number;
  committedLimit?: number | null;
  availableLimit?: number | null;
  creditBalance?: number;
}

export interface CreateCardDTO {
  name: string;
  limit: number;
  closingDay: number;
  dueDay: number;
  color: string;
  brand: string;
  last4Digits: string;
}

export interface UpdateCardDTO {
  name?: string;
  limit?: number;
  closingDay?: number;
  dueDay?: number;
  color?: string;
}

export interface CreateCardTransactionDTO {
  description: string;
  amount: number;
  date: string;
  time?: string | null;
  categoryId: string;
  cardId: string;
  totalInstallments: number;
}

export interface PayInvoiceDTO {
  operationId?: string;
  accountId: string;
  amount: number;
  date: string;
  time?: string | null;
  month: number;
  year: number;
  description?: string;
  isPrepayment: boolean;
}

export interface CardInvoiceTransaction {
  id: string;
  description: string;
  amount: number;
  date: string;
  categoryId?: string | null;
  categoryName?: string;
  categoryColor?: string;
  time?: string | null;
  timeOrigin?: "USER_INPUT" | "NOT_PROVIDED" | "UNKNOWN";
  recordedAt?: string | null;
  legacyCreatedAtRaw?: string | null;
}

export interface CardInvoiceDetails {
  id: string;
  month: number;
  year: number;
  status: "OPEN" | "CLOSED" | "PAID" | "ROLLED";
  totalAmount: number;
  payableAmount?: number;
  carriedAmount?: number;
  dueDate?: string | null;
  closingDate?: string | null;
  transactions: CardInvoiceTransaction[];
  payments?: { id: string; accountId: string; amount: number; date: string; prepayment: boolean }[];
}

export const cardService = {
  paymentReceipt: (cardId:string,operationId:string,signal?:AbortSignal) => apiRequest<{id:string;operationId:string;amount:number}>(`/cards/${cardId}/payments/${operationId}`,{method:"GET",signal}),
  getAll: async (signal?: AbortSignal) => {
    return apiRequest<CreditCard[]>("/cards", { method: "GET", signal });
  },
  create: async (data: CreateCardDTO) => {
    return apiRequest<CreditCard>("/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  },
  createTransaction: async (data: CreateCardTransactionDTO) => {
    return apiRequest("/cards/transaction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  },
  update: async (id: string, data: UpdateCardDTO) => {
    return apiRequest<CreditCard>(`/cards/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  },
  setArchived: (id: string, archived: boolean) =>
    apiRequest<void>(`/cards/${id}/archive`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived }),
    }),
  delete: async (id: string) => {
    return apiRequest(`/cards/${id}`, { method: "DELETE" });
  },
  getInvoiceDetails: async (
    cardId: string,
    month: number,
    year: number,
    signal?: AbortSignal,
  ) => {
    const response = await apiRequest<CardInvoiceDetails>(
      `/cards/${cardId}/invoice?month=${month}&year=${year}`,
      { method: "GET", signal },
    );
    const invoice = response.data;
    if (!Number.isFinite(invoice?.totalAmount) || !Number.isFinite(invoice?.payableAmount)) {
      throw new Error("Fatura incompleta. Atualize os dados.");
    }
    return response;
  },
  payInvoice: async (cardId: string, data: PayInvoiceDTO) => {
    return apiRequest(`/cards/${cardId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  },
  updateTransaction: async (
    id: string,
    data: { description?: string; categoryId?: string },
  ) => {
    return apiRequest(`/cards/transaction/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  },
  deleteTransaction: async (id: string) => {
    return apiRequest(`/cards/transaction/${id}`, { method: "DELETE" });
  },
  reorder: async (orderedIds: string[]) => {
    return apiRequest("/cards/reorder", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderedIds),
    });
  },
};
