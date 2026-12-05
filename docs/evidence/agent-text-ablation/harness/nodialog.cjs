// Loaded with NODE_OPTIONS=--require so a startup crash prints and exits instead of opening a dialog.
process.on('uncaughtException', (e) => { console.error('UNCAUGHT', (e && e.stack) || e); process.exit(1) })
process.on('unhandledRejection', (e) => { console.error('UNHANDLED', (e && e.stack) || e); process.exit(1) })
