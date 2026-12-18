/** Carrega o módulo criptográfico (e o OpenPGP.js) apenas quando necessário. */
export const loadCrypto = () => import('./identity');
