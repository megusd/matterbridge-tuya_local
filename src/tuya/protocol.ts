/**
 * Tuya protocol implementation for local device communication.
 * Supports protocol versions 3.1 through 3.5
 */

import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'crypto';
import { EventEmitter } from 'events';

/**
 * Tuya protocol constants
 */
export enum TuyaProtocolVersion {
  V31 = '3.1',
  V32 = '3.2',
  V33 = '3.3',
  V34 = '3.4',
  V35 = '3.5',
}

/**
 * Tuya command types
 */
export enum TuyaCommand {
  HEARTBEAT = 0,
  SET_DP = 1,
  STAT = 2,
  QUERY = 4,
  RETURN = 5,
  GET_NONCE = 6,
  SESSION_KEY_NEG_START = 7,
  SESSION_KEY_NEG_RESP = 8,
  SESSION_KEY_NEG_FINISH = 9,
  CONTROL_NEW = 10,
  STATUS_NEW = 11,
  HEART_BEAT_NEW = 12,
}

export interface TuyaDeviceConfig {
  id: string;
  ip: string;
  localKey: string;
  protocolVersion: TuyaProtocolVersion;
  port?: number;
}

export interface TuyaDataPoint {
  dp: number;
  type: 'bool' | 'int' | 'str' | 'enum' | 'fault';
  value: boolean | number | string;
}

export interface TuyaStatus {
  dps: Record<number, boolean | number | string>;
}

/**
 * TuyaProtocol - Handles communication with Tuya devices
 */
export class TuyaProtocol extends EventEmitter {
  private config: TuyaDeviceConfig;
  private sessionKey: Buffer | null = null;
  private sessionId: string | null = null;
  private sequenceNumber = 0;
  private socket: any = null;
  private buffer = Buffer.alloc(0);
  private heartbeatInterval: NodeJS.Timeout | null = null;

  constructor(config: TuyaDeviceConfig) {
    super();
    this.config = config;
  }

  /**
   * Connect to Tuya device
   */
  async connect(): Promise<void> {
    // Import here to avoid circular dependencies
    const net = await import('net');

    return new Promise((resolve, reject) => {
      this.socket = net.createConnection(this.config.port || 6668, this.config.ip, () => {
        this.startHeartbeat();
        resolve();
      });

      this.socket.on('data', (data: Buffer) => this.handleData(data));
      this.socket.on('error', (error: Error) => this.emit('error', error));
      this.socket.on('close', () => this.emit('disconnected'));

      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });
  }

  /**
   * Disconnect from device
   */
  disconnect(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }

