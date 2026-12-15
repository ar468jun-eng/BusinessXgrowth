/**
 * Biometric Authentication Service (Web Authentication API / WebAuthn)
 * Supports Apple FaceID / TouchID, Android Fingerprint / Biometric Prompt, and Windows Hello
 * Provides frictionless 1-tap employee authentication with hardware-backed security.
 */

export interface EnrolledDeviceProfile {
  isEnrolled: boolean;
  workerId: string;
  workerName: string;
  emailOrMobile: string;
  businessCode: string;
  credentialId: string;
  deviceName: string;
  enrolledAt: string;
}

// Convert Base64URL string to ArrayBuffer
export function base64UrlToBuffer(base64url: string): ArrayBuffer {
  // Replace base64url chars with standard base64 chars
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  const padded = pad ? base64 + '='.repeat(4 - pad) : base64;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// Convert ArrayBuffer to Base64URL string
export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

export class BiometricAuthService {
  private static STORAGE_KEY = 'bw_biometric_device_enrolled';

  /**
   * Detects if the current environment supports Web Authentication API
   */
  public static isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.navigator !== 'undefined' &&
      typeof window.PublicKeyCredential !== 'undefined' &&
      typeof window.navigator.credentials !== 'undefined'
    );
  }

  /**
   * Checks if a user-verifying platform authenticator (FaceID, Fingerprint sensor) is physically available
   */
  public static async isPlatformAuthenticatorAvailable(): Promise<boolean> {
    if (!this.isSupported()) return false;
    try {
      if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
      return false;
    } catch (err) {
      console.warn('[BiometricAuthService] Error checking platform authenticator availability:', err);
      return false;
    }
  }

  /**
   * Human-friendly device & biometric sensor name detection
   */
  public static getDeviceSensorName(): string {
    if (typeof window === 'undefined') return 'Biometric Sensor';
    const ua = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) {
      return 'FaceID / TouchID';
    }
    if (/android/.test(ua)) {
      return 'Fingerprint / Face Unlock';
    }
    if (/macintosh|mac os x/.test(ua)) {
      return 'TouchID';
    }
    if (/windows/.test(ua)) {
      return 'Windows Hello';
    }
    return 'Fingerprint / Biometric';
  }

  /**
   * Retrieves enrolled biometric profile stored locally on this specific browser/device
   */
  public static getEnrolledDevice(): EnrolledDeviceProfile | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.isEnrolled && parsed.workerId) {
          return parsed;
        }
      }
    } catch {
      // ignore parsing error
    }
    return null;
  }

  /**
   * Enrolls FaceID / Fingerprint credential on this device for the authenticated employee
   */
  public static async registerBiometric(worker: {
    id: string;
    fullName: string;
    emailAddress?: string;
    mobileNumber?: string;
    businessCode: string;
  }): Promise<{ success: boolean; credentialId?: string; error?: string }> {
    if (!this.isSupported()) {
      return { success: false, error: 'Web Authentication API is not supported in this browser.' };
    }

    try {
      // 1. Fetch registration challenge from backend
      const challengeRes = await fetch('/api/biometrics/register-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workerId: worker.id }),
      });

      if (!challengeRes.ok) {
        throw new Error('Failed to obtain biometric registration challenge from server.');
      }

      const challengeData = await challengeRes.json();
      const challengeBuffer = base64UrlToBuffer(challengeData.challenge);
      const userIdBuffer = new TextEncoder().encode(worker.id);
      const emailOrMobile = (worker.emailAddress || worker.mobileNumber || worker.id).trim().toLowerCase();

      // 2. Call native Web Authentication API
      const credentialCreationOptions: CredentialCreationOptions = {
        publicKey: {
          challenge: challengeBuffer,
          rp: {
            name: 'Business & Wages',
            id: window.location.hostname === 'localhost' ? 'localhost' : window.location.hostname,
          },
          user: {
            id: userIdBuffer,
            name: emailOrMobile,
            displayName: worker.fullName || 'Employee',
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },  // ES256 (standard for mobile devices)
            { alg: -257, type: 'public-key' }, // RS256
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform', // Hardware device sensor (TouchID, FaceID, Fingerprint)
            userVerification: 'required',
            residentKey: 'preferred',
          },
          timeout: 60000,
          attestation: 'none',
        },
      };

      const credential = (await navigator.credentials.create(credentialCreationOptions)) as PublicKeyCredential;
      if (!credential) {
        throw new Error('Biometric registration was cancelled or no credential was returned.');
      }

      const credentialId = credential.id;
      const rawIdBase64 = bufferToBase64Url(credential.rawId);
      const response = credential.response as AuthenticatorAttestationResponse;
      const clientDataJSON = bufferToBase64Url(response.clientDataJSON);
      const attestationObject = response.attestationObject ? bufferToBase64Url(response.attestationObject) : undefined;
      const transports = (credential as any).response?.getTransports?.() || ['internal'];
      const deviceName = `${this.getDeviceSensorName()} (${navigator.platform || 'Device'})`;

      // 3. Register credential on backend server
      const regRes = await fetch('/api/biometrics/register-credential', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workerId: worker.id,
          businessCode: worker.businessCode,
          workerName: worker.fullName,
          emailOrMobile,
          credentialId,
          rawId: rawIdBase64,
          clientDataJSON,
          attestationObject,
          transports,
          deviceName,
          challenge: challengeData.challenge,
        }),
      });

      const regData = await regRes.json();
      if (!regRes.ok || !regData.success) {
        throw new Error(regData.error || 'Server failed to save biometric credential registration.');
      }

      // 4. Save local device enrollment cache
      const enrolledProfile: EnrolledDeviceProfile = {
        isEnrolled: true,
        workerId: worker.id,
        workerName: worker.fullName,
        emailOrMobile,
        businessCode: worker.businessCode,
        credentialId,
        deviceName,
        enrolledAt: new Date().toISOString(),
      };
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(enrolledProfile));

      return { success: true, credentialId };
    } catch (err: any) {
      console.error('[BiometricAuthService] Registration error:', err);
      // Clean error messaging for user cancellation
      if (err.name === 'NotAllowedError') {
        return { success: false, error: 'Biometric scan was cancelled or timed out.' };
      }
      return { success: false, error: err?.message || 'Biometric registration failed.' };
    }
  }

  /**
   * Authenticates employee using native FaceID / Fingerprint sensor
   */
  public static async authenticateWithBiometrics(preferredWorkerId?: string): Promise<{
    success: boolean;
    token?: string;
    worker?: any;
    businessCode?: string;
    error?: string;
  }> {
    if (!this.isSupported()) {
      return { success: false, error: 'Biometric authentication is not supported on this browser.' };
    }

    try {
      const localDevice = this.getEnrolledDevice();
      const targetWorkerId = preferredWorkerId || localDevice?.workerId;

      // 1. Request challenge from backend
      const challengeRes = await fetch('/api/biometrics/login-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workerId: targetWorkerId }),
      });

      if (!challengeRes.ok) {
        throw new Error('Failed to request biometric authentication challenge.');
      }

      const challengeData = await challengeRes.json();
      const challengeBuffer = base64UrlToBuffer(challengeData.challenge);

      // 2. Build allowCredentials if this device already has an enrolled credential ID
      const allowCredentials: PublicKeyCredentialDescriptor[] = [];
      if (localDevice?.credentialId) {
        allowCredentials.push({
          id: base64UrlToBuffer(localDevice.credentialId),
          type: 'public-key',
          transports: ['internal'],
        });
      }

      const credentialRequestOptions: CredentialRequestOptions = {
        publicKey: {
          challenge: challengeBuffer,
          rpId: window.location.hostname === 'localhost' ? 'localhost' : window.location.hostname,
          userVerification: 'required',
          timeout: 60000,
          allowCredentials: allowCredentials.length > 0 ? allowCredentials : undefined,
        },
      };

      // 3. Trigger OS native biometric scan modal
      const assertion = (await navigator.credentials.get(credentialRequestOptions)) as PublicKeyCredential;
      if (!assertion) {
        throw new Error('No biometric assertion received.');
      }

      const assertionResponse = assertion.response as AuthenticatorAssertionResponse;
      const clientDataJSON = bufferToBase64Url(assertionResponse.clientDataJSON);
      const authenticatorData = bufferToBase64Url(assertionResponse.authenticatorData);
      const signature = bufferToBase64Url(assertionResponse.signature);

      // 4. Submit assertion to server for validation
      const verifyRes = await fetch('/api/biometrics/verify-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          credentialId: assertion.id,
          challenge: challengeData.challenge,
          clientDataJSON,
          authenticatorData,
          signature,
        }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        throw new Error(verifyData.error || 'Biometric verification failed.');
      }

      return {
        success: true,
        token: verifyData.token,
        worker: verifyData.worker,
        businessCode: verifyData.businessCode,
      };
    } catch (err: any) {
      console.warn('[BiometricAuthService] Authentication error:', err);
      if (err.name === 'NotAllowedError') {
        return { success: false, error: 'Biometric prompt was cancelled.' };
      }
      return { success: false, error: err?.message || 'Biometric authentication failed.' };
    }
  }

  /**
   * Unenrolls / deletes biometric credential from this device
   */
  public static async removeBiometric(workerId?: string): Promise<boolean> {
    const localDevice = this.getEnrolledDevice();
    const credId = localDevice?.credentialId;

    if (credId) {
      try {
        await fetch(`/api/biometrics/worker-credentials/${encodeURIComponent(credId)}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ workerId: workerId || localDevice?.workerId }),
        });
      } catch (e) {
        console.warn('Error deleting biometric credential from server:', e);
      }
    }

    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.STORAGE_KEY);
    }
    return true;
  }
}
