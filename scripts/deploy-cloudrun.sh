#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="gen-lang-client-0689889677"
REGION="europe-west2"
SERVICE_NAME="nyvora"

echo "=== Deploying Nyvora to Google Cloud Run ($PROJECT_ID / $REGION) ==="

gcloud config set project "$PROJECT_ID"

gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  --project "$PROJECT_ID"

# Build & deploy container from Dockerfile (never bundles local .env or secrets)
# Note: --max-instances=1 keeps the temporary SQLite payment ledger consistent on a single instance
# until payments are migrated to FD53 / Cloud SQL / Firestore.
gcloud run deploy "$SERVICE_NAME" \
  --source . \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --min-instances 1 \
  --max-instances 1 \
  --memory 1Gi \
  --cpu 1 \
  --set-env-vars "NODE_ENV=production,APP_URL=https://nyvora.com.ng,PUBLIC_WEBHOOK_BASE_URL=https://nyvora.com.ng,PUBLIC_WEBHOOK_VERIFIED=true,PAYMENT_BACKEND_PROVIDER=aistudio,PAYMENT_SQLITE_PATH=/app/data/nyvora-payments.db,BACKEND_MODE=fd53,VITE_BACKEND_MODE=fd53,FD53_BASE_URL=https://fd53cloud-app.fly.dev/v1"

SERVICE_URL="$(gcloud run services describe "$SERVICE_NAME" --project "$PROJECT_ID" --region "$REGION" --format 'value(status.url)')"
echo ""
echo "Cloud Run Service URL: $SERVICE_URL"
echo "Verify health: curl -s $SERVICE_URL/healthz"
echo ""
echo "IMPORTANT: Attach your server-side secrets in Cloud Run -> Edit & Deploy New Revision -> Variables & Secrets:"
echo "  PAYSTACK_SECRET_KEY, PAYSTACK_WEBHOOK_SECRET, AFRIEX_API_KEY, AFRIEX_WEBHOOK_PUBLIC_KEY, AFRIEX_WEBHOOK_SECRET, FD53_API_KEY, GEMINI_API_KEY, OWNER_EMAILS"
