import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import type { Unsubscribe } from "firebase/firestore";
import { auth } from "./firebase";
import { firebaseConfigError, firebaseReady } from "./firebase";
import { deleteInvoiceAndPayments, subscribeInvoices, saveInvoice, updateInvoice, calculateTotal } from "./invoices";
import { downloadInvoicePdf, shareInvoicePdf } from "./pdf";
import type { Invoice, InvoiceItem } from "./types";

const DistributorWorkspace = lazy(() => import("./DistributorWorkspace"));

const allowedEmails = [
  "amiitkumar.it@gmail.com",
  "sumiitkumar.it@gmail.com",
];

const emptyItem = (): InvoiceItem => ({ description: "", quantity: 1, rate: 0 });
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function formatCurrency(value: number) {
  return currencyFormatter.format(value);
}

function formatDate(timestamp: Invoice["createdAt"]) {
  return timestamp.toDate().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState<(Invoice & { id: string })[]>([]);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<(Invoice & { id: string }) | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [items, setItems] = useState<InvoiceItem[]>([emptyItem()]);
  const [paid, setPaid] = useState("0");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [workspace, setWorkspace] = useState<"invoices" | "business">("invoices");
  const [invoiceToDelete, setInvoiceToDelete] = useState<(Invoice & { id: string }) | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deletingInvoice, setDeletingInvoice] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (nextUser) => {
    setUser(nextUser);
    setAuthReady(true);
  }), []);

  useEffect(() => {
    if (!user || !allowedEmails.includes(user.email?.toLowerCase() ?? "")) {
      setInvoices([]);
      return;
    }

    setInvoiceLoading(true);
    const unsubscribe: Unsubscribe = subscribeInvoices(
      (rows) => {
        setInvoices(rows);
        setInvoiceLoading(false);
      },
      (error) => {
        setAuthError(getErrorMessage(error));
        setInvoiceLoading(false);
      },
    );
    return unsubscribe;
  }, [user]);

  const total = useMemo(() => calculateTotal(items), [items]);
  const numericPaid = Number(paid) || 0;

  async function handleAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setAuthNotice("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!allowedEmails.includes(normalizedEmail)) {
      setAuthError("This app is limited to approved email addresses.");
      return;
    }

    setLoading(true);
    try {
      if (authMode === "signup") {
        const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        await sendEmailVerification(credential.user);
        window.localStorage.setItem("openInvoiceAfterSignIn", "true");
        await signOut(auth);
        setAuthNotice("Verification email sent. Verify your email, then sign in to open the invoice form.");
      } else {
        const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
        if (!credential.user.emailVerified) {
          await signOut(auth);
          setAuthError("Please verify your email using the link we sent, then sign in.");
          return;
        }
        if (window.localStorage.getItem("openInvoiceAfterSignIn") === "true") {
          setShowForm(true);
          window.localStorage.removeItem("openInvoiceAfterSignIn");
        }
      }
    } catch (error) {
      setAuthError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  function updateItem(index: number, patch: Partial<InvoiceItem>) {
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  }

  function openInvoiceForm(invoice?: Invoice & { id: string }) {
    setFormError("");
    setEditingInvoice(invoice ?? null);
    setCustomerName(invoice?.customerName ?? "");
    setCustomerPhone(invoice?.customerPhone ?? "");
    setItems(invoice ? invoice.items.map((item) => ({ ...item })) : [emptyItem()]);
    setPaid(String(invoice?.paid ?? 0));
    setShowForm(true);
  }

  function closeInvoiceForm() {
    if (saving) return;
    setShowForm(false);
    setEditingInvoice(null);
    setFormError("");
  }

  async function handleSaveInvoice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const validItems = items.filter(
      (item) => item.description.trim() && item.quantity > 0 && item.rate >= 0,
    );
    if (!user?.email || !customerName.trim() || validItems.length === 0) {
      setFormError("Enter a customer name and at least one valid item.");
      return;
    }
    if (numericPaid < 0 || numericPaid > total) {
      setFormError(editingInvoice
        ? "Invoice total must be at least the amount already paid."
        : "Paid amount cannot be negative or greater than the invoice total.");
      return;
    }

    setSaving(true);
    try {
      const invoiceInput = {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        items: validItems.map((item) => ({
          ...item,
          description: item.description.trim(),
        })),
      };
      const invoice = editingInvoice
        ? await updateInvoice(editingInvoice.id, invoiceInput)
        : await saveInvoice({ ...invoiceInput, paid: numericPaid, createdBy: user.email });
      setInvoices((current) => editingInvoice
        ? current.map((entry) => entry.id === invoice.id ? invoice : entry)
        : [invoice, ...current]);
      setShowForm(false);
      setEditingInvoice(null);
      setCustomerName("");
      setCustomerPhone("");
      setItems([emptyItem()]);
      setPaid("0");
      try {
        await downloadInvoicePdf(invoice);
      } catch (error) {
        setAuthError(`Invoice saved, but the PDF could not be downloaded: ${getErrorMessage(error)}`);
      }
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleShareInvoice(invoice: Invoice & { id: string }) {
    setAuthError("");
    try {
      const shared = await shareInvoicePdf(invoice);
      if (shared) return;

      await downloadInvoicePdf(invoice);
      const phone = invoice.customerPhone.replace(/\D/g, "");
      const whatsappUrl = new URL(phone ? `https://wa.me/${phone}` : "https://wa.me/");
      whatsappUrl.searchParams.set(
        "text",
        `Hello ${invoice.customerName}, please find invoice #${invoice.invoiceNumber} from MSA Home Solutions. Total: ${formatCurrency(invoice.total)}; paid: ${formatCurrency(invoice.paid)}; due: ${formatCurrency(invoice.due)}.`,
      );
      window.location.assign(whatsappUrl.toString());
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setAuthError(`Could not share the invoice: ${getErrorMessage(error)}`);
    }
  }

  function requestInvoiceDeletion(invoice: Invoice & { id: string }) {
    const confirmed = window.confirm(
      `Do you want to delete invoice #${invoice.invoiceNumber} for ${invoice.customerName}? Its linked payment history will also be deleted. This cannot be undone.`,
    );
    if (!confirmed) return;
    setDeleteError("");
    setDeletePassword("");
    setInvoiceToDelete(invoice);
  }

  function cancelInvoiceDeletion() {
    if (deletingInvoice) return;
    setInvoiceToDelete(null);
    setDeletePassword("");
    setDeleteError("");
  }

  async function handleDeleteInvoice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleteError("");
    if (!user?.email || !invoiceToDelete || !deletePassword) {
      setDeleteError("Enter your signed-in account password to continue.");
      return;
    }

    setDeletingInvoice(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, deletePassword);
      await reauthenticateWithCredential(user, credential);
      await deleteInvoiceAndPayments(invoiceToDelete.id);
      setInvoiceToDelete(null);
      setDeletePassword("");
      setAuthError("");
    } catch (error) {
      setDeleteError(getErrorMessage(error));
      setDeletePassword("");
    } finally {
      setDeletingInvoice(false);
    }
  }

  if (!authReady) {
    return <main className="loading-screen">MSA Home Solutions</main>;
  }

  if (user && !allowedEmails.includes(user.email?.toLowerCase() ?? "")) {
    void signOut(auth);
  }

  if (!user || !allowedEmails.includes(user.email?.toLowerCase() ?? "")) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="auth-brand">
            <div className="brand-mark">MSA</div>
            <span className="auth-brand-name">MSA Home Solutions</span>
          </div>
          <p className="eyebrow auth-eyebrow">INVOICE DESK</p>
          <h1>Welcome back.</h1>
          <p className="muted">Sign in to manage MSA Home Solutions invoices securely.</p>
          {!firebaseReady && <div className="notice">{firebaseConfigError}</div>}
          <form onSubmit={handleAuth} className="auth-form">
            <label>
              Email address
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              Password
              <span className="password-input-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  className="password-toggle"
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </span>
            </label>
            {authError && <p className="error-message">{authError}</p>}
            <button className="button button-primary full-width" disabled={loading || !firebaseReady}>
              {loading ? "Please wait…" : authMode === "signup" ? "Create account" : "Sign in"}
            </button>
          </form>
          <p className="switch-auth">
            {authMode === "signin" ? "New here?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => {
                setAuthError("");
                setAuthNotice("");
                setAuthMode(authMode === "signin" ? "signup" : "signin");
              }}
            >
              {authMode === "signin" ? "Create account" : "Sign in"}
            </button>
          </p>
          {authNotice && <p className="success-message">{authNotice}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="MSA Home Solutions home">
          <span className="brand-mark small">MSA</span>
          <span>MSA <b>HOME SOLUTIONS</b></span>
        </a>
        <div className="account">
          <div className="workspace-switch" aria-label="Application sections">
            <button className={workspace === "invoices" ? "workspace-tab active" : "workspace-tab"} onClick={() => setWorkspace("invoices")}>Invoices</button>
            <button className={workspace === "business" ? "workspace-tab active" : "workspace-tab"} onClick={() => setWorkspace("business")}>Business management</button>
          </div>
          <span className="account-email">{user.email}</span>
          <button className="button button-quiet" onClick={() => void signOut(auth)}>Sign out</button>
        </div>
      </header>

      {workspace === "business" ? (
        <section className="page-content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">MSA HOME SOLUTIONS</p>
              <h1>Business management</h1>
              <p className="muted">Manage customers, products, orders, stock, and collections.</p>
            </div>
          </div>
          <Suspense fallback={<div className="empty-state">Loading business management…</div>}>
            <DistributorWorkspace
              userEmail={user.email ?? ""}
              invoices={invoices}
              onDeleteInvoice={requestInvoiceDeletion}
              onInvoiceUpdated={(invoiceId, paidAmount, dueAmount) => {
                setInvoices((current) => current.map((invoice) =>
                  invoice.id === invoiceId
                    ? { ...invoice, paid: paidAmount, due: dueAmount }
                    : invoice,
                ));
              }}
            />
          </Suspense>
        </section>
      ) : <section className="page-content">
        <div className="page-heading">
          <div>
            <p className="eyebrow">YOUR BUSINESS AT A GLANCE</p>
            <h1>Invoices</h1>
            <p className="muted">Create, save and share your MSA Home Solutions bills.</p>
          </div>
          <button
            className="button button-primary"
            onClick={() => openInvoiceForm()}
          >
            <span className="plus">+</span> New invoice
          </button>
        </div>

        <div className="summary-card">
          <div className="summary-icon">₹</div>
          <div>
            <span className="summary-label">Invoices created</span>
            <strong>{invoices.length}</strong>
          </div>
          <span className="summary-note">Shared across both approved accounts</span>
        </div>

        {authError && <p className="error-message inline-error">{authError}</p>}
        <section className="invoice-section">
          <div className="section-title">
            <h2>Recent invoices</h2>
            <span>{invoices.length} total</span>
          </div>
          {invoiceLoading ? (
            <div className="empty-state">Loading your invoices…</div>
          ) : invoices.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">▤</div>
              <h3>No invoices yet</h3>
              <p>Your saved bills will show up here.</p>
              <button className="button button-outline" onClick={() => openInvoiceForm()}>Create your first invoice</button>
            </div>
          ) : (
            <div className="invoice-list">
              {invoices.map((invoice) => (
                <article className="invoice-row" key={invoice.id}>
                  <div className="invoice-symbol">IN</div>
                  <div className="invoice-main">
                    <strong>Invoice #{invoice.invoiceNumber}</strong>
                    <span>{invoice.customerName} · {formatDate(invoice.createdAt)}</span>
                  </div>
                  <div className="invoice-amount">
                    <strong>{formatCurrency(invoice.total)}</strong>
                    <span>{invoice.due > 0 ? `${formatCurrency(invoice.due)} due` : "Paid"}</span>
                  </div>
                  <div className="invoice-actions">
                    <button
                      className="button button-outline invoice-action-button"
                      onClick={() => openInvoiceForm(invoice)}
                    >
                      Edit
                    </button>
                    <button
                      className="button button-outline invoice-action-button danger-action"
                      onClick={() => requestInvoiceDeletion(invoice)}
                    >
                      Delete
                    </button>
                    <button
                      className="button button-outline invoice-action-button"
                      onClick={() => void handleShareInvoice(invoice)}
                    >
                      Share PDF
                    </button>
                    <button
                      className="button button-outline invoice-action-button"
                      onClick={() => {
                        void downloadInvoicePdf(invoice).catch((error: unknown) => {
                          setAuthError(`Could not download the PDF: ${getErrorMessage(error)}`);
                        });
                      }}
                    >
                      Download PDF
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>}

      {showForm && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeInvoiceForm();
        }}>
          <section className="invoice-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">MSA HOME SOLUTIONS</p>
                <h2 id="modal-title">{editingInvoice ? `Edit invoice #${editingInvoice.invoiceNumber}` : "Create invoice"}</h2>
              </div>
              <button className="close-button" disabled={saving} onClick={closeInvoiceForm} aria-label="Close">×</button>
            </div>
            <p className="modal-note">
              {editingInvoice
                ? "Update the customer or item details. Invoice number and payment history stay unchanged."
                : "Invoice number and current date/time will be added when you save."}
            </p>
            <form onSubmit={handleSaveInvoice}>
              <div className="customer-fields">
                <label>
                  Customer / business name
                  <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} required placeholder="e.g. Manish Electronics" />
                </label>
                <label>
                  Phone number <span className="optional">(optional)</span>
                  <input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="+91 84000 00000" />
                </label>
              </div>

              <div className="items-heading">
                <h3>Bill items</h3>
                <button type="button" className="text-button" onClick={() => setItems((current) => [...current, emptyItem()])}>+ Add item</button>
              </div>
              <div className="items-table">
                <div className="item-grid item-header">
                  <span>Description</span><span>Qty</span><span>Rate (incl. GST)</span><span>Amount</span><span />
                </div>
                {items.map((item, index) => (
                  <div className="item-grid item-entry" key={index}>
                    <label className="item-field item-description"><span className="mobile-field-label">Description</span><input aria-label="Item description" value={item.description} onChange={(event) => updateItem(index, { description: event.target.value })} placeholder="Product or service" required /></label>
                    <label className="item-field"><span className="mobile-field-label">Qty</span><input aria-label="Quantity" type="number" min="1" step="1" value={item.quantity} onChange={(event) => updateItem(index, { quantity: Number(event.target.value) })} required /></label>
                    <label className="item-field"><span className="mobile-field-label">Rate (incl. GST)</span><input aria-label="Rate including GST" type="number" min="0" step="0.01" value={item.rate || ""} onChange={(event) => updateItem(index, { rate: Number(event.target.value) })} placeholder="0.00" required /></label>
                    <strong className="item-amount">{formatCurrency(item.quantity * item.rate)}</strong>
                    <button type="button" className="remove-item" disabled={items.length === 1} aria-label="Remove item" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}>×</button>
                  </div>
                ))}
              </div>

              <div className="totals-box">
                <div><span>Total</span><strong>{formatCurrency(total)}</strong></div>
                {editingInvoice
                  ? <div><span>Paid to date</span><strong>{formatCurrency(editingInvoice.paid)}</strong></div>
                  : <label>Paid amount <input type="number" min="0" max={total} step="0.01" value={paid} onChange={(event) => setPaid(event.target.value)} /></label>}
                <div className="due-total"><span>Balance due</span><strong>{formatCurrency(Math.max(0, total - (editingInvoice?.paid ?? numericPaid)))}</strong></div>
              </div>
              {formError && <p className="error-message">{formError}</p>}
              <div className="modal-actions">
                <button type="button" className="button button-quiet" disabled={saving} onClick={closeInvoiceForm}>Cancel</button>
                <button className="button button-primary" disabled={saving}>{saving ? "Saving invoice…" : editingInvoice ? "Save changes & download PDF" : "Save & download PDF"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {invoiceToDelete && (
        <div className="modal-backdrop" role="presentation">
          <section className="invoice-modal delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CONFIRM DELETION</p>
                <h2 id="delete-title">Delete invoice #{invoiceToDelete.invoiceNumber}?</h2>
              </div>
              <button
                className="close-button"
                disabled={deletingInvoice}
                onClick={cancelInvoiceDeletion}
                aria-label="Close"
              >×</button>
            </div>
            <p className="modal-note">
              Enter the password for <strong>{user?.email}</strong>. The invoice and its linked payment history will be permanently deleted. Sales orders and stock records are not affected.
            </p>
            <form onSubmit={handleDeleteInvoice}>
              <label>
                Account password
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={deletePassword}
                  onChange={(event) => setDeletePassword(event.target.value)}
                />
              </label>
              {deleteError && <p className="error-message">{deleteError}</p>}
              <div className="modal-actions">
                <button type="button" className="button button-quiet" disabled={deletingInvoice} onClick={cancelInvoiceDeletion}>Cancel</button>
                <button className="button button-danger" disabled={deletingInvoice}>
                  {deletingInvoice ? "Verifying and deleting…" : "Verify password & delete"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    if ("code" in error && typeof error.code === "string" && ["auth/invalid-credential", "auth/wrong-password"].includes(error.code)) {
      return "Incorrect account password. The invoice was not deleted.";
    }

    if ("code" in error && error.code === "permission-denied") {
      return "Firestore access denied. Publish the latest Firestore rules and sign in with a verified approved account. Deletion also requires your current account password.";
    }

    switch (error.message) {
      case "Firebase: Error (auth/email-already-in-use).":
        return "An account already exists for this email. Please sign in.";
      case "Firebase: Error (auth/operation-not-allowed).":
        return "Email/Password sign-in is disabled. Enable it in Firebase Console under Authentication → Sign-in method.";
      case "Firebase: Error (auth/invalid-credential).":
        return "The email or password is incorrect.";
      case "Firebase: Error (auth/weak-password).":
        return "Password must be at least 6 characters.";
      case "Firebase: Error (auth/network-request-failed).":
        return "Check your network connection and try again.";
      default:
        return error.message.replace(/^Firebase:\s*/, "");
    }
  }
  return "Something went wrong. Please try again.";
}

export default App;
