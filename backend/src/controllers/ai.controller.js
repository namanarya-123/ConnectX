const GEMINI_MODEL = "gemini-3.6-flash";
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

// Small helper to call Gemini's generateContent endpoint.
// `systemInstruction` is optional; `contents` follows Gemini's
// { role: "user" | "model", parts: [{ text }] } shape.
async function callGemini({ systemInstruction, contents }) {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
        throw Object.assign(new Error("AI feature is not configured on the server (missing GEMINI_API_KEY)"), { status: 500 });
    }

    const body = {
        contents,
        ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
    };

    const response = await fetch(`${GEMINI_API_URL}?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const errText = await response.text();
        console.error("Gemini API error:", errText);
        throw Object.assign(new Error("The AI request failed"), { status: 502 });
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
    return text;
}

// POST /api/v1/ai/summarize
// body: { messages: [{ sender: string, data: string }, ...] }
export const summarizeChat = async (req, res) => {
    try {
        const { messages } = req.body;

        if (!Array.isArray(messages) || messages.length === 0) {
            return res.status(400).json({ message: "No chat messages to summarize" });
        }

        const transcript = messages
            .map((m) => `${m.sender}: ${m.data}`)
            .join("\n");

        const prompt = `You are summarizing the in-call chat log of a video meeting.
Given the chat messages below, produce:
1. A short 2-4 sentence summary of what was discussed.
2. A bulleted list of key points.
3. A bulleted list of action items with owners if mentioned (write "No action items" if none apply).

Chat log:
${transcript}

Respond in plain text with three sections titled exactly "Summary:", "Key Points:", and "Action Items:".`;

        const summary = await callGemini({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
        });

        return res.status(200).json({ summary: summary || "No summary generated." });
    } catch (e) {
        console.error(e);
        return res.status(e.status || 500).json({ message: e.message || "Something went wrong generating the summary" });
    }
};

// POST /api/v1/ai/ask
// body: { question: string, history?: [{ role: "user" | "assistant", text: string }] }
// Lets anyone in a live meeting ask a question and get an AI answer, without
// interrupting the meeting chat. `history` is optional prior Q&A turns from
// this same session, used to keep short follow-up questions coherent.
export const askAssistant = async (req, res) => {
    try {
        const { question, history } = req.body;

        if (!question || typeof question !== "string" || !question.trim()) {
            return res.status(400).json({ message: "A question is required" });
        }

        // Gemini uses "model" instead of "assistant" for the AI's turns.
        const priorTurns = Array.isArray(history)
            ? history.slice(-6).map((h) => ({
                  role: h.role === "assistant" ? "model" : "user",
                  parts: [{ text: h.text }],
              }))
            : [];

        const answer = await callGemini({
            systemInstruction: "You are a helpful AI assistant embedded in a live video meeting. Participants may ask you questions while the call is running. Answer clearly and concisely so it is easy to read on the side of a video call.",
            contents: [...priorTurns, { role: "user", parts: [{ text: question }] }],
        });

        return res.status(200).json({ answer: answer || "I couldn't come up with an answer." });
    } catch (e) {
        console.error(e);
        return res.status(e.status || 500).json({ message: e.message || "Something went wrong answering the question" });
    }
};