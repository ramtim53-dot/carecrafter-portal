// Care Crafter SMS API — Telnyx proxy. The key stays in Vercel, never in the page.
// Vercel -> Settings -> Environment Variables:
//   TELNYX_API_KEY  your Telnyx API key
//   TELNYX_FROM     your Telnyx number, like +14125551234
//   SMS_PASSCODE    a passcode you make up; the portal asks for it before sending
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // Strip spaces, line breaks and quotes that often come along when pasting.
  const key = (process.env.TELNYX_API_KEY || '').replace(/[\s"']/g, '').replace(/^Bearer/i, '');
  const from = process.env.TELNYX_FROM;
  const pass = process.env.SMS_PASSCODE;
  if (!key || !from || !pass) {
    return res.status(500).json({ success: false, error: 'Texting is not set up in Vercel yet' });
  }
  if (req.headers['x-sms-pass'] !== pass) {
    return res.status(401).json({ success: false, error: 'Wrong texting passcode' });
  }

  // Only reached with the right passcode. Describes the shape, never the key itself.
  if (!key.startsWith('KEY') || !key.includes('_')) {
    return res.status(500).json({ success: false, error: 'The saved API key is not a full Telnyx key (' + key.length + ' characters, ' +
      (key.startsWith('KEY') ? 'starts with KEY but the secret part after _ is missing' : 'does not start with KEY') + ')' });
  }

  const { to, message } = req.body || {};
  if (typeof to !== 'string' || typeof message !== 'string' || !message.trim() || message.length > 1000) {
    return res.status(400).json({ success: false, error: 'Missing or too long message' });
  }
  let digits = to.replace(/\D/g, '');
  if (digits.length === 10) digits = '1' + digits;
  if (!/^1\d{10}$/.test(digits)) {
    return res.status(400).json({ success: false, error: 'Use a US phone number' });
  }

  try {
    const r = await fetch('https://api.telnyx.com/v2/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: from, to: '+' + digits, text: message })
    });
    const data = await r.json();
    if (r.ok) return res.status(200).json({ success: true, id: data.data && data.data.id });
    const err = data.errors && data.errors[0];
    return res.status(400).json({ success: false, error: (err && (err.detail || err.title)) || 'Telnyx error' });
  } catch (e) {
    return res.status(500).json({ success: false, error: 'Could not reach Telnyx' });
  }
};
