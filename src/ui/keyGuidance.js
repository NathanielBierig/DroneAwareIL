/**
 * Key guidance in the UI language. keySetupCore.mjs builds the same sentences
 * in English for the server and the AI tools; these are the ones people read.
 */
import { keySetupRequirementEnvVars } from '../keySetupCore.mjs';
import { t } from '../i18n/index.js';

/** "Needs X — add it in Provider Settings", or '' for an unknown or hidden key. */
export function keyRequirementText(id) {
  const envVars = id ? keySetupRequirementEnvVars(id) : null;
  return envVars
    ? t('Needs {envVars} — add it in Provider Settings', { envVars })
    : '';
}
