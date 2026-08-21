import "server-only";
import type { ScoreEvent } from "./types";

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id: string;
  token_uri?: string;
};

const encoder = new TextEncoder();
const firebaseScopes = [
  "https://www.googleapis.com/auth/datastore",
  "https://www.googleapis.com/auth/firebase.database",
  "https://www.googleapis.com/auth/userinfo.email"
];
const defaultTokenUri = "https://oauth2.googleapis.com/token";

function base64Url(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function encodeJson(value: object) {
  return base64Url(encoder.encode(JSON.stringify(value)));
}

function pemToBytes(pem: string) {
  const base64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function createAccessToken(serviceAccount: ServiceAccount) {
  const tokenUri = serviceAccount.token_uri ?? defaultTokenUri;
  const now = Math.floor(Date.now() / 1000);
  const unsignedJwt = [
    encodeJson({ alg: "RS256", typ: "JWT" }),
    encodeJson({
      iss: serviceAccount.client_email,
      scope: firebaseScopes.join(" "),
      aud: tokenUri,
      iat: now,
      exp: now + 3600
    })
  ].join(".");

  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(serviceAccount.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    encoder.encode(unsignedJwt)
  );
  const assertion = `${unsignedJwt}.${base64Url(new Uint8Array(signature))}`;
  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });

  if (!response.ok) {
    throw new Error(`Google OAuth token request failed: ${await response.text()}`);
  }

  const payload = await response.json() as { access_token?: string };
  if (!payload.access_token) throw new Error("Google OAuth token response did not include an access token.");
  return payload.access_token;
}

function getServiceAccount() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawServiceAccount) return null;
  return JSON.parse(rawServiceAccount) as ServiceAccount;
}

export async function writeMatchToRtdb(event: ScoreEvent): Promise<"rtdb" | "not-configured"> {
  const databaseUrl = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL;
  const serviceAccount = getServiceAccount();
  if (!databaseUrl || !serviceAccount) return "not-configured";

  const accessToken = await createAccessToken(serviceAccount);
  const path = ["matches", event.matchId, "events"].map(encodeURIComponent).join("/");
  const response = await fetch(`${databaseUrl.replace(/\/$/, "")}/${path}.json`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json"
    },
    body: JSON.stringify(event)
  });

  if (!response.ok) {
    throw new Error(`RTDB REST write failed: ${await response.text()}`);
  }

  return "rtdb";
}

export async function writeMatchToFirestore(event: ScoreEvent): Promise<"firestore" | "not-configured"> {
  const serviceAccount = getServiceAccount();
  if (!serviceAccount) return "not-configured";

  const accessToken = await createAccessToken(serviceAccount);
  const documentPath = ["matches", event.matchId, "events", event.id]
    .map(encodeURIComponent)
    .join("/");
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(serviceAccount.project_id)}/databases/(default)/documents/${documentPath}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        fields: {
          id: { stringValue: event.id },
          matchId: { stringValue: event.matchId },
          minute: { integerValue: String(event.minute) },
          home: { integerValue: String(event.home) },
          away: { integerValue: String(event.away) },
          label: { stringValue: event.label },
          at: { stringValue: event.at }
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Firestore REST write failed: ${await response.text()}`);
  }

  return "firestore";
}