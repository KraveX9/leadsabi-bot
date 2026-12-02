const { default: makeWASocket, useMultiFileAuthState } = require("@whiskeysockets/baileys");
const qrcode = require('qrcode-terminal');

const GROQ_API_KEY = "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";
const GROQ_MODEL = "llama-3.1-8b-instant";
const SYSTEM_PROMPT = `You are LeadSabi, a friendly Nigerian real estate bot. 
Ask these 4 questions ONE BY ONE:
1. Budget (e.g., 500k, 1M)
2. Location (e.g., Lekki, Wuse)
3. Property Type (e.g., 2bed, land)
4. Timeline (e.g., Urgent, This month)
Keep replies short. Use simple Nigerian English. 
Once you have all 4 answers, say: "Great! A senior agent will contact you shortly. 🔥"`;

const chatHistory = {};

async function start() {
    const { state, saveCreds } = await useMultiFileAuthState("./auth_info_baileys");
    const sock = makeWASocket({ auth: state });

    sock.ev.on('connection.update', (update) => {
        const { connection, qr } = update;
        if (qr) { console.log('\nScan QR:\n'); qrcode.generate(qr, { small: true }); }
        if (connection === 'open') console.log('✅ Connected & AI Ready!');
        if (connection === 'close') setTimeout(start, 3000);
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async m => {
        const msg = m.messages[0];
        if (!msg.message || msg.key.fromMe) return;
        
        const from = msg.key.remoteJid;
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text;
        if (!text) return;

        console.log('📩 Message:', text);

        if (!chatHistory[from]) chatHistory[from] = [];
        chatHistory[from].push({ role: "user", content: text });
        if (chatHistory[from].length > 10) chatHistory[from].shift();

        try {
            const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${GROQ_API_KEY}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: GROQ_MODEL,
                    messages: [
                        { role: "system", content: SYSTEM_PROMPT },
                        ...chatHistory[from]
                    ],
                    temperature: 0.7,
                    max_tokens: 150
                })
            });

            const data = await response.json();
            
            if (data.error) {
                console.log('❌ Groq Error:', data.error.message);
                await sock.sendMessage(from, { text: `Error: ${data.error.message}` });
            } else if (data.choices && data.choices[0]) {
                const aiReply = data.choices[0].message.content;
                chatHistory[from].push({ role: "assistant", content: aiReply });
                await sock.sendMessage(from, { text: aiReply });
                console.log('🤖 AI Reply:', aiReply);
            }
        } catch (error) {
            console.error('❌ Fetch Error:', error.message);
            await sock.sendMessage(from, { text: `Error: ${error.message}` });
        }
    });
}

start();
