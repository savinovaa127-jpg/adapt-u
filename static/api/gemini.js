export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on Vercel" });
  }

  const rawModel = (req.body && req.body.model) || "gemini-3.5-flash-lite";
  const requestedModel =
    rawModel === "gemini-2.5-flash-lite" || rawModel === "gemini-2.5-flash"
      ? "gemini-3.5-flash-lite"
      : rawModel;

  const payload = req.body && req.body.payload;
  const modelsToTry = Array.from(
    new Set([requestedModel, "gemini-3.5-flash-lite"])
  );

  let lastStatus = 500;
  let lastData = { error: "Unknown error" };

  try {
    for (const model of modelsToTry) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json();

      if (response.ok) {
        return res.status(200).json(data);
      }

      lastStatus = response.status;
      lastData = data;

      if (response.status === 503 || response.status === 429 || response.status === 404 || response.status === 400) {
        continue;
      }

      return res.status(response.status).json(data);
    }

    return res.status(lastStatus).json(lastData);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
