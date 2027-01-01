import { Injectable } from '@nestjs/common'
import { env } from '@willow/config'
import {
  decryptPhone,
  encryptPhone,
  lookupHash,
  type EncryptedPhone,
  type EncryptionKey,
  type LookupKey,
} from '../common/phone-crypto'

/**
 * The single place phone numbers are hashed, encrypted or decrypted (ADR-0005).
 *
 * Keeping this in one service is what makes requirement 3 checkable: exactly one module reads
 * the keys, so a review only has to look here to confirm they never reach a log, a response
 * body, or another table.
 */
@Injectable()
export class PhoneService {
  private get lookupKey(): LookupKey {
    const config = env()
    return { key: config.CONTACT_LOOKUP_KEY, version: config.CONTACT_LOOKUP_KEY_VERSION }
  }

  private get encryptionKey(): EncryptionKey {
    const config = env()
    return { key: config.PHONE_ENCRYPTION_KEY, version: config.PHONE_ENCRYPTION_KEY_VERSION }
  }

  /** Requirement 1 is enforced inside `lookupHash`: the input must already be E.164. */
  hash(phoneE164: string): { hash: string; version: number } {
    return lookupHash(phoneE164, this.lookupKey)
  }

  encrypt(phoneE164: string): EncryptedPhone {
    return encryptPhone(phoneE164, this.encryptionKey)
  }

  decrypt(record: EncryptedPhone): string {
    return decryptPhone(record, this.encryptionKey)
  }

  /** Shapes an encrypted number for a `user_phones` insert. */
  toUserPhoneFields(phoneE164: string): {
    phoneCiphertext: string
    phoneIv: string
    phoneAuthTag: string
    encryptionKeyVersion: number
    lookupHash: string
    lookupKeyVersion: number
  } {
    const encrypted = this.encrypt(phoneE164)
    const lookup = this.hash(phoneE164)

    return {
      phoneCiphertext: encrypted.ciphertext,
      phoneIv: encrypted.iv,
      phoneAuthTag: encrypted.authTag,
      encryptionKeyVersion: encrypted.keyVersion,
      lookupHash: lookup.hash,
      lookupKeyVersion: lookup.version,
    }
  }

  /** Reads a stored row back into a plaintext number. */
  fromUserPhoneFields(row: {
    phoneCiphertext: string
    phoneIv: string
    phoneAuthTag: string
    encryptionKeyVersion: number
  }): string {
    return this.decrypt({
      ciphertext: row.phoneCiphertext,
      iv: row.phoneIv,
      authTag: row.phoneAuthTag,
      keyVersion: row.encryptionKeyVersion,
    })
  }
}
