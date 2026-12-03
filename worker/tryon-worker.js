/* RYTHAM Virtual Try-On Proxy — Cloudflare Worker
   Supports both Replicate (cuuupid/idm-vton) and FASHN.ai (tryon-v1.6).
   Verifies Firebase Auth ID token so only the verified RYTHAM admin can generate try-on images. */

const ADMIN_EMAIL = 'aanandh.chand@gmail.com';
const IDM_VTON_VERSION = '0513734a452173b8173e907e3a59d19a36266e55b48528559432bd21c7d7e985';

function corsHeaders(origin) {
  const ok = !origin
    || origin === 'https://heyrytham.in'
    || origin === 'https://www.heyrytham.in'
    || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': ok && origin ? origin : 'https://heyrytham.in',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json' }, corsHeaders(origin)),
  });
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

async function fetchAsDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch generated image (' + res.status + ')');
  const mime = res.headers.get('Content-Type') || 'image/png';
  const buf = await res.arrayBuffer();
  return 'data:' + mime + ';base64,' + toBase64(buf);
}

async function verifyAdmin(request, env) {
  const hdr = request.headers.get('Authorization') || '';
  const m = hdr.match(/^Bearer\s+(.+)$/i);
  if (!m) return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  const apiKey = env.FIREBASE_WEB_API_KEY;
  if (!apiKey) return { ok: false, status: 500, error: 'Worker missing FIREBASE_WEB_API_KEY.' };

  const res = await fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: m[1] }) }
  );
  if (!res.ok) return { ok: false, status: 401, error: 'Invalid or expired admin sign-in token.' };
  const data = await res.json();
  const user = data && data.users && data.users[0];
  if (!user || String(user.email || '').toLowerCase() !== ADMIN_EMAIL || !user.emailVerified) {
    return { ok: false, status: 403, error: 'Unauthorized: verified admin account required.' };
  }
  return { ok: true, user };
}

function pickProvider(env, requested) {
  if (requested === 'fashn' && env.FASHN_API_KEY) return 'fashn';
  if (requested === 'replicate' && env.REPLICATE_API_TOKEN) return 'replicate';
  if (env.FASHN_API_KEY) return 'fashn';
  if (env.REPLICATE_API_TOKEN) return 'replicate';
  return null;
}

async function startJob(body, env) {
  const provider = pickProvider(env, body.provider);
  if (!provider) {
    return { status: 503, body: { error: 'No VTON API secret configured. Set FASHN_API_KEY or REPLICATE_API_TOKEN via wrangler secret put.' } };
  }
  const { modelImage, garmentImage, category, garmentDes, garmentPhotoType } = body;
  if (!modelImage || !garmentImage) {
    return { status: 400, body: { error: 'Both modelImage and garmentImage are required.' } };
  }

  if (provider === 'fashn') {
    const cat = category === 'one-pieces' ? 'one-pieces' : category === 'bottoms' ? 'bottoms' : 'tops';
    const res = await fetch('https://api.fashn.ai/v1/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + env.FASHN_API_KEY,
      },
      body: JSON.stringify({
        model_name: 'tryon-v1.6',
        inputs: {
          model_image: modelImage,
          garment_image: garmentImage,
          category: cat,
          mode: 'balanced',
          garment_photo_type: garmentPhotoType || 'auto',
        },
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      return { status: res.status || 502, body: { error: data.error || data.detail || 'FASHN run failed' } };
    }
    return { status: 200, body: { provider: 'fashn', id: data.id } };
  }

  /* Replicate: cuuupid/idm-vton */
  const repCat = category === 'dresses' ? 'dresses' : category === 'lower_body' ? 'lower_body' : 'upper_body';
  const res = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + env.REPLICATE_API_TOKEN,
    },
    body: JSON.stringify({
      version: IDM_VTON_VERSION,
      input: {
        human_img: modelImage,
        garm_img: garmentImage,
        garment_des: garmentDes || 'short sleeve crewneck t-shirt',
        category: repCat,
        steps: 30,
        seed: 42,
        crop: false,
      },
    }),
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    return { status: res.status || 502, body: { error: data.error || data.detail || 'Replicate prediction failed' } };
  }
  return { status: 200, body: { provider: 'replicate', id: data.id } };
}

async function pollJob(provider, id, env) {
  if (!id) return { status: 400, body: { error: 'Missing prediction id.' } };
  const p = pickProvider(env, provider);
  if (!p) return { status: 503, body: { error: 'VTON provider not configured.' } };

  if (p === 'fashn') {
    const res = await fetch('https://api.fashn.ai/v1/status/' + encodeURIComponent(id), {
      headers: { 'Authorization': 'Bearer ' + env.FASHN_API_KEY },
    });
    const data = await res.json();
    if (!res.ok) return { status: res.status, body: { error: data.error || 'FASHN status error' } };
    if (data.status === 'completed' || data.status === 'succeeded') {
      const outUrl = Array.isArray(data.output) ? data.output[0] : data.output;
      const dataUrl = outUrl ? await fetchAsDataUrl(outUrl) : null;
      return { status: 200, body: { provider: 'fashn', status: 'succeeded', imageUrl: outUrl, dataUrl } };
    }
    if (data.status === 'failed') {
      return { status: 200, body: { provider: 'fashn', status: 'failed', error: (data.error && data.error.message) || data.error || 'Generation failed' } };
    }
    return { status: 200, body: { provider: 'fashn', status: data.status || 'processing' } };
  }

  /* Replicate */
  const res = await fetch('https://api.replicate.com/v1/predictions/' + encodeURIComponent(id), {
    headers: { 'Authorization': 'Bearer ' + env.REPLICATE_API_TOKEN },
  });
  const data = await res.json();
  if (!res.ok) return { status: res.status, body: { error: data.detail || data.error || 'Replicate status error' } };
  if (data.status === 'succeeded') {
    const outUrl = Array.isArray(data.output) ? data.output[0] : data.output;
    const dataUrl = outUrl ? await fetchAsDataUrl(outUrl) : null;
    return { status: 200, body: { provider: 'replicate', status: 'succeeded', imageUrl: outUrl, dataUrl } };
  }
  if (data.status === 'failed' || data.status === 'canceled') {
    return { status: 200, body: { provider: 'replicate', status: 'failed', error: data.error || 'Generation failed' } };
  }
  return { status: 200, body: { provider: 'replicate', status: data.status || 'processing' } };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const auth = await verifyAdmin(request, env);
    if (!auth.ok) return json({ error: auth.error }, auth.status, origin);

    try {
      const url = new URL(request.url);
      if (request.method === 'POST') {
        const body = await request.json();
        const r = await startJob(body, env);
        return json(r.body, r.status, origin);
      }
      if (request.method === 'GET') {
        const r = await pollJob(url.searchParams.get('provider'), url.searchParams.get('id'), env);
        return json(r.body, r.status, origin);
      }
      return json({ error: 'Method not allowed' }, 405, origin);
    } catch (err) {
      return json({ error: err && err.message ? err.message : 'Worker error' }, 500, origin);
    }
  },
};
