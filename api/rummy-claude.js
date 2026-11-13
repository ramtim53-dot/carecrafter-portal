// Vercel serverless function for Rummy Helper.
// The page sends { prompt, image? } here; this file asks Claude with YOUR key,
// which lives only in Vercel's settings (ANTHROPIC_API_KEY), never in the page.
//
// Vercel settings (Project -> Settings -> Environment Variables):
//   ANTHROPIC_API_KEY  your Anthropic API key
//   RUMMY_PASSCODE     any passcode you choose; type the same one in the app's Setup screen
//   RUMMY_MODEL        optional, defaults to claude-opus-5-5
//
// Written as CommonJS (require / module.exports) to match the other files in /api.
const Anthropic = require("@anthropic-ai/sdk");

const client = new Anthropic(); // reads ANTHROPIC_API_KEY

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "post_only" });

  const pass = process.env.RUMMY_PASSCODE;
  if (!pass || req.headers["x-rummy-pass"] !== pass) {
    return res.status(401).json({ error: "bad_pass" });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const { prompt, image } = body;
  if (typeof prompt !== "string" || !prompt || prompt.length > 20000) {
    return res.status(400).json({ error: "bad_request" });
  }
  if (image != null && (typeof image !== "string" || image.length > 4_000_000)) {
    return res.status(400).json({ error: "image_rejected" });
  }

  const content = [];
  if (image) {
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } });
  }
  content.push({ type: "text", text: prompt });

  try {
    const msg = await client.beta.messages.create({
      model: process.env.RUMMY_MODEL || "claude-opus-5-5",
      max_tokens: 16000,
      // If the main model declines, the API retries on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      messages: [{ role: "user", content }],
    });
    if (msg.stop_reason === "refusal") return res.status(422).json({ error: "refused" });
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    return res.status(200).json({ text });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "rate_limited" });
    if (error instanceof Anthropic.AuthenticationError) return res.status(500).json({ error: "server_key" });
    if (error instanceof Anthropic.BadRequestError) return res.status(400).json({ error: "image_rejected" });
    if (error instanceof Anthropic.APIError) return res.status(502).json({ error: "upstream_error" });
    return res.status(500).json({ error: "upstream_error" });
  }
};

function safeParse(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
