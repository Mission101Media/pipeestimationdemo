async function saveToSupabase(payload) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return { stored: false, reason: "Supabase environment variables are not configured." };
  }

  const response = await fetch(`${url}/rest/v1/projects`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      name: payload.project?.name || "Untitled Utility Estimate",
      region: payload.project?.region || "",
      due_date: payload.project?.dueDate || null,
      estimate_data: payload,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.message || "Supabase project save failed.");
  }

  return { stored: true, project: Array.isArray(data) ? data[0] : data };
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST to save a project." });
    return;
  }

  try {
    const result = await saveToSupabase(req.body || {});
    res.status(200).json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};
