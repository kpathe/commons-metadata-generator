# Commons AI Metadata Generator - Node + React

This is the Node.js and React version of the Wikimedia Commons AI details generator.

It lets a user upload an image, select output languages, and generate:

- Short captions
- Neutral descriptions
- Wikimedia Commons-style category suggestions
- Main visible subjects
- Uncertainty notes

The Gemini API key stays on the Node server and is never sent to the browser.

## Languages

The first version supports:

- English
- Hindi
- Bengali
- Tamil
- Spanish

Edit `LANGUAGES` in `src/App.jsx` and `SUPPORTED_LANGUAGES` in `server/index.js` together if you want to change this list.

## Local Setup

```powershell
cd node-react
npm install
$env:GEMINI_API_KEY="your-google-ai-studio-key"
npm run build
npm start
```

Open `http://localhost:3000`.

You can also create a local `.env` file:

```text
GEMINI_API_KEY=your-google-ai-studio-key
GEMINI_MODEL=gemini-2.5-flash
PORT=3000
```

Then run `npm start`. The `.env` file is ignored by git.

For development with Vite hot reload:

```powershell
cd node-react
npm install
$env:GEMINI_API_KEY="your-google-ai-studio-key"
npm run dev
```

Vite will serve the React app, and the Express server will handle `/api/analyze`.

## Toolforge Deployment Notes

Toolforge supports Node webservices with the `node20` image. Put this `node-react`
project on Toolforge, then run:

```bash
become your-tool-name
cd $HOME/www/js
npm install
npm run build
toolforge envvars create GEMINI_API_KEY "your-google-ai-studio-key"
toolforge envvars create GEMINI_MODEL "gemini-2.5-flash"
toolforge webservice node20 start
```

The server reads Toolforge's `PORT` environment variable automatically.

## Commons Review Reminder

AI output should be treated as a draft. Users should verify categories,
descriptions, location, people, species, and copyright-sensitive details before
uploading metadata to Wikimedia Commons.
