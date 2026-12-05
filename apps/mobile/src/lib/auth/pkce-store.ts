import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { bytesToBase64Url, toBase64Url } from '@/lib/auth/pkce'

// In the keychain, not in memory: on Android the redirect can relaunch the app,
// and the verifier has to outlive the process that made it.
const VERIFIER_KEY = 'lifedeck.pkce-verifier'

/** Keeps a fresh verifier on the device and returns the challenge to send. */
export async function startPkce(): Promise<string> {
  const verifier = bytesToBase64Url(Crypto.getRandomBytes(32))
  await SecureStore.setItemAsync(VERIFIER_KEY, verifier)
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: Crypto.CryptoEncoding.BASE64 },
  )
  return toBase64Url(digest)
}

/** The verifier of the sign-in in flight, removed as it is read. */
export async function takeVerifier(): Promise<string | null> {
  const verifier = await SecureStore.getItemAsync(VERIFIER_KEY)
  if (verifier) {
    await SecureStore.deleteItemAsync(VERIFIER_KEY)
  }
  return verifier
}
