import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc,
  Timestamp,
  type Transaction,
  type Unsubscribe,
  updateDoc,
  type DocumentData,
} from "firebase/firestore";
import { db } from "./firebase";

export interface Product {
  id: string;
  name: string;
  code: string;
  category: string;
  mrp: number;
  purchasePrice: number;
  sellingPrice: number;
  hsn: string;
  gstRate: number;
  onHand: number;
  reserved: number;
  lowStockAt: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

function validatedQuantities(items: StockLine[], quantities: number[], label: string) {
  if (quantities.length > items.length && quantities.slice(items.length).some((quantity) => quantity !== 0)) {
    throw new Error(`${label} quantity does not match the document lines.`);
  }
  return items.map((_, index) => {
    const quantity = quantities[index] ?? 0;
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new Error(`${label} quantities must be non-negative whole numbers.`);
    }
    return quantity;
  });
}
export interface BusinessContact {
  id: string;
  kind: "electrician" | "counter";
  name: string;
  ownerName: string;
  phone: string;
  alternatePhone: string;
  address: string;
  area: string;
  pinCode: string;
  shopName: string;
  gstin: string;
  preferredCounterId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StockLine {
  productId: string;
  productName: string;
  productCode: string;
  quantity: number;
  dispatched: number;
  received: number;
  rate: number;
  gstRate: number;
}

export interface DistributorOrder {
  id: string;
  orderNumber: string;
  electricianId: string;
  electricianName: string;
  counterId: string;
  counterName: string;
  items: StockLine[];
  discount: number;
  subtotal: number;
  gst: number;
  total: number;
  status: "draft" | "confirmed" | "partially-dispatched" | "dispatched" | "cancelled";
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
}

export interface CompanyPurchase {
  id: string;
  invoiceNumber: string;
  purchaseDate: string;
  items: StockLine[];
  total: number;
  status: "open" | "partially-received" | "received";
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  method: "cash" | "upi" | "bank-transfer" | "cheque";
  reference: string;
  createdAt: Timestamp;
  createdBy: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  kind: "opening" | "company-receipt" | "order-dispatch" | "order-return" | "purchase-return" | "adjustment";
  quantity: number;
  reference: string;
  createdAt: Timestamp;
  createdBy: string;
}

export interface DistributorData {
  products: Product[];
  contacts: BusinessContact[];
  orders: DistributorOrder[];
  purchases: CompanyPurchase[];
  movements: StockMovement[];
  payments: PaymentRecord[];
}

const productsCollection = collection(db, "products");
const contactsCollection = collection(db, "businessContacts");
const ordersCollection = collection(db, "distributorOrders");
const purchasesCollection = collection(db, "companyPurchases");
const movementsCollection = collection(db, "stockMovements");
const paymentsCollection = collection(db, "payments");

function mapDocuments<T>(snapshot: { docs: Array<{ id: string; data(): DocumentData }> }) {
  return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as T);
}

export async function listProducts() {
  return mapDocuments<Product>(await getDocs(productsCollection));
}

export async function listContacts(kind?: BusinessContact["kind"]) {
  const rows = mapDocuments<BusinessContact>(await getDocs(contactsCollection));
  return kind ? rows.filter((row) => row.kind === kind) : rows;
}

export async function listOrders() {
  return mapDocuments<DistributorOrder>(await getDocs(ordersCollection));
}

export async function listPurchases() {
  return mapDocuments<CompanyPurchase>(await getDocs(purchasesCollection));
}

export async function listStockMovements() {
  return mapDocuments<StockMovement>(await getDocs(movementsCollection));
}

export async function listPayments() {
  return mapDocuments<PaymentRecord>(await getDocs(paymentsCollection));
}

