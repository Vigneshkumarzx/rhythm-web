# RYTHAM AI Virtual Try-On Worker

This Cloudflare Worker proxies Virtual Try-On requests from `admin.html` so your API key stays secret and only your verified admin account (`aanandh.chand@gmail.com`) can trigger generations.

It supports **both**:
- **FASHN AI** (`tryon-v1.6`) — best garment/stripe/crop-top realism (~$0.075/image)
- **Replicate** (`cuuupid/idm-vton`) — pay-as-you-go (~$0.02–$0.05/image)

## 1-Minute Setup

1. Install / run Wrangler from inside `worker/`:
   ```bash
   cd worker
   npx wrangler login
   ```
2. Add your API key (either one or both — FASHN is preferred if both are set):
   ```bash
   npx wrangler secret put REPLICATE_API_TOKEN
   # or:
   npx wrangler secret put FASHN_API_KEY
   ```
3. Deploy:
   ```bash
   npx wrangler deploy
   ```
4. Copy the deployed `https://rytham-tryon-proxy.<your-subdomain>.workers.dev` URL and paste it into **AI Virtual Try-On Endpoint** inside `admin.html` (or set `DEFAULT_TRYON_API` in `rytham-cloud.js`).
