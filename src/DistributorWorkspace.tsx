import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { Invoice } from "./types";
import {
  adjustStock,
  calculateOrderAmounts,
  cancelOrder,
  confirmOrder,
  createCompanyPurchase,
  createOrder,
  dispatchOrder,
  listContacts,
  listOrders,
  listPayments,
  listProducts,
  listPurchases,
  listStockMovements,
  receivePurchase,
  recordPayment,
  returnStockToCompany,
  saveContact,
  saveProduct,
  subscribeToDistributorData,
  updateDraftOrder,
  updateProductStockFromReturn,
  type BusinessContact,
  type CompanyPurchase,
  type DistributorOrder,
  type PaymentRecord,
  type Product,
  type StockLine,
  type StockMovement,
} from "./distributor";

type Panel = "overview" | "sales" | "products" | "contacts" | "purchases" | "orders" | "stock" | "payments";
type ContactKind = BusinessContact["kind"];
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const emptyProduct = () => ({
  name: "",
  code: "",
  category: "",
  mrp: "0",
  purchasePrice: "0",
  sellingPrice: "0",
  hsn: "",
  gstRate: "18",
  openingStock: "0",
  lowStockAt: "5",
});

const emptyContact = (kind: ContactKind) => ({
  kind,
  name: "",
  ownerName: "",
  phone: "",
  alternatePhone: "",
  address: "",
  area: "",
  pinCode: "",
  shopName: "",
  gstin: "",
  preferredCounterId: "",
});

const emptyLine = () => ({ productId: "", productQuery: "", quantity: "1", rate: "", gstRate: "" });
const todayLocal = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