export function subscribeToDistributorData(
  onData: (data: DistributorData) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const pending = new Set(["products", "contacts", "orders", "purchases", "movements", "payments"]);
  const data: Partial<DistributorData> = {};
  const emit = <K extends keyof DistributorData>(key: K, value: DistributorData[K]) => {
    data[key] = value;
    pending.delete(key);
    if (pending.size === 0) onData(data as DistributorData);
  };
  const fail = (error: Error) => onError(error);
  const unsubscribers = [
    onSnapshot(productsCollection, (snapshot) => emit("products", mapDocuments<Product>(snapshot)), fail),
    onSnapshot(contactsCollection, (snapshot) => emit("contacts", mapDocuments<BusinessContact>(snapshot)), fail),
    onSnapshot(ordersCollection, (snapshot) => emit("orders", mapDocuments<DistributorOrder>(snapshot)), fail),
    onSnapshot(purchasesCollection, (snapshot) => emit("purchases", mapDocuments<CompanyPurchase>(snapshot)), fail),
    onSnapshot(movementsCollection, (snapshot) => emit("movements", mapDocuments<StockMovement>(snapshot)), fail),
    onSnapshot(paymentsCollection, (snapshot) => emit("payments", mapDocuments<PaymentRecord>(snapshot)), fail),
  ];
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

export async function saveProduct(input: Omit<Product, "id" | "onHand" | "reserved" | "createdAt" | "updatedAt"> & { id?: string; openingStock?: number; updatedBy: string }) {
  const numericFields = [input.mrp, input.purchasePrice, input.sellingPrice, input.gstRate, input.lowStockAt];
  if (!input.name.trim() || !input.code.trim() || numericFields.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error("Enter a product name, SKU, and non-negative numeric values.");
  }
  if (!input.id && (!Number.isInteger(input.openingStock ?? 0) || (input.openingStock ?? 0) < 0)) {
    throw new Error("Opening stock must be a non-negative whole number.");
  }
  const now = Timestamp.now();
  const productRef = input.id ? doc(productsCollection, input.id) : doc(productsCollection);
  if (input.id) {
    const { id: _id, openingStock: _opening, updatedBy: _updatedBy, ...fields } = input;
    await updateDoc(productRef, { ...fields, updatedAt: now });
    return productRef.id;
  }

  const openingStock = Math.max(0, input.openingStock ?? 0);
  const { id: _id, openingStock: _opening, updatedBy, ...fields } = input;
  await runTransaction(db, async (transaction) => {
    transaction.set(productRef, {
      ...fields,
      onHand: openingStock,
      reserved: 0,
      createdAt: now,
      updatedAt: now,
    });
    if (openingStock > 0) {
      const movementRef = doc(movementsCollection);
      transaction.set(movementRef, {
        productId: productRef.id,
        productName: input.name,
        kind: "opening",
        quantity: openingStock,
        reference: "Opening stock",
        createdAt: now,
        createdBy: updatedBy,
      });
    }
  });
  return productRef.id;
}

export async function saveContact(input: Omit<BusinessContact, "id" | "createdAt" | "updatedAt"> & { id?: string }) {
  if (!input.name.trim() || !input.phone.trim()) {
    throw new Error("Contact name and mobile number are required.");
  }
  const now = Timestamp.now();
  const contactRef = input.id ? doc(contactsCollection, input.id) : doc(contactsCollection);
  const { id: _id, ...fields } = input;
  if (input.id) {
    await updateDoc(contactRef, { ...fields, updatedAt: now });
  } else {
    await setDoc(contactRef, { ...fields, createdAt: now, updatedAt: now });
  }
  return contactRef.id;
}

async function nextSequence(transaction: Transaction, key: string) {
  const ref = doc(db, "counters", key);
  const snapshot = await transaction.get(ref);
  const value = (snapshot.exists() ? Number(snapshot.data().value) : 0) + 1;
  transaction.set(ref, { value });
  return String(value).padStart(5, "0");
}

export async function createOrder(input: Omit<DistributorOrder, "id" | "orderNumber" | "status" | "createdAt" | "updatedAt">) {
  if (input.items.length === 0) throw new Error("Add at least one product to the order.");
  const orderRef = doc(ordersCollection);
  const now = Timestamp.now();
  let orderNumber = "";
  await runTransaction(db, async (transaction) => {
    orderNumber = await nextSequence(transaction, "distributor-order");
    transaction.set(orderRef, {
      ...input,
      orderNumber,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
  });
  return orderRef.id;
}

export async function updateDraftOrder(
  orderId: string,
  input: Omit<DistributorOrder, "id" | "orderNumber" | "status" | "createdAt" | "updatedAt">,
) {
  const orderRef = doc(ordersCollection, orderId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(orderRef);
    if (!snapshot.exists()) throw new Error("Order not found.");
    if ((snapshot.data() as DistributorOrder).status !== "draft") {
      throw new Error("Only draft orders can be edited.");
    }
    transaction.update(orderRef, { ...input, updatedAt: Timestamp.now() });
  });
}
export async function confirmOrder(orderId: string, userEmail: string) {
  const orderRef = doc(ordersCollection, orderId);
  await runTransaction(db, async (transaction) => {
    const orderSnapshot = await transaction.get(orderRef);
    if (!orderSnapshot.exists()) throw new Error("Order not found.");
    const order = orderSnapshot.data() as DistributorOrder;
    if (order.status !== "draft") throw new Error("Only draft orders can be confirmed.");
    const requiredByProduct = new Map<string, number>();
    for (const item of order.items) {
      requiredByProduct.set(item.productId, (requiredByProduct.get(item.productId) ?? 0) + item.quantity);
    }
    const refs = [...new Set(order.items.map((item) => doc(productsCollection, item.productId)))];
    const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
    const byId = new Map(refs.map((ref, index) => [ref.id, snapshots[index]]));
    for (const [productId, quantity] of requiredByProduct) {
      const item = order.items.find((line) => line.productId === productId)!;
      const snapshot = byId.get(productId);
      if (!snapshot?.exists()) throw new Error(`Product "${item.productName}" no longer exists.`);
      const product = snapshot.data() as Product;
      if (product.onHand - product.reserved < quantity) {
        throw new Error(`Not enough available stock for ${item.productName}.`);
      }
    }
    const now = Timestamp.now();
    for (const [productId, quantity] of requiredByProduct) {
      const snapshot = byId.get(productId)!;
      const product = snapshot.data() as Product;
      transaction.update(doc(productsCollection, productId), {
        reserved: product.reserved + quantity,
        updatedAt: now,
      });
    }
    transaction.update(orderRef, { status: "confirmed", updatedAt: now, confirmedBy: userEmail });
  });
}

export async function dispatchOrder(orderId: string, quantities: number[], userEmail: string) {
  const orderRef = doc(ordersCollection, orderId);
  await runTransaction(db, async (transaction) => {
    const orderSnapshot = await transaction.get(orderRef);
    if (!orderSnapshot.exists()) throw new Error("Order not found.");
    const order = orderSnapshot.data() as DistributorOrder;
    if (!["confirmed", "partially-dispatched"].includes(order.status)) {
      throw new Error("Only confirmed orders can be dispatched.");
    }
    const dispatches = validatedQuantities(order.items, quantities, "Dispatch");
    const dispatchedByProduct = new Map<string, number>();
    order.items.forEach((item, index) => {
      dispatchedByProduct.set(item.productId, (dispatchedByProduct.get(item.productId) ?? 0) + dispatches[index]);
    });
    const refs = [...new Set(order.items.map((item) => doc(productsCollection, item.productId)))];
    const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
    const byId = new Map(refs.map((ref, index) => [ref.id, snapshots[index]]));
    for (let index = 0; index < order.items.length; index += 1) {
      const item = order.items[index];
      const dispatchQuantity = dispatches[index];
      if (dispatchQuantity > item.quantity - item.dispatched) {
        throw new Error(`Dispatch quantity exceeds the remaining order for ${item.productName}.`);
      }
      if (!byId.get(item.productId)?.exists()) throw new Error(`Product "${item.productName}" no longer exists.`);
    }
    for (const [productId, quantity] of dispatchedByProduct) {
      const item = order.items.find((line) => line.productId === productId)!;
      const product = byId.get(productId)!.data() as Product;
      if (quantity > product.reserved || quantity > product.onHand) {
        throw new Error(`Stock reservation is inconsistent for ${item.productName}.`);
      }
    }
    if (!dispatches.some((quantity) => quantity > 0)) throw new Error("Enter at least one dispatch quantity.");
    const now = Timestamp.now();
    const updatedItems = order.items.map((item, index) => ({ ...item, dispatched: item.dispatched + dispatches[index] }));
    for (const [productId, quantity] of dispatchedByProduct) {
      if (!quantity) continue;
      const product = byId.get(productId)!.data() as Product;
      const item = order.items.find((line) => line.productId === productId)!;
      transaction.update(doc(productsCollection, productId), {
        onHand: product.onHand - quantity,
        reserved: product.reserved - quantity,
        updatedAt: now,
      });
      transaction.set(doc(movementsCollection), {
        productId,
        productName: item.productName,
        kind: "order-dispatch",
        quantity: -quantity,
        reference: order.orderNumber,
        createdAt: now,
        createdBy: userEmail,
      });
    }
    const complete = updatedItems.every((item) => item.dispatched >= item.quantity);
    transaction.update(orderRef, {
      items: updatedItems,
      status: complete ? "dispatched" : "partially-dispatched",
      updatedAt: now,
      dispatchedBy: userEmail,
    });
  });
}

export async function cancelOrder(orderId: string, userEmail: string) {
  const orderRef = doc(ordersCollection, orderId);
  await runTransaction(db, async (transaction) => {
    const orderSnapshot = await transaction.get(orderRef);
    if (!orderSnapshot.exists()) throw new Error("Order not found.");
    const order = orderSnapshot.data() as DistributorOrder;
    if (order.status === "cancelled" || order.status === "dispatched") {
      throw new Error("This order cannot be cancelled.");
    }
    const reservedByStatus = order.status === "draft";
    const outstandingByProduct = new Map<string, number>();
    for (const item of order.items) {
      outstandingByProduct.set(item.productId, (outstandingByProduct.get(item.productId) ?? 0) + (reservedByStatus ? 0 : item.quantity - item.dispatched));
    }
    const refs = [...new Set(order.items.map((item) => doc(productsCollection, item.productId)))];
    const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
    const byId = new Map(refs.map((ref, index) => [ref.id, snapshots[index]]));
    for (const [productId, outstanding] of outstandingByProduct) {
      const item = order.items.find((line) => line.productId === productId)!;
      const snapshot = byId.get(productId);
      if (!snapshot?.exists()) throw new Error(`Product "${item.productName}" no longer exists.`);
      if ((snapshot.data() as Product).reserved < outstanding) {
        throw new Error(`Stock reservation is inconsistent for ${item.productName}.`);
      }
    }
    const now = Timestamp.now();
    if (!reservedByStatus) {
      for (const [productId, outstanding] of outstandingByProduct) {
        if (!outstanding) continue;
        const product = byId.get(productId)!.data() as Product;
        transaction.update(doc(productsCollection, productId), {
          reserved: product.reserved - outstanding,
          updatedAt: now,
        });
      }
    }
    transaction.update(orderRef, { status: "cancelled", updatedAt: now, cancelledBy: userEmail });
  });
}

export async function createCompanyPurchase(input: Omit<CompanyPurchase, "id" | "status" | "createdAt" | "updatedAt">) {
  if (!input.invoiceNumber.trim() || input.items.length === 0) {
    throw new Error("Company invoice number and at least one product are required.");
  }
  const now = Timestamp.now();
  const result = await addDoc(purchasesCollection, {
    ...input,
    status: "open",
    createdAt: now,
    updatedAt: now,
  });
  return result.id;
}

export async function receivePurchase(purchaseId: string, quantities: number[], userEmail: string) {
  const purchaseRef = doc(purchasesCollection, purchaseId);
  await runTransaction(db, async (transaction) => {
    const purchaseSnapshot = await transaction.get(purchaseRef);
    if (!purchaseSnapshot.exists()) throw new Error("Purchase not found.");
    const purchase = purchaseSnapshot.data() as CompanyPurchase;
    if (purchase.status === "received") throw new Error("This purchase is already fully received.");
    const receipts = validatedQuantities(purchase.items, quantities, "Received");
    const receivedByProduct = new Map<string, number>();
    purchase.items.forEach((item, index) => {
      receivedByProduct.set(item.productId, (receivedByProduct.get(item.productId) ?? 0) + receipts[index]);
    });
    const refs = [...new Set(purchase.items.map((item) => doc(productsCollection, item.productId)))];
    const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
    const byId = new Map(refs.map((ref, index) => [ref.id, snapshots[index]]));
    for (let index = 0; index < purchase.items.length; index += 1) {
      const item = purchase.items[index];
      if (receipts[index] > item.quantity - item.received) {
        throw new Error(`Received quantity exceeds the remaining purchase for ${item.productName}.`);
      }
      if (!byId.get(item.productId)?.exists()) throw new Error(`Product "${item.productName}" no longer exists.`);
    }
    if (!receipts.some((quantity) => quantity > 0)) throw new Error("Enter at least one received quantity.");
    const now = Timestamp.now();
    const updatedItems = purchase.items.map((item, index) => ({ ...item, received: item.received + receipts[index] }));
    for (const [productId, quantity] of receivedByProduct) {
      if (!quantity) continue;
      const product = byId.get(productId)!.data() as Product;
      const item = purchase.items.find((line) => line.productId === productId)!;
      transaction.update(doc(productsCollection, productId), {
        onHand: product.onHand + quantity,
        updatedAt: now,
      });
      transaction.set(doc(movementsCollection), {
        productId,
        productName: item.productName,
        kind: "company-receipt",
        quantity,
        reference: purchase.invoiceNumber,
        createdAt: now,
        createdBy: userEmail,
      });
    }
    const complete = updatedItems.every((item) => item.received >= item.quantity);
    transaction.update(purchaseRef, {
      items: updatedItems,
      status: complete ? "received" : "partially-received",
      updatedAt: now,
    });
  });
}

export async function adjustStock(productId: string, quantity: number, reason: string, userEmail: string) {
  if (!Number.isInteger(quantity) || quantity === 0) throw new Error("Adjustment must be a non-zero whole number.");
  const productRef = doc(productsCollection, productId);
  await runTransaction(db, async (transaction) => {
    const productSnapshot = await transaction.get(productRef);
    if (!productSnapshot.exists()) throw new Error("Product not found.");
    const product = productSnapshot.data() as Product;
    const updatedOnHand = product.onHand + quantity;
    if (updatedOnHand < product.reserved) throw new Error("Adjustment would reduce stock below the reserved quantity.");
    const now = Timestamp.now();
    transaction.update(productRef, { onHand: updatedOnHand, updatedAt: now });
    transaction.set(doc(movementsCollection), {
      productId,
      productName: product.name,
      kind: "adjustment",
      quantity,
      reference: reason.trim(),
      createdAt: now,
      createdBy: userEmail,
    });
  });
}

export async function recordPayment(input: Omit<PaymentRecord, "id" | "createdAt">) {
  const now = Timestamp.now();
  const paymentRef = doc(paymentsCollection);
  const invoiceRef = doc(db, "invoices", input.invoiceId);
  await runTransaction(db, async (transaction) => {
    const invoiceSnapshot = await transaction.get(invoiceRef);
    if (!invoiceSnapshot.exists()) throw new Error("Invoice not found.");
    const invoice = invoiceSnapshot.data();
    if (invoice.deletionPending === true) throw new Error("This invoice is being deleted and cannot accept payments.");
    const paid = Number(invoice.paid) + input.amount;
    if (!Number.isFinite(input.amount) || input.amount <= 0 || paid > Number(invoice.total)) {
      throw new Error("Payment must be positive and cannot exceed the invoice balance.");
    }
    transaction.update(invoiceRef, { paid, due: Math.max(0, Number(invoice.total) - paid) });
    transaction.set(paymentRef, { ...input, createdAt: now });
  });
}

export function calculateOrderAmounts(items: StockLine[], discount: number) {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.rate, 0);
  const taxable = Math.max(0, subtotal - discount);
  const gst = items.reduce((sum, item) => {
    const itemSubtotal = item.quantity * item.rate;
    const itemDiscount = subtotal > 0 ? discount * (itemSubtotal / subtotal) : 0;
    return sum + Math.max(0, itemSubtotal - itemDiscount) * item.gstRate / 100;
  }, 0);
  return { subtotal, gst, total: taxable + gst };
}

export async function updateProductStockFromReturn(productId: string, quantity: number, reference: string, userEmail: string) {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("Return quantity must be a positive whole number.");
  const productRef = doc(productsCollection, productId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(productRef);
    if (!snapshot.exists()) throw new Error("Product not found.");
    const product = snapshot.data() as Product;
    const now = Timestamp.now();
    transaction.update(productRef, { onHand: product.onHand + quantity, updatedAt: now });
    transaction.set(doc(movementsCollection), {
      productId,
      productName: product.name,
      kind: "order-return",
      quantity,
      reference,
      createdAt: now,
      createdBy: userEmail,
    });
  });
}

export async function returnStockToCompany(productId: string, quantity: number, reference: string, userEmail: string) {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("Return quantity must be a positive whole number.");
  const productRef = doc(productsCollection, productId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(productRef);
    if (!snapshot.exists()) throw new Error("Product not found.");
    const product = snapshot.data() as Product;
    if (product.onHand - quantity < product.reserved) {
      throw new Error("Company return would reduce available stock below the reserved quantity.");
    }
    const now = Timestamp.now();
    transaction.update(productRef, { onHand: product.onHand - quantity, updatedAt: now });
    transaction.set(doc(movementsCollection), {
      productId,
      productName: product.name,
      kind: "purchase-return",
      quantity: -quantity,
      reference,
      createdAt: now,
      createdBy: userEmail,
    });
  });
}
