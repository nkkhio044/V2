const { 
    default: makeWASocket, 
    useMultiFileAuthState, 
    fetchLatestBaileysVersion,
    Browsers,
    DisconnectReason
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');

// Active bots store karo
const activeBots = new Map();

// ============================================
// AI REPLY
// ============================================
async function getAIReply(history, userMessage, personality) {
    try {
        const systemPrompt = `Tu ${personality.botName} hai — ${personality.ownerName} ka WhatsApp AI assistant.

Personality:
${personality.description}

Rules:
- Hamesha is personality me baat kar
- "Main AI hoon" mat bol kabhi
- Casual aur friendly reh
- Short aur clear replies de
- Hindi/English mix kar (Hinglish)
- Emojis thoda use kar`;

        const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': process.env.ANTHROPIC_API_KEY || '',
                'anthropic-version': '2023-06-01'
            },
            body: JSON.stringify({
                model: 'claude-haiku-4-5-20251001',
                max_tokens: 300,
                system: systemPrompt,
                messages: history
            })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);
        return data.content[0].text;

    } catch (err) {
        console.error('AI Error:', err.message);
        return 'Bhai abhi thoda busy hoon, baad me baat karte hain 😅';
    }
}

// ============================================
// SINGLE BOT START
// ============================================
async function startBot(userId, sessionDir, personality) {
    try {
        if (activeBots.has(userId)) {
            console.log(`[BOT] ${userId} already running`);
            return { success: false, error: 'Bot already running' };
        }

        const credsPath = path.join(sessionDir, 'creds.json');
        if (!fs.existsSync(credsPath)) {
            return { success: false, error: 'creds.json nahi mila' };
        }

        const { version } = await fetchLatestBaileysVersion();
        const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

        const sock = makeWASocket({
            version,
            auth: state,
            logger: pino({ level: 'silent' }),
            printQRInTerminal: false,
            browser: Browsers.ubuntu('Chrome'),
        });

        // User history
        const userHistory = new Map();

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect } = update;

            if (connection === 'open') {
                console.log(`[BOT] ✅ ${personality.ownerName} ka bot connected!`);
                activeBots.set(userId, { sock, personality, status: 'online', connectedAt: new Date() });
            }

            if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                console.log(`[BOT] ❌ ${personality.ownerName} bot disconnected. Code: ${statusCode}`);
                activeBots.delete(userId);

                if (statusCode !== DisconnectReason.loggedOut) {
                    console.log(`[BOT] 🔄 Reconnecting ${personality.ownerName}...`);
                    setTimeout(() => startBot(userId, sessionDir, personality), 5000);
                }
            }
        });

        sock.ev.on('messages.upsert', async ({ messages, type }) => {
            if (type !== 'notify') return;

            for (const msg of messages) {
                if (msg.key.fromMe) continue;

                const body = msg.message?.conversation ||
                             msg.message?.extendedTextMessage?.text ||
                             msg.message?.imageMessage?.caption || '';

                if (!body) continue;

                const sender = msg.key.remoteJid;
                console.log(`[MSG] ${personality.ownerName} bot | ${sender}: ${body}`);

                // Commands
                if (body.startsWith('!')) {
                    const [cmd, ...args] = body.slice(1).trim().split(' ');

                    if (cmd === 'help') {
                        await sock.sendMessage(sender, {
                            text: `*🤖 ${personality.botName} Commands*\n\n!help - Ye list\n!ping - Bot check\n!clear - History clear\n!about - Bot info\n\n_Ya seedha message karo — main reply karunga!_`
                        }, { quoted: msg });
                        continue;
                    }

                    if (cmd === 'ping') {
                        await sock.sendMessage(sender, { text: '🏓 Online hoon bhai!' }, { quoted: msg });
                        continue;
                    }

                    if (cmd === 'clear') {
                        userHistory.delete(sender);
                        await sock.sendMessage(sender, { text: '✅ History clear!' }, { quoted: msg });
                        continue;
                    }

                    if (cmd === 'about') {
                        await sock.sendMessage(sender, {
                            text: `*🤖 ${personality.botName}*\n\nOwner: ${personality.ownerName}\nStatus: Online 24/7 ✅`
                        }, { quoted: msg });
                        continue;
                    }
                }

                // AI Reply
                if (!userHistory.has(sender)) userHistory.set(sender, []);
                const history = userHistory.get(sender);
                history.push({ role: 'user', content: body });
                if (history.length > 20) history.splice(0, history.length - 20);

                const reply = await getAIReply(history, body, personality);
                history.push({ role: 'assistant', content: reply });

                await sock.sendMessage(sender, { text: reply }, { quoted: msg });
            }
        });

        return { success: true };

    } catch (err) {
        console.error(`[BOT] Start error for ${userId}:`, err.message);
        return { success: false, error: err.message };
    }
}

// ============================================
// BOT STOP
// ============================================
async function stopBot(userId) {
    const bot = activeBots.get(userId);
    if (!bot) return { success: false, error: 'Bot nahi chal raha' };
    try {
        await bot.sock.logout();
    } catch (e) {}
    activeBots.delete(userId);
    return { success: true };
}

// ============================================
// BOT STATUS
// ============================================
function getBotStatus(userId) {
    const bot = activeBots.get(userId);
    if (!bot) return { online: false };
    return {
        online: true,
        personality: bot.personality,
        connectedAt: bot.connectedAt
    };
}

function getAllBots() {
    const bots = [];
    activeBots.forEach((bot, userId) => {
        bots.push({
            userId,
            ownerName: bot.personality.ownerName,
            botName: bot.personality.botName,
            status: bot.status,
            connectedAt: bot.connectedAt
        });
    });
    return bots;
}

module.exports = { startBot, stopBot, getBotStatus, getAllBots };
