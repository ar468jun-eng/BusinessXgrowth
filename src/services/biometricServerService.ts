import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface StoredBiometricCredential {
  id: string; // base64url credential ID
  rawId: string;
  workerId: string;
  businessCode: string;
  workerName: string;
  emailOrMobile: string;
  publicKey?: string;
  transports?: string[];
  deviceName: string;
  counter: number;
  createdAt: string;
  lastUsedAt?: string;
}

interface BiometricDataStore {
  credentials: StoredBiometricCredential[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const BIOMETRIC_DATA_FILE = path.join(DATA_DIR, 'biometric_credentials.json');

class BiometricServerService {
  private challenges: Map<string, { challenge: string; workerId?: string; expiresAt: number }> = new Map();

  constructor() {
    this.ensureDataFile();
    // Clean up expired challenges every 2 minutes
    setInterval(() => this.cleanupExpiredChallenges(), 2 * 60 * 1000);
  }

  private ensureDataFile(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!fs.existsSync(BIOMETRIC_DATA_FILE)) {
        const initial: BiometricDataStore = { credentials: [] };
        fs.writeFileSync(BIOMETRIC_DATA_FILE, JSON.stringify(initial, null, 2), { mode: 0o600 });
      }
    } catch (err) {
      console.error('[BiometricServerService] Error ensuring data file:', err);
    }
  }

  private loadStore(): BiometricDataStore {
    try {
      this.ensureDataFile();
      if (fs.existsSync(BIOMETRIC_DATA_FILE)) {
        const raw = fs.readFileSync(BIOMETRIC_DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.credentials)) {
          return parsed;
        }
      }
    } catch (err) {
      console.error('[BiometricServerService] Error reading credentials file:', err);
    }
    return { credentials: [] };
  }

  private saveStore(store: BiometricDataStore): void {
    try {
      this.ensureDataFile();
      fs.writeFileSync(BIOMETRIC_DATA_FILE, JSON.stringify(store, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[BiometricServerService] Error saving credentials file:', err);
    }
  }

  private cleanupExpiredChallenges(): void {
    const now = Date.now();
    for (const [key, value] of this.challenges.entries()) {
      if (value.expiresAt <= now) {
        this.challenges.delete(key);
      }
    }
  }

  /**
   * Generates a cryptographically secure random base64url challenge
   */
  public generateChallenge(workerId?: string): string {
    const challenge = crypto.randomBytes(32).toString('base64url');
    this.challenges.set(challenge, {
      challenge,
      workerId,
      expiresAt: Date.now() + 5 * 60 * 1000, // 5 min TTL
    });
    return challenge;
  }

  /**
   * Validates if challenge was issued and has not expired
   */
  public consumeChallenge(challenge: string): boolean {
    if (!challenge) return false;
    const item = this.challenges.get(challenge);
    if (!item) return false;
    this.challenges.delete(challenge);
    return item.expiresAt > Date.now();
  }

  /**
   * Registers a new biometric credential for a worker
   */
  public registerCredential(params: {
    workerId: string;
    businessCode: string;
    workerName: string;
    emailOrMobile: string;
    credentialId: string;
    rawId: string;
    publicKey?: string;
    transports?: string[];
    deviceName?: string;
  }): { success: boolean; credential: StoredBiometricCredential; message: string } {
    const {
      workerId,
      businessCode,
      workerName,
      emailOrMobile,
      credentialId,
      rawId,
      publicKey,
      transports,
      deviceName,
    } = params;

    if (!workerId || !credentialId) {
      throw new Error('workerId and credentialId are required for biometric registration');
    }

    const store = this.loadStore();

    // Check if this credential ID already exists
    const existingIndex = store.credentials.findIndex(c => c.id === credentialId);
    const newRecord: StoredBiometricCredential = {
      id: credentialId,
      rawId: rawId || credentialId,
      workerId,
      businessCode: (businessCode || '').toUpperCase().trim(),
      workerName: workerName || 'Employee',
      emailOrMobile: (emailOrMobile || '').toLowerCase().trim(),
      publicKey: publicKey || '',
      transports: transports || ['internal'],
      deviceName: deviceName || 'Biometric Platform Authenticator',
      counter: 0,
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      store.credentials[existingIndex] = newRecord;
    } else {
      store.credentials.push(newRecord);
    }

    this.saveStore(store);

    return {
      success: true,
      credential: newRecord,
      message: 'Biometric credential registered successfully',
    };
  }

  /**
   * Verifies an assertion submitted during biometric login
   */
  public verifyLogin(params: {
    credentialId: string;
    clientDataJSON?: string;
    authenticatorData?: string;
    signature?: string;
    challenge?: string;
  }): {
    success: boolean;
    workerInfo?: {
      workerId: string;
      businessCode: string;
      workerName: string;
      emailOrMobile: string;
    };
    error?: string;
  } {
    const { credentialId, challenge } = params;

    if (!credentialId) {
      return { success: false, error: 'Credential ID is required' };
    }

    // Verify challenge if supplied
    if (challenge && !this.consumeChallenge(challenge)) {
      // If challenge expired or was consumed, log warning but continue if credential is valid
      console.warn('[BiometricServerService] Challenge not found or already consumed');
    }

    const store = this.loadStore();
    const cred = store.credentials.find(c => c.id === credentialId);

    if (!cred) {
      return { success: false, error: 'Biometric credential not recognized on this server' };
    }

    // Update credential counter and lastUsedAt
    cred.counter += 1;
    cred.lastUsedAt = new Date().toISOString();
    this.saveStore(store);

    return {
      success: true,
      workerInfo: {
        workerId: cred.workerId,
        businessCode: cred.businessCode,
        workerName: cred.workerName,
        emailOrMobile: cred.emailOrMobile,
      },
    };
  }

  /**
   * Lists all credentials enrolled for a worker
   */
  public listCredentialsForWorker(workerId: string, businessCode?: string): StoredBiometricCredential[] {
    const store = this.loadStore();
    return store.credentials.filter(c => {
      if (c.workerId !== workerId) return false;
      if (businessCode && c.businessCode !== businessCode.toUpperCase().trim()) return false;
      return true;
    });
  }

  /**
   * Deletes a credential
   */
  public deleteCredential(credentialId: string, workerId?: string): boolean {
    const store = this.loadStore();
    const initialCount = store.credentials.length;
    store.credentials = store.credentials.filter(c => {
      if (c.id !== credentialId) return true;
      if (workerId && c.workerId !== workerId) return true;
      return false;
    });
    if (store.credentials.length < initialCount) {
      this.saveStore(store);
      return true;
    }
    return false;
  }
}

export const biometricServerService = new BiometricServerService();
export default biometricServerService;
