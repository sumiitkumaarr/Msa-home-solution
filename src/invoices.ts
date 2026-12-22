import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  Timestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import type { Invoice, InvoiceItem } from "./types";

export function calculateTotal(items: InvoiceItem[]) {
  return items.reduce(
    (total, item) => total + item.quantity * item.rate,
    0,
  );
}

export async function listInvoices() {
  const invoicesQuery = query(
    collection(db, "invoices"),
    orderBy("createdAt", "desc"),
  );
  const snapshot = await getDocs(invoicesQuery);

  return snapshot.docs.map((invoiceDoc) => ({
    id: invoiceDoc.id,
    ...invoiceDoc.data(),
  })) as (Invoice & { id: string })[];
}

export async function saveInvoice(input: {
  customerName: string;
  customerPhone: string;
  items: InvoiceItem[];
  paid: number;
  createdBy: string;
}) {
  const counterRef = doc(db, "counters", "invoice");
  const invoiceRef = doc(collection(db, "invoices"));
  const total = calculateTotal(input.items);
  const now = Timestamp.now();

  const invoice = await runTransaction(db, async (transaction) => {
    const counter = await transaction.get(counterRef);
    const nextNumber = (counter.exists() ? counter.data().value : 0) + 1;
    const invoiceNumber = String(nextNumber).padStart(5, "0");
    const due = Math.max(0, total - input.paid);
    const data: Invoice = {
      ...input,
      invoiceNumber,
      total,
      due,
      createdAt: now,
    };

    transaction.set(counterRef, { value: nextNumber });
    transaction.set(invoiceRef, data);
    return { ...data, id: invoiceRef.id };
  });

  return invoice;
}
