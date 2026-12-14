"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BOOTSTRAP_ADMIN_EMAIL = exports.adminDb = exports.adminAuth = exports.adminApp = void 0;
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const firestore_1 = require("firebase-admin/firestore");
const app = (0, app_1.getApps)().length === 0 ? (0, app_1.initializeApp)() : (0, app_1.getApp)();
const databaseId = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-5de75995-0a78-4698-9022-8d660227c962';
exports.adminApp = app;
exports.adminAuth = (0, auth_1.getAuth)(app);
exports.adminDb = databaseId ? (0, firestore_1.getFirestore)(app, databaseId) : (0, firestore_1.getFirestore)(app);
exports.BOOTSTRAP_ADMIN_EMAIL = 'ngassaulrich17@gmail.com';
//# sourceMappingURL=firebase.js.map