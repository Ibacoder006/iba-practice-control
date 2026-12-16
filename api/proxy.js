/**
 * IBA PRACTICE CONTROL — Vercel Serverless Proxy (/api/proxy)
 * Maxfiy Google Apps Script Web App URL (GAS_WEBAPP_URL) ni server tomonda saqlaydi.
 */

function isValidGasUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const u = new URL(urlStr.trim());
    return u.protocol === 'https:' && (
      u.hostname === 'script.google.com' ||
      u.hostname === 'script.googleusercontent.com'
    );
  } catch (e) {
    return false;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    const gasUrl = String(process.env.GAS_WEBAPP_URL || '').trim();
    return res.status(200).json({
      ok: true,
      mode: 'VERCEL_PROXY',
      gasConfigured: isValidGasUrl(gasUrl)
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const gasUrl = String(process.env.GAS_WEBAPP_URL || '').trim();
  if (!isValidGasUrl(gasUrl)) {
    return res.status(503).json({
      ok: false,
      error: 'SERVER_CONFIG_ERROR: Vercel Environment Variables bo‘limida GAS_WEBAPP_URL sozlanmagan yoki noto‘g‘ri.'
    });
  }

  let bodyText = '';
  try {
    if (typeof req.body === 'string') {
      bodyText = req.body;
    } else if (Buffer.isBuffer(req.body)) {
      bodyText = req.body.toString('utf8');
    } else if (req.body && typeof req.body === 'object') {
      bodyText = JSON.stringify(req.body);
    } else {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      bodyText = Buffer.concat(chunks).toString('utf8');
    }
    JSON.parse(bodyText || '{}');
  } catch (err) {
    return res.status(400).json({ ok: false, error: 'Noto‘g‘ri JSON so‘rov formati.' });
  }

  try {
    const upstream = await fetch(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: bodyText,
      redirect: 'follow',
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined
    });

    const text = await upstream.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return res.status(502).json({
        ok: false,
        error: 'Apps Script kutilmagan javob qaytardi (HTTP ' + upstream.status + '). Deploy sozlamasini tekshiring (Who has access: Anyone).'
      });
    }

    return res.status(200).json(parsed);
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return res.status(isTimeout ? 504 : 502).json({
      ok: false,
      error: (isTimeout ? 'Apps Script javobi kechikdi: ' : 'Apps Script serveriga ulanib bo‘lmadi: ') +
        (err && err.message ? err.message : String(err))
    });
  }
};
