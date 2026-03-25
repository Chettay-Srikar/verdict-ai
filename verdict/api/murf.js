export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ message: 'Method Not Allowed' });
    }

    const API_KEY = process.env.VERDICT_MURF_KEY;
    if (!API_KEY) {
        return res.status(500).json({ message: "Murf AI API key (VERDICT_MURF_KEY) is missing on the server backend." });
    }

    try {
        const payload = req.body;

        const response = await fetch('https://api.murf.ai/v1/speech/generate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'api-key': API_KEY,
                'Accept': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();
        
        if (!response.ok) {
            return res.status(response.status).json({ message: data.message || "Failed to generate voice audio" });
        }
        
        res.status(200).json(data);
    } catch (err) {
        console.error("Murf Route Error:", err);
        res.status(500).json({ message: err.message });
    }
}
