import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  Timestamp,
  where,
  writeBatch,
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

export function subscribeInvoices(
  onInvoices: (invoices: (Invoice & { id: string })[]) => void,
  onError: (error: Error) => void,
) {
  const invoicesQuery = query(
    collection(db, "invoices"),
    orderBy("createdAt", "desc"),
  );
  return onSnapshot(invoicesQuery, (snapshot) => {
    onInvoices(snapshot.docs.map((invoiceDoc) => ({
      id: invoiceDoc.id,
      ...invoiceDoc.data(),
    })) as (Invoice & { id: string })[]);
  }, onError);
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

export async function updateInvoice(invoiceId: string, input: {
  customerName: string;
  customerPhone: string;
  items: InvoiceItem[];
}) {
  const invoiceRef = doc(db, "invoices", invoiceId);
  const total = calculateTotal(input.items);

  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(invoiceRef);
    if (!snapshot.exists()) throw new Error("This invoice no longer exists.");
    const current = snapshot.data() as Invoice;
    if (snapshot.data().deletionPending === true) {
      throw new Error("This invoice is being deleted and cannot be edited.");
    }
    if (total < current.paid) {
      throw new Error("Invoice total cannot be less than the amount already paid.");
    }

    const updated = {
      ...current,
      ...input,
      total,
      due: total - current.paid,
    };
    transaction.update(invoiceRef, {
      customerName: updated.customerName,
      customerPhone: updated.customerPhone,
      items: updated.items,
      total: updated.total,
      due: updated.due,
    });
    return { ...updated, id: invoiceId };
  });
}

export async function deleteInvoiceAndPayments(invoiceId: string) {
  const invoiceRef = doc(db, "invoices", invoiceId);
  const paymentsQuery = query(
    collection(db, "payments"),
    where("invoiceId", "==", invoiceId),
  );

  await runTransaction(db, async (transaction) => {
    const invoiceSnapshot = await transaction.get(invoiceRef);
    if (!invoiceSnapshot.exists()) throw new Error("This invoice has already been deleted.");
    transaction.update(invoiceRef, { deletionPending: true });
  });

  const paymentSnapshot = await getDocs(paymentsQuery);
  const payments = paymentSnapshot.docs;
  const batchSize = 450;

  if (payments.length === 0) {
    const batch = writeBatch(db);
    batch.delete(invoiceRef);
    await batch.commit();
    return;
  }

  for (let offset = 0; offset < payments.length; offset += batchSize) {
    const batch = writeBatch(db);
    const chunk = payments.slice(offset, offset + batchSize);
    chunk.forEach((payment) => batch.delete(payment.ref));
    if (offset + chunk.length === payments.length) batch.delete(invoiceRef);
    await batch.commit();
  }
}
