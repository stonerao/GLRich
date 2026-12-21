import { Injectable } from '@nestjs/common';
import { createHash, privateDecrypt, constants, generateKeyPairSync } from 'crypto';
import { randomUUID } from 'crypto';

export interface DecryptResult {
  plaintext: string;
  decrypted: boolean;
  padding: 'PKCS1' | 'OAEP' | 'NONE';
}

@Injectable()
export class ApiCompatAuthService {
  private readonly keySize = 2048;
  private readonly cipherByteLength = this.keySize / 8;
  private readonly publicKey: string;
  private readonly privateKey: string;
  private readonly keyId: string;
  private readonly bootId: string;

  constructor() {
    const keyPair = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem',
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem',
      },
    });

    this.publicKey = keyPair.publicKey;
    this.privateKey = keyPair.privateKey;
    this.keyId = createHash('sha256').update(this.publicKey).digest('hex').slice(0, 16);
    this.bootId = randomUUID();
  }

  getPublicKeyInfo() {
    return {
      publicKey: this.publicKey,
      keySize: this.keySize,
      algorithm: 'RSA',
      keyId: this.keyId,
    };
  }

  getKeyId() {
    return this.keyId;
  }

  getBootId() {
    return this.bootId;
  }

  decryptPassword(passwordOrCipher: string): string {
    return this.decryptPasswordWithMeta(passwordOrCipher).plaintext;
  }

  decryptPasswordWithMeta(passwordOrCipher: string): DecryptResult {
    if (!passwordOrCipher) {
      return {
        plaintext: passwordOrCipher,
        decrypted: false,
        padding: 'NONE',
      };
    }

    const decoded = this.tryBase64Decode(passwordOrCipher);
    if (!decoded) {
      return {
        plaintext: passwordOrCipher,
        decrypted: false,
        padding: 'NONE',
      };
    }

    if (decoded.length !== this.cipherByteLength) {
      return {
        plaintext: passwordOrCipher,
        decrypted: false,
        padding: 'NONE',
      };
    }

    const paddings: Array<{ value: number; label: 'PKCS1' | 'OAEP' }> = [
      { value: constants.RSA_PKCS1_OAEP_PADDING, label: 'OAEP' },
      { value: constants.RSA_PKCS1_PADDING, label: 'PKCS1' },
    ];

    for (const padding of paddings) {
      const plaintext = this.tryDecrypt(decoded, padding.value);
      if (plaintext !== null) {
        return {
          plaintext,
          decrypted: true,
          padding: padding.label,
        };
      }
    }

    const pkcs1Plaintext = this.tryDecryptPkcs1ByNoPadding(decoded);
    if (pkcs1Plaintext !== null) {
      return {
        plaintext: pkcs1Plaintext,
        decrypted: true,
        padding: 'PKCS1',
      };
    }

    return {
      plaintext: passwordOrCipher,
      decrypted: false,
      padding: 'NONE',
    };
  }

  private tryBase64Decode(cipherText: string): Buffer | null {
    try {
      const decoded = Buffer.from(cipherText, 'base64');
      if (!decoded.length) {
        return null;
      }
      return decoded;
    } catch {
      return null;
    }
  }

  private tryDecrypt(cipherBuffer: Buffer, padding: number): string | null {
    try {
      const decrypted = privateDecrypt(
        {
          key: this.privateKey,
          padding,
        },
        cipherBuffer,
      );
      return decrypted.toString('utf8');
    } catch {
      return null;
    }
  }

  private tryDecryptPkcs1ByNoPadding(cipherBuffer: Buffer): string | null {
    try {
      const decryptedBlock = privateDecrypt(
        {
          key: this.privateKey,
          padding: constants.RSA_NO_PADDING,
        },
        cipherBuffer,
      );

      if (decryptedBlock.length < 11) {
        return null;
      }

      if (decryptedBlock[0] !== 0x00 || decryptedBlock[1] !== 0x02) {
        return null;
      }

      let separatorIndex = 2;
      while (separatorIndex < decryptedBlock.length && decryptedBlock[separatorIndex] !== 0x00) {
        separatorIndex += 1;
      }

      if (separatorIndex < 10 || separatorIndex >= decryptedBlock.length - 1) {
        return null;
      }

      return decryptedBlock.subarray(separatorIndex + 1).toString('utf8');
    } catch {
      return null;
    }
  }
}
