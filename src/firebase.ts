import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const requiredConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const missingConfig = Object.entries(requiredConfig)
  .filter(([, value]) => !value)
  .map(([key]) => key);

export const firebaseReady = missingConfig.length === 0;
export const firebaseConfigError = missingConfig.length
  ? `Firebase setup incomplete. Add these values to .env.local: ${missingConfig.join(", ")}`
  : "";

const app = initializeApp({
  apiKey: requiredConfig.apiKey || "missing-api-key",
  authDomain: requiredConfig.authDomain || "missing.firebaseapp.com",
  projectId: requiredConfig.projectId || "missing-project",
  storageBucket: requiredConfig.storageBucket || "missing.appspot.com",
  messagingSenderId: requiredConfig.messagingSenderId || "missing-sender",
  appId: requiredConfig.appId || "missing-app",
});

export const auth = getAuth(app);
export const db = getFirestore(app);
