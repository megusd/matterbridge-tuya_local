/**
 * Tuya device discovery via UDP broadcasts
 */

import { createSocket, Socket } from 'dgram';
import { createHash } from 'crypto';
import { EventEmitter } from 'events';

export interface TuyaDiscoveryDevice {
  id: string;
  ip: string;
  protocolVersion: string;
  token: string;
}

/**
 * TuyaDiscovery - Discovers Tuya devices on local network
 */
export class TuyaDiscovery extends EventEmitter {
  private socket: Socket | null = null;
  private discoveredDevices = new Map<string, TuyaDiscoveryDevice>();
  private scanTimeout: NodeJS.Timeout | null = null;
  private listening = false;

  /**
   * Start listening for device broadcasts
   */
  async startListening(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = createSocket('udp4');

      this.socket.on('message', (msg: Buffer, rinfo) => {
        this.handleBroadcast(msg, rinfo);
      });

      this.socket.on('error', (error) => {
        this.emit('error', error);
        reject(error);
      });

      this.socket.on('listening', () => {
        this.listening = true;
        resolve();
      });

      this.socket.bind(6666, '0.0.0.0');
    });
  }

  /**
   * Stop listening for broadcasts
   */
  stopListening(): void {
    if (this.scanTimeout) {
      clearTimeout(this.scanTimeout);
    }
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.listening = false;
  }

  /**
   * Scan for devices for a specified duration
   */
  async scan(durationMs = 10000): Promise<TuyaDiscoveryDevice[]> {
    this.discoveredDevices.clear();

    if (!this.listening) {
      await this.startListening();
    }

    return new Promise((resolve) => {
      this.scanTimeout = setTimeout(() => {
        const devices = Array.from(this.discoveredDevices.values());
        resolve(devices);
      }, durationMs);
    });
  }

  /**
   * Handle incoming UDP broadcast
   */
  private handleBroadcast(msg: Buffer, rinfo: any): void {
    try {
      const device = this.parseMessage(msg);
      if (device) {
        this.discoveredDevices.set(device.id, device);
        this.emit('device-found', device);
      }
    } catch (error) {
      // Silently ignore parsing errors
    }
  }

  /**
   * Parse Tuya broadcast message
   */
  private parseMessage(msg: Buffer): TuyaDiscoveryDevice | null {
    try {
      // Try to decrypt and parse the message
      const decrypted = this.decryptMessage(msg);
      const json = JSON.parse(decrypted.toString('utf-8'));

      return {
        id: json.devId || json.deviceId,
        ip: json.ip,
        protocolVersion: json.pv || '3.1',
        token: json.token || '',
      };
    } catch {
      return null;
    }
  }

  /**
   * Decrypt message using MD5 hash of known key
   * Tuya uses: yGAdlopoPVldABfn
   */
  private decryptMessage(msg: Buffer): Buffer {
    try {
      const key = createHash('md5').update('yGAdlopoPVldABfn').digest();

      // Extract the encrypted part (skip header)
      const encrypted = msg.slice(20);

      // Try basic XOR decryption first (protocol 3.1)
      const decrypted = Buffer.alloc(encrypted.length);
      for (let i = 0; i < encrypted.length; i++) {
        decrypted[i] = encrypted[i] ^ key[i % key.length];
      }

      return decrypted;
    } catch {
      return msg;
    }
  }

  /**
   * Get all discovered devices
   */
  getDiscoveredDevices(): TuyaDiscoveryDevice[] {
    return Array.from(this.discoveredDevices.values());
  }
}

/**
 * Simple device discovery helper
 */
export async function discoverTuyaDevices(durationMs = 10000): Promise<TuyaDiscoveryDevice[]> {
  const discovery = new TuyaDiscovery();
  try {
    return await discovery.scan(durationMs);
  } finally {
    discovery.stopListening();
  }
}
