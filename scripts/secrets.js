// Run ONLY in a private local terminal. Never run at build or commit output.
const crypto=require('node:crypto');const {authenticator}=require('otplib');
const totp=authenticator.generateSecret();
console.log('SESSION_SECRET='+crypto.randomBytes(32).toString('hex'));
console.log('CRON_SECRET='+crypto.randomBytes(32).toString('hex'));
console.log('ADMIN_TOTP_SECRET='+totp);
console.log('\nAñade manualmente la clave ADMIN_TOTP_SECRET en tu autenticador (TOTP, 6 dígitos, 30 segundos).');
console.log('URI privada opcional: '+authenticator.keyuri(process.argv[2]||'propietario','PixelArchivo',totp));