function money(amount: number) {
  return currencyFormatter.format(amount);
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function dateText(value: { toDate?: () => Date } | string) {
  const date = typeof value === "string" ? new Date(`${value}T00:00:00`) : value.toDate?.();
  return date ? date.toLocaleDateString("en-IN") : "—";
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function csvCell(value: unknown) {
  return String(value ?? "");
}

export default function DistributorWorkspace({
  userEmail,
  invoices,
  onDeleteInvoice,
  onInvoiceUpdated,
}: {
  userEmail: string;
  invoices: (Invoice & { id: string })[];
  onDeleteInvoice: (invoice: Invoice & { id: string }) => void;
  onInvoiceUpdated: (invoiceId: string, paid: number, due: number) => void;
}) {
  const [panel, setPanel] = useState<Panel>("overview");
  const [products, setProducts] = useState<Product[]>([]);
  const [contacts, setContacts] = useState<BusinessContact[]>([]);
  const [orders, setOrders] = useState<DistributorOrder[]>([]);
  const [purchases, setPurchases] = useState<CompanyPurchase[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [salesFrom, setSalesFrom] = useState("");
  const [salesTo, setSalesTo] = useState("");
  const [productForm, setProductForm] = useState<ReturnType<typeof emptyProduct> | null>(null);
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [contactForm, setContactForm] = useState<ReturnType<typeof emptyContact> | null>(null);
  const [editingContact, setEditingContact] = useState<string | null>(null);
  const [orderForm, setOrderForm] = useState(false);
  const [editingOrder, setEditingOrder] = useState<string | null>(null);
  const [purchaseForm, setPurchaseForm] = useState(false);
  const [paymentForm, setPaymentForm] = useState(false);
  const [orderElectrician, setOrderElectrician] = useState("");
  const [orderCounter, setOrderCounter] = useState("");
  const [orderDiscount, setOrderDiscount] = useState("0");
  const [orderLines, setOrderLines] = useState([emptyLine()]);
  const [purchaseInvoice, setPurchaseInvoice] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayLocal());
  const [purchaseLines, setPurchaseLines] = useState([emptyLine()]);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [nextProducts, nextContacts, nextOrders, nextPurchases, nextMovements, nextPayments] = await Promise.all([
        listProducts(),
        listContacts(),
        listOrders(),
        listPurchases(),
        listStockMovements(),
        listPayments(),
      ]);
      setProducts(nextProducts);
      setContacts(nextContacts);
      setOrders(nextOrders.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
      setPurchases(nextPurchases.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
      setMovements(nextMovements.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
      setPayments(nextPayments.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    return subscribeToDistributorData((data) => {
      setProducts(data.products);
      setContacts(data.contacts);
      setOrders(data.orders.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
      setPurchases(data.purchases.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
      setMovements(data.movements.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
      setPayments(data.payments.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()));
      setError("");
      setLoading(false);
    }, (loadError) => {
      setError(errorText(loadError));
      setLoading(false);
    });
  }, []);

  const electricians = useMemo(() => contacts.filter((contact) => contact.kind === "electrician"), [contacts]);
  const counters = useMemo(() => contacts.filter((contact) => contact.kind === "counter"), [contacts]);
  const availableStock = products.reduce((sum, product) => sum + product.onHand - product.reserved, 0);
  const reservedStock = products.reduce((sum, product) => sum + product.reserved, 0);
  const lowStockCount = products.filter((product) => product.onHand - product.reserved <= product.lowStockAt).length;
  const dueTotal = invoices.reduce((sum, invoice) => sum + invoice.due, 0);
  const salesThisMonth = invoices
    .filter((invoice) => {
      const date = invoice.createdAt.toDate();
      const now = new Date();
      return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
    })
    .reduce((sum, invoice) => sum + invoice.total, 0);

  const filteredProducts = products.filter((product) =>
    `${product.name} ${product.code} ${product.category}`.toLowerCase().includes(search.toLowerCase()),
  );
  const filteredContacts = contacts.filter((contact) =>
    `${contact.name} ${contact.phone} ${contact.alternatePhone} ${contact.shopName}`.toLowerCase().includes(search.toLowerCase()),
  );
  const isInSalesDateRange = (date: Date) => {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return (!salesFrom || key >= salesFrom) && (!salesTo || key <= salesTo);
  };
  const salesInvoices = invoices.filter((invoice) => isInSalesDateRange(invoice.createdAt.toDate()));
  const salesOrders = orders.filter((order) => isInSalesDateRange(order.createdAt.toDate()));
  const filteredSalesTotal = salesInvoices.reduce((sum, invoice) => sum + invoice.total, 0);
  const filteredPaidTotal = salesInvoices.reduce((sum, invoice) => sum + invoice.paid, 0);
  const filteredDueTotal = salesInvoices.reduce((sum, invoice) => sum + invoice.due, 0);

  async function perform(action: () => Promise<unknown>, successMessage: string) {
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      return true;
    } catch (actionError) {
      setError(errorText(actionError));
      return false;
    }
  }

  function toStockLines(lines: ReturnType<typeof emptyLine>[]) {
    return lines.map((line) => {
      const product = products.find((entry) => entry.id === line.productId);
      if (!product) throw new Error("Select a valid product for every line.");
      const quantity = Number(line.quantity);
      const rate = Number(line.rate);
      if (!Number.isInteger(quantity) || quantity <= 0 || !Number.isFinite(rate) || rate < 0) {
        throw new Error("Enter a positive whole quantity and valid rate for every item.");
      }
      return {
        productId: product.id,
        productName: product.name,
        productCode: product.code,
        quantity,
        dispatched: 0,
        received: 0,
        rate,
        gstRate: Number(line.gstRate || product.gstRate),
      } satisfies StockLine;
    });
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productForm) return;
    const duplicateCode = products.some((product) =>
      product.code.toLowerCase() === productForm.code.trim().toLowerCase() && product.id !== editingProduct,
    );
    if (duplicateCode) {
      setError("That product code is already in use.");
      return;
    }
    const numberField = (field: string) => {
      const number = Number(productForm[field as keyof typeof productForm]);
      if (!Number.isFinite(number) || number < 0) throw new Error("Price, tax, stock, and alert quantities must be zero or greater.");
      return number;
    };
    const input = {
      id: editingProduct ?? undefined,
      name: productForm.name.trim(),
      code: productForm.code.trim(),
      category: productForm.category.trim(),
      mrp: numberField("mrp"),
      purchasePrice: numberField("purchasePrice"),
      sellingPrice: numberField("sellingPrice"),
      hsn: productForm.hsn.trim(),
      gstRate: numberField("gstRate"),
      openingStock: editingProduct ? undefined : numberField("openingStock"),
      lowStockAt: numberField("lowStockAt"),
      updatedBy: userEmail,
    };
    if (await perform(() => saveProduct(input), editingProduct ? "Product updated." : "Product created.")) {
      setProductForm(null);
      setEditingProduct(null);
    }
  }

  async function submitContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contactForm) return;
    if (await perform(() => saveContact({
      ...contactForm,
      id: editingContact ?? undefined,
      name: contactForm.name.trim(),
      ownerName: contactForm.ownerName.trim(),
      phone: contactForm.phone.trim(),
      alternatePhone: contactForm.alternatePhone.trim(),
      address: contactForm.address.trim(),
      area: contactForm.area.trim(),
      pinCode: contactForm.pinCode.trim(),
      shopName: contactForm.shopName.trim(),
      gstin: contactForm.gstin.trim().toUpperCase(),
    }), editingContact ? "Contact updated." : "Contact added.")) {
      setContactForm(null);
      setEditingContact(null);
    }
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const electrician = electricians.find((contact) => contact.id === orderElectrician);
      const counter = counters.find((contact) => contact.id === orderCounter);
      if (!electrician || !counter) throw new Error("Select both an electrician and a counter.");
      const lines = toStockLines(orderLines);
      const discount = Number(orderDiscount);
      if (!Number.isFinite(discount) || discount < 0) throw new Error("Discount must be zero or greater.");
      const amounts = calculateOrderAmounts(lines, discount);
      if (discount > amounts.subtotal) throw new Error("Discount cannot exceed the subtotal.");
      const orderData = {
        electricianId: electrician.id,
        electricianName: electrician.name,
        counterId: counter.id,
        counterName: counter.name,
        items: lines,
        discount,
        ...amounts,
        createdBy: userEmail,
      };
      const saved = await perform(
        () => editingOrder ? updateDraftOrder(editingOrder, orderData) : createOrder(orderData),
        editingOrder ? "Draft order updated." : "Draft order created.",
      );
      if (saved) {
        setOrderForm(false);
        setEditingOrder(null);
        setOrderLines([emptyLine()]);
        setOrderDiscount("0");
      }
    } catch (formError) {
      setError(errorText(formError));
    }
  }

  async function submitPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (!purchaseInvoice.trim()) throw new Error("Enter the company invoice number.");
      const lines = toStockLines(purchaseLines);
      const saved = await perform(() => createCompanyPurchase({
        invoiceNumber: purchaseInvoice.trim(),
        purchaseDate,
        items: lines,
        total: lines.reduce((sum, line) => sum + line.quantity * line.rate, 0),
        createdBy: userEmail,
      }), "Company purchase recorded. Receive it to add stock.");
      if (saved) {
        setPurchaseForm(false);
        setPurchaseInvoice("");
        setPurchaseLines([emptyLine()]);
      }
    } catch (formError) {
      setError(errorText(formError));
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const invoiceId = String(form.get("invoiceId") ?? "");
    const invoice = invoices.find((entry) => entry.id === invoiceId);
    const amount = Number(form.get("amount"));
    if (!invoice || !Number.isFinite(amount) || amount <= 0) {
      setError("Select an invoice and enter a positive payment amount.");
      return;
    }
    const method = String(form.get("method")) as PaymentRecord["method"];
    if (amount > invoice.due) {
      setError("Payment cannot exceed the invoice balance due.");
      return;
    }
    if (await perform(async () => {
      await recordPayment({
        invoiceId,
        invoiceNumber: invoice.invoiceNumber,
        customerName: invoice.customerName,
        amount,
        method,
        reference: String(form.get("reference") ?? "").trim(),
        createdBy: userEmail,
      });
      onInvoiceUpdated(invoice.id, invoice.paid + amount, invoice.due - amount);
    }, "Payment saved and invoice balance updated.")) setPaymentForm(false);
  }

  function updateLine(
    lines: ReturnType<typeof emptyLine>[],
    setLines: (lines: ReturnType<typeof emptyLine>[]) => void,
    index: number,
    patch: Partial<ReturnType<typeof emptyLine>>,
    rateKind: "selling" | "purchase" = "selling",
  ) {
    setLines(lines.map((line, lineIndex) => {
      if (index !== lineIndex) return line;
      const next = { ...line, ...patch };
      if (patch.productId) {
        const product = products.find((entry) => entry.id === patch.productId);
        if (product) {
          next.productQuery = `${product.name} (${product.code})`;
          next.rate = String(rateKind === "selling" ? product.sellingPrice : product.purchasePrice);
          next.gstRate = String(product.gstRate);
        }
      }
      return next;
    }));
  }

  async function handleAdjustment(product: Product) {
    const quantity = window.prompt(`Stock adjustment for ${product.name} (use negative to reduce stock):`, "1");
    if (quantity === null) return;
    const reason = window.prompt("Reason for this adjustment:");
    if (reason === null || !reason.trim()) return;
    await perform(() => adjustStock(product.id, Number(quantity), reason, userEmail), "Stock adjustment recorded.");
  }

  async function handleReturn(product: Product, kind: "customer" | "company") {
    const quantity = window.prompt(`${kind === "customer" ? "Accepted customer return" : "Return to company"} quantity for ${product.name}:`, "1");
    if (quantity === null) return;
    const reference = window.prompt("Enter the return reference / reason:");
    if (reference === null || !reference.trim()) return;
    const action = kind === "customer"
      ? updateProductStockFromReturn(product.id, Number(quantity), reference, userEmail)
      : returnStockToCompany(product.id, Number(quantity), reference, userEmail);
    await perform(() => action, kind === "customer" ? "Accepted return added back to stock." : "Purchase return recorded and stock reduced.");
  }

  const panels: { id: Panel; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "sales", label: "Sales" },
    { id: "products", label: "Products" },
    { id: "contacts", label: "Electricians & counters" },
    { id: "purchases", label: "Company purchases" },
    { id: "orders", label: "Orders" },
    { id: "stock", label: "Stock movements" },
    { id: "payments", label: "Payments" },
  ];

  return (
    <div className="distributor-workspace">
      <nav className="module-nav" aria-label="Distributor modules">
        {panels.map((entry) => (
          <button key={entry.id} className={panel === entry.id ? "module-tab active" : "module-tab"} onClick={() => {
            setPanel(entry.id);
            setSearch("");
            setError("");
            setNotice("");
          }}>{entry.label}</button>
        ))}
      </nav>
      {error && <p className="error-message inline-error">{error}</p>}
      {notice && <p className="success-message">{notice}</p>}
      {loading && <div className="empty-state">Loading live business data…</div>}

      {!loading && panel === "overview" && (
        <section>
          <div className="module-heading">
            <div><p className="eyebrow">LIVE FIRESTORE DATA</p><h2>Business overview</h2></div>
            <button className="button button-outline" onClick={() => void refresh()}>Refresh</button>
          </div>
          <div className="metric-grid">
            <Metric label="Today’s sales" value={money(invoices.filter((invoice) => invoice.createdAt.toDate().toDateString() === new Date().toDateString()).reduce((sum, invoice) => sum + invoice.total, 0))} />
            <Metric label="Sales this month" value={money(salesThisMonth)} />
            <Metric label="Invoices" value={String(invoices.length)} />
            <Metric label="Electricians" value={String(electricians.length)} />
            <Metric label="Counters" value={String(counters.length)} />
            <Metric label="Products" value={String(products.length)} />
            <Metric label="Available stock" value={String(availableStock)} />
            <Metric label="Reserved stock" value={String(reservedStock)} />
            <Metric label="Outstanding" value={money(dueTotal)} />
            <Metric label="Collections" value={money(invoices.reduce((sum, invoice) => sum + invoice.paid, 0))} />
            <Metric label="Low stock alerts" value={String(lowStockCount)} />
            <Metric label="Total orders" value={String(orders.length)} />
            <Metric label="Open orders" value={String(orders.filter((order) => ["draft", "confirmed", "partially-dispatched"].includes(order.status)).length)} />
          </div>
          <div className="section-title module-section-title">
            <h2>Recent sales</h2>
            <button className="text-button" onClick={() => setPanel("sales")}>View all sales</button>
          </div>
          {invoices.length === 0 ? <div className="empty-state compact">No invoices recorded yet.</div> : <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Total</th><th>Paid</th><th>Due</th></tr></thead><tbody>
            {invoices.slice(0, 5).map((invoice) => <tr key={invoice.id}><td>#{invoice.invoiceNumber}</td><td>{invoice.createdAt.toDate().toLocaleDateString("en-IN")}</td><td>{invoice.customerName}</td><td>{money(invoice.total)}</td><td>{money(invoice.paid)}</td><td>{money(invoice.due)}</td></tr>)}
          </tbody></table></div>}
          <div className="section-title module-section-title"><h2>Low stock</h2><button className="text-button" onClick={() => setPanel("stock")}>View movement history</button></div>
          {products.filter((product) => product.onHand - product.reserved <= product.lowStockAt).length === 0
            ? <div className="empty-state compact">No products currently need replenishment.</div>
            : <div className="table-wrap"><table><thead><tr><th>Product</th><th>Code</th><th>Available</th><th>Reserved</th><th>Alert at</th></tr></thead><tbody>
              {products.filter((product) => product.onHand - product.reserved <= product.lowStockAt).map((product) => <tr key={product.id}><td>{product.name}</td><td>{product.code}</td><td className="stock-warning">{product.onHand - product.reserved}</td><td>{product.reserved}</td><td>{product.lowStockAt}</td></tr>)}
            </tbody></table></div>}
        </section>
      )}

      {!loading && panel === "sales" && (
        <section>
          <div className="module-heading">
            <div><p className="eyebrow">DATABASE SALES RECORDS</p><h2>Sales data</h2></div>
            <button className="button button-outline" onClick={() => downloadCsv("sales-data.csv", [
              ["Record type", "Number", "Date", "Customer / electrician", "Counter", "Items", "Total", "Paid", "Due / status"],
              ...salesInvoices.map((invoice) => ["Invoice", invoice.invoiceNumber, invoice.createdAt.toDate().toISOString(), invoice.customerName, "", invoice.items.map((item) => `${item.description} x ${item.quantity}`).join("; "), csvCell(invoice.total), csvCell(invoice.paid), csvCell(invoice.due)]),
              ...salesOrders.map((order) => ["Order", order.orderNumber, order.createdAt.toDate().toISOString(), order.electricianName, order.counterName, order.items.map((item) => `${item.productName} x ${item.quantity}`).join("; "), csvCell(order.total), "", order.status]),
            ])}>Export sales CSV</button>
          </div>
          <div className="form-grid sales-date-filters">
            <Field label="From date" name="salesFrom" type="date" value={salesFrom} onChange={setSalesFrom} />
            <Field label="To date" name="salesTo" type="date" value={salesTo} onChange={setSalesTo} />
            {(salesFrom || salesTo) && <button className="button button-quiet" onClick={() => { setSalesFrom(""); setSalesTo(""); }}>Clear date filter</button>}
          </div>
          <div className="metric-grid sales-summary">
            <Metric label="Invoice sales" value={money(filteredSalesTotal)} />
            <Metric label="Collected" value={money(filteredPaidTotal)} />
            <Metric label="Outstanding" value={money(filteredDueTotal)} />
            <Metric label="Invoices" value={String(salesInvoices.length)} />
          </div>
          <div className="section-title module-section-title"><h2>Invoices</h2><span>{salesInvoices.length} records</span></div>
          {salesInvoices.length === 0 ? <div className="empty-state compact">No invoice sales match this date range.</div> : <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Items</th><th>Total</th><th>Paid</th><th>Due</th><th>Action</th></tr></thead><tbody>
            {salesInvoices.map((invoice) => <tr key={invoice.id}><td>#{invoice.invoiceNumber}</td><td>{invoice.createdAt.toDate().toLocaleString("en-IN")}</td><td>{invoice.customerName}<small>{invoice.customerPhone}</small></td><td>{invoice.items.map((item) => `${item.description} × ${item.quantity}`).join(", ")}</td><td>{money(invoice.total)}</td><td>{money(invoice.paid)}</td><td>{money(invoice.due)}</td><td><button className="text-button danger-text" onClick={() => onDeleteInvoice(invoice)}>Delete</button></td></tr>)}
          </tbody></table></div>}
          <div className="section-title module-section-title"><h2>Sales orders</h2><span>Order values are shown separately from invoiced sales</span></div>
          {salesOrders.length === 0 ? <div className="empty-state compact">No sales orders match this date range.</div> : <div className="table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Electrician</th><th>Counter</th><th>Items</th><th>Total</th><th>Status</th></tr></thead><tbody>
            {salesOrders.map((order) => <tr key={order.id}><td>#{order.orderNumber}</td><td>{order.createdAt.toDate().toLocaleString("en-IN")}</td><td>{order.electricianName}</td><td>{order.counterName}</td><td>{order.items.map((item) => `${item.productName} × ${item.quantity}`).join(", ")}</td><td>{money(order.total)}</td><td><Status value={order.status} /></td></tr>)}
          </tbody></table></div>}
        </section>
      )}

      {!loading && panel === "products" && (
        <section>
          <div className="module-heading">
            <div><p className="eyebrow">PRODUCT CATALOG</p><h2>Products</h2></div>
            <div className="toolbar">
              <input className="search-input" aria-label="Search products" placeholder="Search name, SKU, category" value={search} onChange={(event) => setSearch(event.target.value)} />
              <button className="button button-outline" onClick={() => downloadCsv("products.csv", [["Name", "SKU", "Category", "MRP", "Purchase price", "Selling price", "HSN", "GST %", "On hand", "Reserved"], ...filteredProducts.map((p) => [p.name, p.code, p.category, csvCell(p.mrp), csvCell(p.purchasePrice), csvCell(p.sellingPrice), p.hsn, csvCell(p.gstRate), csvCell(p.onHand), csvCell(p.reserved)])])}>Export CSV</button>
              <button className="button button-primary" onClick={() => { setEditingProduct(null); setProductForm(emptyProduct()); }}>Add product</button>
            </div>
          </div>
          {productForm && <form className="module-form" onSubmit={(event) => void submitProduct(event)}>
            <h3>{editingProduct ? "Edit product" : "Add product"}</h3>
            <div className="form-grid">
              <Field label="Product name" name="name" required value={productForm.name} onChange={(value) => setProductForm({ ...productForm, name: value })} />
              <Field label="Product code / SKU" name="code" required value={productForm.code} onChange={(value) => setProductForm({ ...productForm, code: value })} />
              <Field label="Category" name="category" required value={productForm.category} onChange={(value) => setProductForm({ ...productForm, category: value })} />
              <Field label="MRP" name="mrp" type="number" min="0" step="0.01" value={productForm.mrp} onChange={(value) => setProductForm({ ...productForm, mrp: value })} />
              <Field label="Purchase price" name="purchasePrice" type="number" min="0" step="0.01" value={productForm.purchasePrice} onChange={(value) => setProductForm({ ...productForm, purchasePrice: value })} />
              <Field label="Selling price" name="sellingPrice" type="number" min="0" step="0.01" value={productForm.sellingPrice} onChange={(value) => setProductForm({ ...productForm, sellingPrice: value })} />
              <Field label="HSN code" name="hsn" value={productForm.hsn} onChange={(value) => setProductForm({ ...productForm, hsn: value })} />
              <Field label="GST %" name="gstRate" type="number" min="0" step="0.01" value={productForm.gstRate} onChange={(value) => setProductForm({ ...productForm, gstRate: value })} />
              {!editingProduct && <Field label="Opening stock" name="openingStock" type="number" min="0" step="1" value={productForm.openingStock} onChange={(value) => setProductForm({ ...productForm, openingStock: value })} />}
              <Field label="Low stock alert at" name="lowStockAt" type="number" min="0" step="1" value={productForm.lowStockAt} onChange={(value) => setProductForm({ ...productForm, lowStockAt: value })} />
            </div>
            <FormActions onCancel={() => { setProductForm(null); setEditingProduct(null); }} />
          </form>}
          {filteredProducts.length === 0 ? <div className="empty-state compact">No matching products.</div> : <div className="table-wrap"><table><thead><tr><th>Product</th><th>SKU / Category</th><th>Price</th><th>GST</th><th>On hand</th><th>Reserved</th><th>Available</th><th /></tr></thead><tbody>
            {filteredProducts.map((product) => <tr key={product.id}><td>{product.name}<small>HSN {product.hsn || "—"}</small></td><td>{product.code}<small>{product.category}</small></td><td>{money(product.sellingPrice)}<small>MRP {money(product.mrp)}</small></td><td>{product.gstRate}%</td><td>{product.onHand}</td><td>{product.reserved}</td><td>{product.onHand - product.reserved}</td><td><button className="text-button" onClick={() => { setEditingProduct(product.id); setProductForm({ name: product.name, code: product.code, category: product.category, mrp: String(product.mrp), purchasePrice: String(product.purchasePrice), sellingPrice: String(product.sellingPrice), hsn: product.hsn, gstRate: String(product.gstRate), openingStock: "0", lowStockAt: String(product.lowStockAt) }); }}>Edit</button></td></tr>)}
          </tbody></table></div>}
        </section>
      )}

      {!loading && panel === "contacts" && (
        <section>
          <div className="module-heading">
            <div><p className="eyebrow">CUSTOMER DIRECTORY</p><h2>Electricians & counters</h2></div>
            <div className="toolbar">
              <input className="search-input" aria-label="Search customers" placeholder="Search name or mobile" value={search} onChange={(event) => setSearch(event.target.value)} />
              <button className="button button-outline" onClick={() => { setEditingContact(null); setContactForm(emptyContact("electrician")); }}>Add electrician</button>
              <button className="button button-primary" onClick={() => { setEditingContact(null); setContactForm(emptyContact("counter")); }}>Add counter</button>
            </div>
          </div>
          {contactForm && <form className="module-form" onSubmit={(event) => void submitContact(event)}>
            <h3>{editingContact ? "Edit contact" : contactForm.kind === "electrician" ? "Add electrician" : "Add counter"}</h3>
            <div className="form-grid">
              <label>Contact type<select value={contactForm.kind} onChange={(event) => setContactForm({ ...contactForm, kind: event.target.value as ContactKind })}><option value="electrician">Electrician</option><option value="counter">Counter / dealer</option></select></label>
              <Field label={contactForm.kind === "electrician" ? "Electrician name" : "Counter name"} name="name" required value={contactForm.name} onChange={(value) => setContactForm({ ...contactForm, name: value })} />
              <Field label="Owner name" name="ownerName" value={contactForm.ownerName} onChange={(value) => setContactForm({ ...contactForm, ownerName: value })} />
              <Field label="Mobile number" name="phone" required value={contactForm.phone} onChange={(value) => setContactForm({ ...contactForm, phone: value })} />
              <Field label="Alternate number" name="alternatePhone" value={contactForm.alternatePhone} onChange={(value) => setContactForm({ ...contactForm, alternatePhone: value })} />
              <Field label="Shop / company" name="shopName" value={contactForm.shopName} onChange={(value) => setContactForm({ ...contactForm, shopName: value })} />
              <Field label="Area" name="area" value={contactForm.area} onChange={(value) => setContactForm({ ...contactForm, area: value })} />
              <Field label="PIN code" name="pinCode" value={contactForm.pinCode} onChange={(value) => setContactForm({ ...contactForm, pinCode: value })} />
              {contactForm.kind === "counter" && <Field label="GSTIN" name="gstin" value={contactForm.gstin} onChange={(value) => setContactForm({ ...contactForm, gstin: value })} />}
              {contactForm.kind === "electrician" && <label>Preferred counter<select value={contactForm.preferredCounterId} onChange={(event) => setContactForm({ ...contactForm, preferredCounterId: event.target.value })}><option value="">None selected</option>{counters.map((counter) => <option value={counter.id} key={counter.id}>{counter.name}</option>)}</select></label>}
              <label className="wide-field">Complete address<textarea value={contactForm.address} onChange={(event) => setContactForm({ ...contactForm, address: event.target.value })} rows={2} /></label>
            </div>
            <FormActions onCancel={() => { setContactForm(null); setEditingContact(null); }} />
          </form>}
          {filteredContacts.length === 0 ? <div className="empty-state compact">No matching contacts.</div> : <div className="table-wrap"><table><thead><tr><th>Type / Name</th><th>Mobile</th><th>Shop / Owner</th><th>Area / PIN</th><th>Address</th><th>Linked counter</th><th>Order history</th><th /></tr></thead><tbody>
            {filteredContacts.map((contact) => {
              const contactOrders = orders.filter((order) => contact.kind === "electrician" ? order.electricianId === contact.id : order.counterId === contact.id);
              const orderValue = contactOrders.filter((order) => order.status !== "cancelled").reduce((sum, order) => sum + order.total, 0);
              return <tr key={contact.id}><td>{contact.kind === "electrician" ? "Electrician" : "Counter"}<small>{contact.name}</small></td><td>{contact.phone}<small>{contact.alternatePhone}</small></td><td>{contact.shopName || "—"}<small>{contact.ownerName}</small></td><td>{contact.area || "—"}<small>{contact.pinCode}</small></td><td>{contact.address || "—"}</td><td>{counters.find((counter) => counter.id === contact.preferredCounterId)?.name ?? "—"}</td><td>{contactOrders.length}<small>{money(orderValue)} ordered</small></td><td><button className="text-button" onClick={() => { setEditingContact(contact.id); setContactForm({ kind: contact.kind, name: contact.name, ownerName: contact.ownerName, phone: contact.phone, alternatePhone: contact.alternatePhone, address: contact.address, area: contact.area, pinCode: contact.pinCode, shopName: contact.shopName, gstin: contact.gstin, preferredCounterId: contact.preferredCounterId }); }}>Edit</button></td></tr>;
            })}
          </tbody></table></div>}
        </section>
      )}

      {!loading && panel === "purchases" && (
        <section>
          <div className="module-heading"><div><p className="eyebrow">GOLDMEDAL RECEIPTS</p><h2>Company purchases</h2></div><button className="button button-primary" onClick={() => setPurchaseForm(true)}>Record purchase</button></div>
          {purchaseForm && <form className="module-form" onSubmit={(event) => void submitPurchase(event)}>
            <h3>New company purchase</h3>
            <div className="form-grid"><Field label="Company invoice number" name="invoiceNumber" required value={purchaseInvoice} onChange={setPurchaseInvoice} /><Field label="Purchase date" name="purchaseDate" type="date" required value={purchaseDate} onChange={setPurchaseDate} /></div>
            <LineEditor lines={purchaseLines} products={products} onChange={(index, patch) => updateLine(purchaseLines, setPurchaseLines, index, patch, "purchase")} onAdd={() => setPurchaseLines([...purchaseLines, emptyLine()])} onRemove={(index) => setPurchaseLines(purchaseLines.filter((_, lineIndex) => lineIndex !== index))} mode="purchase" />
            <FormActions onCancel={() => setPurchaseForm(false)} />
          </form>}
          {purchases.length === 0 ? <div className="empty-state compact">No company purchases recorded yet.</div> : <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th><th>Receiving</th></tr></thead><tbody>
            {purchases.map((purchase) => <tr key={purchase.id}><td>{purchase.invoiceNumber}</td><td>{dateText(purchase.purchaseDate)}</td><td>{purchase.items.map((item) => `${item.productName} (${item.received}/${item.quantity})`).join(", ")}</td><td>{money(purchase.total)}</td><td><Status value={purchase.status} /></td><td>{purchase.status !== "received" && <details className="inline-details"><summary>Receive quantities</summary><ReceiveForm label="Received now" items={purchase.items.map((item) => ({ name: item.productName, remaining: item.quantity - item.received }))} onSubmit={(quantities) => void perform(() => receivePurchase(purchase.id, quantities, userEmail), "Stock receipt posted.")} /> </details>}</td></tr>)}
          </tbody></table></div>}
        </section>
      )}

      {!loading && panel === "orders" && (
        <section>
          <div className="module-heading"><div><p className="eyebrow">ORDER WORKFLOW</p><h2>Sales orders</h2></div><button className="button button-primary" onClick={() => { setEditingOrder(null); setOrderForm(true); }}>Create order</button></div>
          {orderForm && <form className="module-form" onSubmit={(event) => void submitOrder(event)}>
            <h3>{editingOrder ? "Edit draft order" : "Create draft order"}</h3>
            <div className="form-grid">
              <label>Electrician<select required value={orderElectrician} onChange={(event) => setOrderElectrician(event.target.value)}><option value="">Select electrician</option>{electricians.map((contact) => <option value={contact.id} key={contact.id}>{contact.name}</option>)}</select></label>
              <label>Counter<select required value={orderCounter} onChange={(event) => setOrderCounter(event.target.value)}><option value="">Select counter</option>{counters.map((contact) => <option value={contact.id} key={contact.id}>{contact.name}</option>)}</select></label>
            </div>
            <LineEditor lines={orderLines} products={products} onChange={(index, patch) => updateLine(orderLines, setOrderLines, index, patch)} onAdd={() => setOrderLines([...orderLines, emptyLine()])} onRemove={(index) => setOrderLines(orderLines.filter((_, lineIndex) => lineIndex !== index))} mode="order" />
            <div className="form-grid"><Field label="Discount" name="discount" type="number" min="0" step="0.01" value={orderDiscount} onChange={setOrderDiscount} /></div>
            <p className="muted">Items are priced from the selected product catalog entry. GST is calculated from each product’s configured rate. Stock is reserved only after confirmation.</p>
            <FormActions onCancel={() => { setOrderForm(false); setEditingOrder(null); }} submitLabel="Save draft" />
          </form>}
          {orders.length === 0 ? <div className="empty-state compact">No orders created yet.</div> : <div className="table-wrap"><table><thead><tr><th>Order</th><th>Electrician / counter</th><th>Items</th><th>Subtotal / GST / Total</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {orders.map((order) => <tr key={order.id}><td>{order.orderNumber}<small>{order.createdAt.toDate().toLocaleDateString("en-IN")}</small></td><td>{order.electricianName}<small>{order.counterName}</small></td><td>{order.items.map((item) => `${item.productName} ${item.dispatched}/${item.quantity}`).join(", ")}</td><td>{money(order.subtotal)}<small>GST {money(order.gst)} · Total {money(order.total)}</small></td><td><Status value={order.status} /></td><td className="row-actions">
              {order.status === "draft" && <><button className="text-button" onClick={() => {
                setEditingOrder(order.id);
                setOrderElectrician(order.electricianId);
                setOrderCounter(order.counterId);
                setOrderDiscount(String(order.discount));
                setOrderLines(order.items.map((item) => ({
                  productId: item.productId,
                  productQuery: `${item.productName} (${item.productCode})`,
                  quantity: String(item.quantity),
                  rate: String(item.rate),
                  gstRate: String(item.gstRate),
                })));
                setOrderForm(true);
              }}>Edit draft</button><button className="text-button" onClick={() => void perform(() => confirmOrder(order.id, userEmail), "Stock reserved and order confirmed.")}>Confirm</button></>}
              {["confirmed", "partially-dispatched"].includes(order.status) && <details className="inline-details"><summary>Dispatch</summary><ReceiveForm label="Dispatch now" items={order.items.map((item) => ({ name: item.productName, remaining: item.quantity - item.dispatched }))} onSubmit={(quantities) => void perform(() => dispatchOrder(order.id, quantities, userEmail), "Dispatch posted and stock updated.")} /></details>}
              {!["cancelled", "dispatched"].includes(order.status) && <button className="text-button danger-text" onClick={() => window.confirm(`Cancel order ${order.orderNumber}? Reserved stock will be released.`) && void perform(() => cancelOrder(order.id, userEmail), "Order cancelled and remaining reservation released.")}>Cancel</button>}
            </td></tr>)}
          </tbody></table></div>}
        </section>
      )}

      {!loading && panel === "stock" && (
        <section>
          <div className="module-heading"><div><p className="eyebrow">AUDITABLE INVENTORY</p><h2>Stock movements</h2></div><button className="button button-outline" onClick={() => downloadCsv("stock-movements.csv", [["Date", "Product", "Movement", "Quantity", "Reference", "User"], ...movements.map((movement) => [movement.createdAt.toDate().toISOString(), movement.productName, movement.kind, csvCell(movement.quantity), movement.reference, movement.createdBy])])}>Export CSV</button></div>
          <div className="table-wrap"><table><thead><tr><th>Product</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Movement history</th><th /></tr></thead><tbody>{products.map((product) => {
            const history = movements.filter((movement) => movement.productId === product.id);
            return <tr key={product.id}><td>{product.name}<small>{product.code}</small></td><td>{product.onHand}</td><td>{product.reserved}</td><td>{product.onHand - product.reserved}</td><td>{history.slice(0, 3).map((movement) => `${movement.kind} ${movement.quantity > 0 ? "+" : ""}${movement.quantity} · ${movement.createdAt.toDate().toLocaleDateString("en-IN")}`).join("; ") || "No movements"}</td><td className="row-actions"><button className="text-button" onClick={() => void handleAdjustment(product)}>Adjust</button><button className="text-button" onClick={() => void handleReturn(product, "customer")}>Accept return</button><button className="text-button danger-text" onClick={() => void handleReturn(product, "company")}>Return to company</button></td></tr>;
          })}</tbody></table></div>
          <div className="section-title module-section-title"><h2>Recent movement ledger</h2><span>{movements.length} entries</span></div>
          {movements.length === 0 ? <div className="empty-state compact">No stock movements yet.</div> : <div className="table-wrap"><table><thead><tr><th>Date / time</th><th>Product</th><th>Movement</th><th>Quantity</th><th>Reference / reason</th><th>User</th></tr></thead><tbody>{movements.slice(0, 100).map((movement) => <tr key={movement.id}><td>{movement.createdAt.toDate().toLocaleString("en-IN")}</td><td>{movement.productName}</td><td>{movement.kind}</td><td className={movement.quantity < 0 ? "stock-negative" : "stock-positive"}>{movement.quantity > 0 ? "+" : ""}{movement.quantity}</td><td>{movement.reference}</td><td>{movement.createdBy}</td></tr>)}</tbody></table></div>}
        </section>
      )}

      {!loading && panel === "payments" && (
        <section>
          <div className="module-heading"><div><p className="eyebrow">COLLECTIONS & BALANCES</p><h2>Invoice payments</h2></div><button className="button button-primary" onClick={() => setPaymentForm(true)}>Record payment</button></div>
          {paymentForm && <form className="module-form" onSubmit={(event) => void submitPayment(event)}>
            <h3>Record invoice payment</h3>
            <div className="form-grid">
              <label>Invoice<select name="invoiceId" required defaultValue=""><option value="" disabled>Select invoice</option>{invoices.filter((invoice) => invoice.due > 0).map((invoice) => <option value={invoice.id} key={invoice.id}>#{invoice.invoiceNumber} · {invoice.customerName} · due {money(invoice.due)}</option>)}</select></label>
              <Field label="Amount" name="amount" type="number" min="0.01" step="0.01" required />
              <label>Payment method<select name="method"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank-transfer">Bank transfer</option><option value="cheque">Cheque</option></select></label>
              <Field label="Reference / transaction number" name="reference" />
            </div>
            <FormActions onCancel={() => setPaymentForm(false)} submitLabel="Save payment" />
          </form>}
          <div className="section-title module-section-title"><h2>Outstanding invoices</h2><span>{money(dueTotal)} due</span></div>
          {invoices.filter((invoice) => invoice.due > 0).length === 0 ? <div className="empty-state compact">No outstanding invoice balances.</div> : <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Total</th><th>Paid</th><th>Outstanding</th></tr></thead><tbody>{invoices.filter((invoice) => invoice.due > 0).map((invoice) => <tr key={invoice.id}><td>#{invoice.invoiceNumber}</td><td>{invoice.customerName}</td><td>{money(invoice.total)}</td><td>{money(invoice.paid)}</td><td>{money(invoice.due)}</td></tr>)}</tbody></table></div>}
          <div className="section-title module-section-title"><h2>Payment history</h2><span>{payments.length} payments</span></div>
          {payments.length === 0 ? <div className="empty-state compact">No payments recorded yet.</div> : <div className="table-wrap"><table><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Method</th><th>Reference</th><th>Amount</th><th>Recorded by</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id}><td>{payment.createdAt.toDate().toLocaleString("en-IN")}</td><td>#{payment.invoiceNumber}</td><td>{payment.customerName}</td><td>{payment.method}</td><td>{payment.reference || "—"}</td><td>{money(payment.amount)}</td><td>{payment.createdBy}</td></tr>)}</tbody></table></div>}
        </section>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <article className="metric-card"><span>{label}</span><strong>{value}</strong></article>;
}

function Field({
  label,
  name,
  value,
  onChange,
  type = "text",
  required = false,
  min,
  step,
}: {
  label: string;
  name: string;
  value?: string;
  onChange?: (value: string) => void;
  type?: string;
  required?: boolean;
  min?: string;
  step?: string;
}) {
  return <label>{label}<input name={name} type={type} required={required} min={min} step={step} value={value} onChange={onChange ? (event) => onChange(event.target.value) : undefined} /></label>;
}

function FormActions({ onCancel, submitLabel = "Save" }: { onCancel: () => void; submitLabel?: string }) {
  return <div className="form-actions"><button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button><button className="button button-primary">{submitLabel}</button></div>;
}

function LineEditor({
  lines,
  products,
  onChange,
  onAdd,
  onRemove,
  mode,
}: {
  lines: ReturnType<typeof emptyLine>[];
  products: Product[];
  onChange: (index: number, patch: Partial<ReturnType<typeof emptyLine>>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  mode: "order" | "purchase";
}) {
  return <div className="line-editor">
    <div className="items-heading"><h3>Products</h3><button type="button" className="text-button" onClick={onAdd}>+ Add product</button></div>
    {lines.map((line, index) => <div className="line-row" key={index}>
      <label>Product<input required list={`product-options-${mode}-${index}`} placeholder="Search name or SKU" value={line.productQuery} onChange={(event) => {
        const query = event.target.value;
        const normalized = query.trim().toLowerCase();
        const product = products.find((entry) =>
          entry.name.toLowerCase() === normalized
          || entry.code.toLowerCase() === normalized
          || `${entry.name} (${entry.code})`.toLowerCase() === normalized,
        );
        onChange(index, { productQuery: query, productId: product?.id ?? "" });
      }} /><datalist id={`product-options-${mode}-${index}`}>{products.map((product) => <option key={product.id} value={`${product.name} (${product.code})`}>{product.onHand - product.reserved} available</option>)}</datalist></label>
      <Field label="Quantity" name={`quantity-${index}`} type="number" min="1" step="1" required value={line.quantity} onChange={(value) => onChange(index, { quantity: value })} />
      <Field label={mode === "order" ? "Selling rate" : "Purchase rate"} name={`rate-${index}`} type="number" min="0" step="0.01" required value={line.rate} onChange={(value) => onChange(index, { rate: value })} />
      <Field label="GST %" name={`gst-${index}`} type="number" min="0" step="0.01" value={line.gstRate} onChange={(value) => onChange(index, { gstRate: value })} />
      <button type="button" className="remove-item" aria-label="Remove product line" disabled={lines.length === 1} onClick={() => onRemove(index)}>×</button>
    </div>)}
  </div>;
}

function ReceiveForm({
  label,
  items,
  onSubmit,
}: {
  label: string;
  items: { name: string; remaining: number }[];
  onSubmit: (quantities: number[]) => void;
}) {
  const [quantities, setQuantities] = useState(items.map(() => "0"));
  return <form className="receive-form" onSubmit={(event) => {
    event.preventDefault();
    onSubmit(quantities.map(Number));
  }}>
    <strong>{label}</strong>
    {items.map((item, index) => <label key={`${item.name}-${index}`}>{item.name} (up to {item.remaining})<input type="number" min="0" max={item.remaining} step="1" value={quantities[index]} onChange={(event) => setQuantities(quantities.map((value, row) => row === index ? event.target.value : value))} /></label>)}
    <button className="button button-primary">Post</button>
  </form>;
}

function Status({ value }: { value: string }) {
  return <span className={`status-pill status-${value}`}>{value.replaceAll("-", " ")}</span>;
}
