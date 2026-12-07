export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on Vercel" });
  }

  const requestedModel = (req.body && req.body.model) || "gemini-2.5-flash";
  const payload = req.body && req.body.payload;

  // Список моделей по очереди: если первая перегружена, пробуем следующую
  const modelsToTry = Array.from(
    new Set([requestedModel, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"])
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

      // Если перегрузка (503) или лимит запросов (429) — пробуем следующую модель
      if (response.status === 503 || response.status === 429) {
        continue;
      }

      // При других ошибках (например, неверный формат запроса) сразу возвращаем ответ
      return res.status(response.status).json(data);
    }

    return res.status(lastStatus).json(lastData);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
