// Vercel entry point: every /api/* request is rewritten here (see vercel.json).
// The static front end in public/ is served by Vercel directly.
const { handler } = require('../server');

module.exports = handler;
