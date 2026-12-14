import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const app = getApps().length === 0 ? initializeApp() : getApp();
const databaseId = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-5de75995-0a78-4698-9022-8d660227c962';

export const adminApp = app;
export const adminAuth = getAuth(app);
export const adminDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
export const BOOTSTRAP_ADMIN_EMAIL = 'ngassaulrich17@gmail.com';
