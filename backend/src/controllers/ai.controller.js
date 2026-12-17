const GEMINI_MODEL = "gemini-3.6-flash";
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;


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

    // Gemini response JSON format mein return karta hai
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
    return text;
}


export const summarizeChat = async (req, res) => {
    try {
        const { messages } = req.body;

        if (!Array.isArray(messages) || messages.length === 0) {
            return res.status(400).json({ message: "No chat messages to summarize" });
        }

        const transcript = messages
            .map((m) => `${m.sender}: ${m.data}`)
            .join("\n");
            // map() har object ko text mein convert karta hai.
            // join("\n") sabhi lines ko newline se combine karta hai.
// {
//   "messages": [
//     {
//       "sender": "Jyoti",
//       "data": "We are developing a video conferencing application."
//     },
//     {
//       "sender": "Aman",
//       "data": "We are using React and Node.js."
//     }
//   ]
// }

// Jyoti: We are developing a video conferencing application.

// Aman: We are using React and Node.js.

// Jyoti: We will complete authentication by Friday.

        const prompt = `You are summarizing the in-call chat log of a video meeting.
Given the chat messages below, produce:
1. A short 2-4 sentence summary of what was discussed.
2. A bulleted list of key points.
3. A bulleted list of action items with owners if mentioned (write "No action items" if none apply).

Chat log:
${transcript}
// actual meeting ki transcipt add ho rahi hai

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


export const askAssistant = async (req, res) => {
    try {
        const { question, history, transcript } = req.body;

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

            const meetingTranscript = Array.isArray(transcript)
    ? transcript
        .slice(-100)
        .map((m) => `${m.sender}: ${m.data}`)
        .join("\n")
    : "";

        const answer = await callGemini({
    systemInstruction: `
        You are a helpful AI assistant embedded in a live video meeting.

        You have access to the meeting transcript provided by the user.

        Use the transcript to answer questions about what was
        discussed during the meeting.

        If the transcript does not contain the requested information,
        clearly say that the information is not available.

        Answer clearly and concisely.
    `,
    contents: [
        ...priorTurns,
        {
            role: "user",
            parts: [{
                text: `
                    Meeting Transcript:
                    ${meetingTranscript || "No meeting transcript available."}

                    User Question:
                    ${question}
                `
            }]
        }
    ],
});

        return res.status(200).json({ answer: answer || "I couldn't come up with an answer." });
    } catch (e) {
        console.error(e);
        return res.status(e.status || 500).json({ message: e.message || "Something went wrong answering the question" });
    }
};