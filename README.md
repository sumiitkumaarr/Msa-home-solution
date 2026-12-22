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

Only `amiitkumar.it@gmail.com` and `sumiitkumar.it@gmail.com` can use the app. Each person must create an account with their own email and password; signing up opens the invoice form. Both approved accounts see the same saved invoices.

## Invoice behavior

- Invoice numbers are assigned atomically from a shared Firestore counter (`00001`, `00002`, …).
- A saved invoice and its counter update are committed together; the invoice stores a Firestore timestamp.
- Use **Download PDF** on a saved invoice to create a printable A4 invoice matching the supplied MSA Home Solutions bill layout.
- Use **Share PDF** on a saved invoice to share the PDF through the device share sheet (choose WhatsApp). Browsers without PDF sharing support download the PDF and open WhatsApp with a prepared message; attach the downloaded PDF manually.
- The PDF includes the date and time; amounts are calculated from quantity × inclusive-GST rate, with paid and due totals.

Do not commit `.env.local`. Firebase web configuration is intended for client apps, but access to invoice data is protected by the deployed Firestore rules.
