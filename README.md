# Dox Bot Platform 🤖

Multi-user WhatsApp AI Bot Platform

## Setup

### Step 1 - Install
```bash
npm install
```

### Step 2 - Start
```bash
node src/server.js
```

### Step 3 - Open
```
http://localhost:3000
```

## How it works
1. User website pe aata hai
2. creds.json upload karta hai
3. Naam aur personality set karta hai
4. Bot automatically start ho jata hai
5. Dashboard pe status dekh sakta hai

## Files
- src/server.js — Main server + API
- src/botManager.js — Bot logic
- public/index.html — Website
- public/dashboard.html — Bot dashboard
- sessions/ — Har user ka session yahan save hoga

## Optional - Anthropic API Key
.env file banao:
```
ANTHROPIC_API_KEY=your_key_here
```
Bina key ke bhi free AI use hoga.
