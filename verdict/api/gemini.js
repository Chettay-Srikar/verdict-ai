export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    const API_KEY = process.env.VERDICT_GEMINI_KEY;
    if (!API_KEY) {
        return res.status(500).json({ error: { message: "Gemini API key (VERDICT_GEMINI_KEY) is missing on the server backend." } });
    }

    try {
        const { systemInstruction, contents } = req.body;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${API_KEY}`;

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                systemInstruction,
                contents
            })
        });

        const data = await response.json();
        
        if (!response.ok) {
            return res.status(response.status).json({ error: data.error || { message: "Failed to generate AI response" } });
        }
        
        res.status(200).json(data);
    } catch (err) {
        console.error("Gemini Route Error:", err);
        res.status(500).json({ error: { message: err.message } });
    }
}