  /**
   * Send heartbeat to keep connection alive
   */
  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      this.sendHeartbeat();
    }, 8300); // 8.3 seconds
  }

  /**
   * Send heartbeat command
   */
  private sendHeartbeat(): void {
    try {
      this.sendCommand(TuyaCommand.HEARTBEAT, Buffer.alloc(0));
    } catch (error) {
      this.emit('error', error);
    }
  }

  /**
   * Set a datapoint value
   */
  async setDatapoint(datapoint: TuyaDataPoint): Promise<void> {
    const dps: Record<number, boolean | number | string> = {};
    dps[datapoint.dp] = datapoint.value;

    const payload = this.encodeDatapoints(dps);
    return this.sendCommandAsync(TuyaCommand.CONTROL_NEW, payload);
  }

  /**
   * Query device status
   */
  async getStatus(): Promise<TuyaStatus> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Status query timeout')), 5000);

      const handleStatus = (status: TuyaStatus) => {
        clearTimeout(timeout);
        this.removeListener('status', handleStatus);
        resolve(status);
      };

      this.on('status', handleStatus);
      try {
        this.sendCommand(TuyaCommand.QUERY, Buffer.alloc(0));
      } catch (error) {
        clearTimeout(timeout);
        reject(error);
      }
    });
  }

  /**
   * Encrypt payload using device key
   */
  private encryptPayload(data: Buffer): Buffer {
    const cipher = createCipheriv('aes-128-cbc', this.getKey(), Buffer.alloc(16, 0));
    return Buffer.concat([cipher.update(data), cipher.final()]);
  }

  /**
   * Decrypt payload using device key
   */
  private decryptPayload(data: Buffer): Buffer {
    try {
      const decipher = createDecipheriv('aes-128-cbc', this.getKey(), Buffer.alloc(16, 0));
      return Buffer.concat([decipher.update(data), decipher.final()]);
    } catch {
      return data;
    }
  }

  /**
   * Get encryption key based on protocol version
   */
  private getKey(): Buffer {
    if (this.sessionKey && ['3.4', '3.5'].includes(this.config.protocolVersion)) {
      return this.sessionKey;
    }
    return this.config.localKey.length === 16
      ? Buffer.from(this.config.localKey, 'utf-8')
      : Buffer.from(this.config.localKey, 'hex');
  }

  /**
   * Encode datapoints to payload
   */
  private encodeDatapoints(dps: Record<number, boolean | number | string>): Buffer {
    const dpsArray: Array<{ dp: number; type: string; value: string }> = [];

    for (const [dp, value] of Object.entries(dps)) {
      let type = 'bool';
      let encodedValue: string;

      if (typeof value === 'boolean') {
        type = 'bool';
        encodedValue = value ? '1' : '0';
      } else if (typeof value === 'number') {
        type = 'int';
        encodedValue = String(value);
      } else {
        type = 'str';
        encodedValue = value;
      }

      dpsArray.push({
        dp: parseInt(dp),
        type,
        value: encodedValue,
      });
    }

    return Buffer.from(JSON.stringify(dpsArray), 'utf-8');
  }

  /**
   * Decode datapoints from payload
   */
  private decodeDatapoints(payload: Buffer): Record<number, boolean | number | string> {
    try {
      const json = JSON.parse(payload.toString('utf-8'));
      const result: Record<number, boolean | number | string> = {};

      if (Array.isArray(json)) {
        for (const item of json) {
          let value: boolean | number | string;

          if (item.type === 'bool') {
            value = item.value === '1' || item.value === true;
          } else if (item.type === 'int') {
            value = parseInt(item.value, 10);
          } else {
            value = item.value;
          }

          result[item.dp] = value;
        }
      }

      return result;
    } catch {
      return {};
    }
  }

  /**
   * Send command to device
   */
  private sendCommand(command: TuyaCommand, payload: Buffer): void {
    if (!this.socket) {
      throw new Error('Not connected to device');
    }

    this.sequenceNumber++;
    let finalPayload = payload;

    // Encrypt payload for versions 3.3+
    if (['3.3', '3.4', '3.5'].includes(this.config.protocolVersion)) {
      finalPayload = this.encryptPayload(payload);
    }

    // Build message
    const message = Buffer.alloc(finalPayload.length + 24);
    let offset = 0;

    // Header
    message.writeUInt32BE(0x000055aa, offset);
    offset += 4;

    // Payload length (includes crc and padding)
    message.writeUInt32BE(finalPayload.length + 8, offset);
    offset += 4;

    // Command
    message.writeUInt8(command, offset);
    offset += 1;

    // Sequence number
    message.writeUInt16BE(this.sequenceNumber, offset);
    offset += 2;

    // Padding
    offset += 3;

    // Payload
    finalPayload.copy(message, offset);
    offset += finalPayload.length;

    // CRC
    const crc = this.calculateCrc(message.slice(0, offset));
    message.writeUInt32BE(crc, offset);
    offset += 4;

    // Footer
    message.writeUInt32BE(0x0000aa55, offset);

    this.socket.write(message);
  }

  /**
   * Send command and wait for response (async wrapper)
   */
  private sendCommandAsync(command: TuyaCommand, payload: Buffer): Promise<void> {
    return new Promise((resolve) => {
      this.sendCommand(command, payload);
      resolve();
    });
  }

  /**
   * Handle incoming data from device
   */
  private handleData(data: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, data]);

    while (this.buffer.length >= 24) {
      if (this.buffer.readUInt32BE(0) !== 0x000055aa) {
        this.buffer = this.buffer.slice(1);
        continue;
      }

      const length = this.buffer.readUInt32BE(4);
      const totalLength = length + 8;

      if (this.buffer.length < totalLength + 8) {
        break;
      }

      const message = this.buffer.slice(0, totalLength + 8);
      this.buffer = this.buffer.slice(totalLength + 8);

      this.processMessage(message);
    }
  }

  /**
   * Process received message
   */
  private processMessage(message: Buffer): void {
    try {
      const command = message.readUInt8(8);
      const length = message.readUInt32BE(4);
      let payload = message.slice(11, 11 + length - 8);

      // Decrypt payload for versions 3.3+
      if (['3.3', '3.4', '3.5'].includes(this.config.protocolVersion)) {
        payload = this.decryptPayload(payload);
      }

      if (command === TuyaCommand.STATUS_NEW || command === TuyaCommand.STAT) {
        const dps = this.decodeDatapoints(payload);
        this.emit('status', { dps });
      }
    } catch (error) {
      this.emit('error', error);
    }
  }

  /**
   * Calculate CRC32
   */
  private calculateCrc(data: Buffer): number {
    let crc = 0;
    for (let i = 0; i < data.length; i++) {
      crc ^= data[i] << 24;
      for (let j = 0; j < 8; j++) {
        crc = (crc << 1) ^ ((crc & 0x80000000) ? 0x04c11db7 : 0);
      }
    }
    return crc >>> 0;
  }
}
