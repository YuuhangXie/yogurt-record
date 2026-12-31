import { t } from '../../shared/i18n'
import type { ProviderFailure } from '../../shared/modelProviders'

export function providerFailureMessage(error: ProviderFailure): string {
  if (error === 'api-key-required') return t('Re-enter and save your API key.')
  if (error === 'storage') return t('The API key could not be saved on this computer.')
  if (error === 'authentication') return t('The provider rejected the API key. Check the key and endpoint.')
  if (error === 'unreachable') return t('The provider could not be reached. Check the endpoint and try again.')
  if (error === 'test-sample') return t('The speech test audio is missing from this app build.')
  if (error === 'test-no-speech') return t('The API responded without speech for the test sample.')
  if (error === 'output-limit') return t('The model reached its output limit before completing the answer. Try again or choose another model.')
  if (error === 'empty-response') return t('The model returned no final answer. Try again or check your model settings.')
  if (error === 'unsupported') return t('The provider did not accept this model or request.')
  return t('Enter a valid endpoint, model ID and any required API key.')
}
