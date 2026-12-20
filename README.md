# Dialect Bridge

Speak in Urdu, Punjabi, Pashto or Sindhi. Get English, a translation, and Urdu speech.

- `public/`: the website
- `api/urdu-audio.js`: server function. Gemini translates English to Urdu, then a text-to-speech voice reads it. It also reads the English text.
- `api/dialect-audio.js`: server function. A Gemini voice reads Punjabi, Pashto or Sindhi.
- `api/punjabi-script.js`: server function. Gemini rewrites Punjabi from Gurmukhi into Shahmukhi (Urdu script).
- `lib/gemini.js`: the Gemini call that the functions share.
- `lib/shahmukhi.js`: letter rules that convert the Punjabi script when Gemini does not answer.
- The speech model runs separately in Google Colab (`app_only.ipynb`) and is connected through its Gradio link.

## Run on your computer
1. Install Node.js 22 or newer, then run `npm install`.
2. Copy `.env.example` to `.env` and add your Gemini key.
3. Run `npm run dev` and open http://localhost:3000.

## Deploy on Vercel
1. Import this repository in Vercel. Keep the default settings.
2. Add the environment variable `GEMINI_API_KEY`, then deploy. `.env` is never uploaded to GitHub.

## Connect the model
Start the Colab notebook, copy its `gradio.live` link, and paste it into **Settings > Model link**. The link changes each time Colab restarts.
