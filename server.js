require('dotenv').config();
const {createApp}=require('./lib/app');
const port=Number(process.env.PORT)||3000;
// Local development only. Netlify deploys netlify/functions/api.js; no persistent server or timers.
createApp().listen(port,'0.0.0.0',()=>console.log(`PixelArchivo v2: http://localhost:${port} (Supabase + Gemini; tareas en Netlify)`));
