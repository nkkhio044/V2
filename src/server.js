const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { startBot, stopBot, getBotStatus, getAllBots } = require('./botManager');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Sessions folder
const SESSIONS_DIR = path.join(__dirname, '../sessions');
if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR, { recursive: true });

// File upload setup
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const userId = req.body.userId || uuidv4();
        const userDir = path.join(SESSIONS_DIR, userId);
        if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
        req.userId = userId;
        cb(null, userDir);
    },
    filename: (req, file, cb) => {
        cb(null, 'creds.json');
    }
});

const upload = multer({
    storage,
    fileFilter: (req, file, cb) => {
        if (file.originalname === 'creds.json' || file.mimetype === 'application/json') {
            cb(null, true);
        } else {
            cb(new Error('Sirf creds.json file allowed hai!'));
        }
    }
});

// ============================================
// API ROUTES
// ============================================

// Bot create/start
app.post('/api/create-bot', upload.single('creds'), async (req, res) => {
    try {
        const userId = req.userId || uuidv4();
        const { ownerName, botName, description } = req.body;

        if (!req.file) {
            return res.status(400).json({ error: 'creds.json file upload karo!' });
        }

        if (!ownerName || !botName) {
            return res.status(400).json({ error: 'Owner name aur Bot name zaroori hai!' });
        }

        const sessionDir = path.join(SESSIONS_DIR, userId);

        const personality = {
            ownerName: ownerName.trim(),
            botName: botName.trim(),
            description: description || `Main ${ownerName} hoon, casual aur friendly tarike se baat karta hoon. Hinglish use karta hoon.`
        };

        // Save personality
        fs.writeFileSync(
            path.join(sessionDir, 'personality.json'),
            JSON.stringify(personality, null, 2)
        );

        // Bot start karo
        const result = await startBot(userId, sessionDir, personality);

        if (!result.success) {
            return res.status(500).json({ error: result.error });
        }

        res.json({
            success: true,
            userId,
            message: `${botName} bot start ho gaya!`,
            dashboardUrl: `/dashboard?userId=${userId}`
        });

    } catch (err) {
        console.error('Create bot error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Bot status
app.get('/api/bot-status/:userId', (req, res) => {
    const status = getBotStatus(req.params.userId);
    res.json(status);
});

// Bot stop
app.post('/api/stop-bot/:userId', async (req, res) => {
    const result = await stopBot(req.params.userId);
    res.json(result);
});

// Bot restart
app.post('/api/restart-bot/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;
        const sessionDir = path.join(SESSIONS_DIR, userId);
        const personalityPath = path.join(sessionDir, 'personality.json');

        if (!fs.existsSync(personalityPath)) {
            return res.status(404).json({ error: 'Bot nahi mila' });
        }

        await stopBot(userId);
        await new Promise(r => setTimeout(r, 2000));

        const personality = JSON.parse(fs.readFileSync(personalityPath, 'utf8'));
        const result = await startBot(userId, sessionDir, personality);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// All bots (admin)
app.get('/api/all-bots', (req, res) => {
    res.json(getAllBots());
});

// Dashboard page
app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/dashboard.html'));
});

// Server start hone pe saved bots reload karo
async function reloadSavedBots() {
    if (!fs.existsSync(SESSIONS_DIR)) return;
    const users = fs.readdirSync(SESSIONS_DIR);

    for (const userId of users) {
        const sessionDir = path.join(SESSIONS_DIR, userId);
        const credsPath = path.join(sessionDir, 'creds.json');
        const personalityPath = path.join(sessionDir, 'personality.json');

        if (fs.existsSync(credsPath) && fs.existsSync(personalityPath)) {
            try {
                const personality = JSON.parse(fs.readFileSync(personalityPath, 'utf8'));
                console.log(`[RELOAD] Starting ${personality.botName}...`);
                await startBot(userId, sessionDir, personality);
                await new Promise(r => setTimeout(r, 2000));
            } catch (err) {
                console.error(`[RELOAD] Error for ${userId}:`, err.message);
            }
        }
    }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
    console.log(`\n🚀 Dox Platform running on port ${PORT}`);
    console.log(`🌐 Open: http://localhost:${PORT}\n`);
    await reloadSavedBots();
});
