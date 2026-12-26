# MSA Home Solutions Invoicing

A private invoice app for MSA Home Solutions with email/password sign-in, shared Firestore storage, sequential invoice numbers, and downloadable PDF invoices.

## Setup

1. Install Node.js 20 or newer.
2. In the Firebase project **Msa-home-solution**, enable **Authentication → Sign-in method → Email/Password** and create a **Cloud Firestore** database.
3. Copy `.env.example` to `.env.local` and fill in the web app configuration from **Firebase Console → Project settings → Your apps**. The project ID alone is not enough to connect a web app; the API key, auth domain, and app ID are also needed.
4. Install and start the app:

   ```sh
   npm install
   npm run dev
   ```

5. Deploy `firestore.rules` to the same Firebase project (Firebase CLI):

   ```sh
   firebase use <your-firebase-project-id>
   firebase deploy --only firestore:rules
   ```

Only `amiitkumar.it@gmail.com` and `sumiitkumar.it@gmail.com` can use the app. Each person must create an account with their own email and password; signing up opens the invoice form. Both approved accounts see the same saved invoices. The business-management workspace uses these same approved accounts and does not alter existing login credentials.

## Invoice behavior

- Invoice numbers are assigned atomically from a shared Firestore counter (`00001`, `00002`, …).
- A saved invoice and its counter update are committed together; the invoice stores a Firestore timestamp.
- Use **Download PDF** on a saved invoice to create a printable A4 invoice matching the supplied MSA Home Solutions bill layout.
- Use **Share PDF** on a saved invoice to share the PDF through the device share sheet (choose WhatsApp). Browsers without PDF sharing support download the PDF and open WhatsApp with a prepared message; attach the downloaded PDF manually.
- Use **Edit** on a saved invoice to update its customer details or items. Invoice number, creation date, and recorded payments stay unchanged; the outstanding balance is recalculated, and the edited invoice PDF is downloaded.
- The PDF includes the date and time; amounts are calculated from quantity × inclusive-GST rate, with paid and due totals.

Do not commit `.env.local`. Firebase web configuration is intended for client apps, but access to invoice data is protected by the deployed Firestore rules.

## Business management workspace

The **Business management** tab adds Firestore-backed product, electrician/counter, company-purchase, order, stock, and invoice-payment screens. It uses separate collections and keeps the existing `invoices` records, invoice-number counter, login, and invoice PDF flow in place.

- Product opening stock is recorded as a stock movement. Available stock is on-hand stock minus reserved stock.
- Confirming a draft order reserves stock in a Firestore transaction. Partial dispatch decrements on-hand and reserved quantities together; cancellation releases only the remaining reservation.
- Company purchase records support partial receiving. Stock changes only when received quantities are posted.
- Accepted customer returns, returns to the company, and manual adjustments are recorded in the stock movement ledger with the acting account and timestamp. Stock operations prevent dispatch/adjustments from taking physical stock below reserved stock.
- Invoice payments are recorded as separate payment records and update only the invoice's paid and due fields. Existing invoice details remain unchanged.
- Product and stock-ledger exports are CSV files, which can be opened in spreadsheet software.
- Invoices can be deleted after a confirmation prompt and re-entering the signed-in Firebase account password. Deletion also removes that invoice's linked payment records; sales orders and stock movements are preserved. No shared or hardcoded deletion PIN is used.

After deploying the updated `firestore.rules`, both approved users have owner-level access. Employee accounts/role administration, Firebase Storage product images, scheduled backups, GST-specific invoice series and credit notes, and expanded sales/reporting exports are not configured by this client-only app. Those require additional identity, business/tax, or backend setup and are not represented as working features here.
