import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { readEnvironment, requireEnvironment } from "./env.js";

let app: App | undefined;
let firestore: Firestore | undefined;
const APP_NAME = "tamlois-netlify";

type ParsedServiceAccount = ServiceAccount & { projectId: string };

function parseServiceAccount(raw: string): ParsedServiceAccount {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.");
  }
  if (!value || typeof value !== "object")
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is invalid.");
  const record = value as Record<string, unknown>;
  const projectId = String(record.project_id ?? record.projectId ?? "").trim();
  const clientEmail = String(
    record.client_email ?? record.clientEmail ?? "",
  ).trim();
  const privateKey = String(
    record.private_key ?? record.privateKey ?? "",
  ).replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey)
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key.",
    );
  return { projectId, clientEmail, privateKey };
}

function initializeProductionApp() {
  const serviceAccount = parseServiceAccount(
    requireEnvironment("FIREBASE_SERVICE_ACCOUNT_JSON"),
  );
  return initializeApp(
    {
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId,
    },
    APP_NAME,
  );
}

export function firebaseAdminApp() {
  if (app) return app;
  const existing = getApps().find((candidate) => candidate.name === APP_NAME);
  if (existing) {
    app = existing;
    return app;
  }

  const emulatorProjectId = readEnvironment("GCLOUD_PROJECT") ?? "demo-tamlois-payments";
  app = process.env.FIRESTORE_EMULATOR_HOST
    ? initializeApp({ projectId: emulatorProjectId }, APP_NAME)
    : initializeProductionApp();
  return app;
}

export function serverFirestore() {
  if (firestore) return firestore;
  firestore = getFirestore(firebaseAdminApp());
  firestore.settings({ ignoreUndefinedProperties: true });
  return firestore;
}

export function serverAuth() {
  return getAuth(firebaseAdminApp());
}

export function firebaseAdminProjectId() {
  const projectId = firebaseAdminApp().options.projectId?.trim();
  if (!projectId)
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON does not provide a Firebase project ID.",
    );
  return projectId;
}

export function serverAppCheck() {
  return getAppCheck(firebaseAdminApp());
}
