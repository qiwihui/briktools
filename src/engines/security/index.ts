import type { EngineLoaderMap } from '../../types/tool';

export const securityEngines: EngineLoaderMap = {
  'password-secret': () => import('./PasswordSecretEngine'),
  'crypto-hash-auth': () => import('./CryptoHashAuthEngine'),
};
