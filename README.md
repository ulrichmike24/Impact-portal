# AlliancePro — Portail de Réseau Professionnel Full-Stack

Plateforme internationale bilingue (**Français par défaut** / **Anglais**) construite avec React, Vite, TypeScript, Tailwind CSS, React Hook Form, Zod, Firebase Authentication, Cloud Firestore, Firebase Cloud Storage et Firebase Cloud Functions (2e génération).

## Architecture du Projet

- `src/` : Application frontend React + Vite + TypeScript (portail public, authentification, onboarding en 10 étapes, espaces Professionnel, Entrepreneur, Entreprise et Super Admin).
- `functions/` : Backend Node.js 22 + TypeScript + Firebase Cloud Functions 2nd Gen + Express + Zod + Firebase Admin SDK (vérification de tokens JWT, Custom Claims, transactions, modération, journal d’audit).
- `firestore.rules` & `storage.rules` : Règles de sécurité strictes (refus par défaut, vérification d’e-mail, validation des schémas, contrôle de propriété et d’accès multi-rôles).
- `firebase-blueprint.json` & `security_spec.md` : Modèle de données complet et spécification des invariants de sécurité.

## Configuration Firebase requise

1. **Authentification E-mail / Mot de passe** :
   - La connexion Google fonctionne immédiatement.
   - Pour activer l’inscription/connexion par e-mail et mot de passe, activez le fournisseur **Email/Password** dans *Firebase Console > Authentication > Sign-in method* pour le projet `impact-connect-icc`.
2. **Cloud Functions (2e génération) & Cloud Storage** :
   - Les règles Firestore sont déjà déployées.
   - Le déploiement des Cloud Functions (`functions/`) et des règles Storage (`storage.rules`) nécessite le passage du projet Firebase au forfait **Blaze** (Pay-as-you-go).
3. **Accès Super Administrateur initial** :
   - Connectez-vous avec l’adresse vérifiée `ngassaulrich17@gmail.com` pour accéder à `/admin` et initialiser le catalogue de référence en un clic.

## Commandes de développement et tests

```bash
# Installer les dépendances frontend
npm install

# Lancer les tests unitaires Vitest
npm test

# Vérifier le typage TypeScript et construire le frontend
npm run lint
npm run build

# Valider les règles de sécurité Firestore avec ESLint
npx eslint firestore.rules

# Tester les règles Firestore avec l’émulateur local (nécessite @firebase/rules-unit-testing)
firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"

# Compiler et déployer les Cloud Functions (sur projet Blaze)
cd functions && npm install && npm run build
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```
