# Youssef Nasr — Personal Portfolio

Personal bilingual (Arabic RTL / English LTR) portfolio website for **Youssef Nasr**, Full Stack Developer (web platforms, online stores, dashboards, and Telegram bots) and founder of [OPSYQCOD](https://opsyqcod.online).

Live site: [youssefnasr.vercel.app](https://youssefnasr.vercel.app)

## Features
- Bilingual Arabic (RTL) and English (LTR) switching with saved preference
- Project showcase with category filters, search, and dedicated project detail views
- Responsive layout across desktop and mobile
- Built-in AI assistant endpoint (`api/chat.js`) powered by Gemini with a rule-based fallback when `GEMINI_API_KEY` is not set
- WhatsApp-based contact flow and legal modals (Privacy Policy, Terms, About)

## Structure
- `index.html` — Main portfolio markup, styles, translations, and client-side interactions
- `projects-data.js` — Embedded desktop and mobile project preview screenshots
- `api/chat.js` — Vercel serverless function for the portfolio assistant
- `vercel.json` — Cache headers configuration
- `robots.txt` & `sitemap.xml` — Search engine indexing files

## Environment Variables
Copy `.env.example` and configure on Vercel (never commit real API keys):
- `GEMINI_API_KEY` — Optional; enables live AI responses on `/api/chat`
- `GEMINI_MODEL` — Optional model override
