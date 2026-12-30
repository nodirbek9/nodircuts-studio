import * as fs from "node:fs/promises";
import * as path from "node:path";
import { safeStorage } from "electron";
import { atomicWriteJson } from "@nodircuts/core";
import type { EngineError } from "@nodircuts/schema";
import type { SecretStatus } from "../shared/ipc.js";

interface StoredSecretsFile {
  schemaVersion: 1;
  entries: Record<string, string>;
}

/**
 * Async Electron 45 safeStorage secret store.
 * Never uses deprecated sync safeStorage APIs and never stores plaintext fallbacks.
 */
export class AsyncSecretStore {
  private readonly filePath: string;
  private entries: Record<string, string> = {};

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, "secrets.enc.json");
  }

  async init(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoredSecretsFile>;
      if (parsed && parsed.schemaVersion === 1 && parsed.entries && typeof parsed.entries === "object") {
        this.entries = { ...parsed.entries };
      }
    } catch {
      this.entries = {};
    }
  }

  async getStatus(): Promise<SecretStatus> {
    let available = false;
    let backend = "unknown";
    try {
      available = await safeStorage.isAsyncEncryptionAvailable();
      backend = safeStorage.getSelectedStorageBackend();
    } catch {
      available = false;
    }
    return {
      encryptionAvailable: available,
      backend,
      storedKeys: Object.keys(this.entries).sort(),
    };
  }

  async setSecret(
    key: string,
    value: string,
  ): Promise<{ ok: true; status: SecretStatus } | { ok: false; error: EngineError }> {
    const cleanKey = key.trim();
    if (!cleanKey) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Kalit nomi boʻsh boʻlmasligi kerak.",
          fixHint: "Masalan: asr_api_key nomini kiriting.",
        },
      };
    }

    let available = false;
    try {
      available = await safeStorage.isAsyncEncryptionAvailable();
    } catch {
      available = false;
    }
    if (!available) {
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Tizim kalit ombori (Keychain / safeStorage) mavjud emas — kalit ochiq matnda saqlanmadi.",
          fixHint: "macOS Keychain yoki Linux libsecret xizmati faol ekanligini tekshiring.",
        },
      };
    }

    const encrypted = await safeStorage.encryptStringAsync(value);
    this.entries[cleanKey] = encrypted.toString("base64");
    await atomicWriteJson(this.filePath, {
      schemaVersion: 1,
      entries: this.entries,
    } satisfies StoredSecretsFile);
    await fs.chmod(this.filePath, 0o600).catch(() => undefined);

    return { ok: true, status: await this.getStatus() };
  }

  async getSecret(key: string): Promise<string | null> {
    const encoded = this.entries[key];
    if (!encoded) return null;
    const available = await safeStorage.isAsyncEncryptionAvailable().catch(() => false);
    if (!available) return null;

    const decrypted = await safeStorage.decryptStringAsync(Buffer.from(encoded, "base64"));
    if (decrypted.shouldReEncrypt) {
      const refreshed = await safeStorage.encryptStringAsync(decrypted.result);
      this.entries[key] = refreshed.toString("base64");
      await atomicWriteJson(this.filePath, {
        schemaVersion: 1,
        entries: this.entries,
      } satisfies StoredSecretsFile);
    }
    return decrypted.result;
  }

  async deleteSecret(key: string): Promise<SecretStatus> {
    delete this.entries[key];
    await atomicWriteJson(this.filePath, {
      schemaVersion: 1,
      entries: this.entries,
    } satisfies StoredSecretsFile);
    return this.getStatus();
  }
}
