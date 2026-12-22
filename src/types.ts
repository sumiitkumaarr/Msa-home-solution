import type { Timestamp } from "firebase/firestore";

export interface InvoiceItem {
  description: string;
  quantity: number;
  rate: number;
}

export interface Invoice {
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  items: InvoiceItem[];
  paid: number;
  total: number;
  due: number;
  createdAt: Timestamp;
  createdBy: string;
}
