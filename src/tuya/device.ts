/**
 * Tuya Device Manager - High-level interface for device control
 */

import { TuyaProtocol, TuyaCommand, TuyaDeviceConfig, TuyaDataPoint, TuyaStatus, TuyaProtocolVersion } from './protocol';
import { getDataPointSpecs, DataPointDefinition } from './deviceMapping';
import { EventEmitter } from 'events';

export interface TuyaDeviceOptions extends TuyaDeviceConfig {
  category?: string;
  name?: string;
  updateInterval?: number;
}

/**
 * TuyaDevice - Manages a single Tuya device
 */
export class TuyaDevice extends EventEmitter {
  private options: TuyaDeviceOptions;
  private protocol: TuyaProtocol;
  private status: TuyaStatus = { dps: {} };
  private updateInterval: NodeJS.Timeout | null = null;
  private connected = false;
  private dataPointSpecs: Record<number, DataPointDefinition> = {};

  constructor(options: TuyaDeviceOptions) {
    super();
    this.options = {
      updateInterval: 30000, // 30 seconds default
      ...options,
    };

    this.protocol = new TuyaProtocol({
      id: options.id,
      ip: options.ip,
      localKey: options.localKey,
      protocolVersion: options.protocolVersion,
      port: options.port,
    });

    // Load datapoint specs if category is provided
    if (options.category) {
      this.dataPointSpecs = getDataPointSpecs(options.category);
    }

    // Handle protocol events
    this.protocol.on('status', (status: TuyaStatus) => {
      this.status = status;
      this.emit('status-updated', status);
    });

    this.protocol.on('error', (error: Error) => {
      this.emit('error', error);
    });

    this.protocol.on('disconnected', () => {
      this.connected = false;
      this.emit('disconnected');
    });
  }

  /**
   * Connect to device
   */
  async connect(): Promise<void> {
    try {
      await this.protocol.connect();
      this.connected = true;
      this.emit('connected');

      // Start periodic updates
      if (this.options.updateInterval && this.options.updateInterval > 0) {
        this.startStatusPolling();
      }

      // Get initial status
      await this.updateStatus();
    } catch (error) {
      this.connected = false;
      throw error;
    }
  }

  /**
   * Disconnect from device
   */
  disconnect(): void {
    this.stopStatusPolling();
    this.protocol.disconnect();
    this.connected = false;
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Get current status
   */
  getStatus(): TuyaStatus {
    return this.status;
  }

  /**
   * Get specific datapoint value
   */
  getDatapoint(dp: number): boolean | number | string | undefined {
    return this.status.dps[dp];
  }

  /**
   * Update device status from device
   */
  async updateStatus(): Promise<TuyaStatus> {
    try {
      const status = await this.protocol.getStatus();
      this.status = status;
      this.emit('status-updated', status);
      return status;
    } catch (error) {
      this.emit('error', error);
      throw error;
    }
  }

  /**
   * Set a datapoint value
   */
  async setDatapoint(dp: number, value: boolean | number | string): Promise<void> {
    if (!this.connected) {
      throw new Error('Device not connected');
    }

    try {
      const spec = this.dataPointSpecs[dp];
      let finalValue: boolean | number | string = value;

      // Validate and convert value based on spec
      if (spec) {
        if (spec.type === 'bool') {
          finalValue = Boolean(value);
        } else if (spec.type === 'int') {
          finalValue = Number(value);
          if (spec.range) {
            finalValue = Math.max(spec.range[0], Math.min(spec.range[1], finalValue));
          }
        } else if (spec.type === 'enum') {
          if (spec.enum && !spec.enum.includes(String(value))) {
            throw new Error(`Invalid enum value: ${value}. Allowed: ${spec.enum.join(', ')}`);
          }
          finalValue = String(value);
        }
      }

      const datapoint: TuyaDataPoint = {
        dp,
        type: spec?.type || 'int',
        value: finalValue,
      };

      await this.protocol.setDatapoint(datapoint);

      // Update local status
      this.status.dps[dp] = finalValue;
      this.emit('datapoint-changed', { dp, value: finalValue });
    } catch (error) {
      this.emit('error', error);
      throw error;
    }
  }

  /**
   * Set multiple datapoints
   */
  async setDatapoints(updates: Record<number, boolean | number | string>): Promise<void> {
    const promises = Object.entries(updates).map(([dpStr, value]) =>
      this.setDatapoint(Number(dpStr), value)
    );
    await Promise.all(promises);
  }

  /**
   * Start periodic status polling
   */
  private startStatusPolling(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }

    this.updateInterval = setInterval(async () => {
      try {
        await this.updateStatus();
      } catch (error) {
        // Silently ignore polling errors
      }
    }, this.options.updateInterval);
  }

  /**
   * Stop periodic status polling
   */
  private stopStatusPolling(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
  }

  /**
   * Get device info
   */
  getInfo(): TuyaDeviceOptions {
    return { ...this.options };
  }

  /**
   * Get datapoint specifications
   */
  getDataPointSpecs(): Record<number, DataPointDefinition> {
    return this.dataPointSpecs;
  }
}

/**
 * Device pool to manage multiple devices
 */
export class TuyaDevicePool extends EventEmitter {
  private devices = new Map<string, TuyaDevice>();

  /**
   * Add device to pool
   */
  addDevice(device: TuyaDevice): void {
    this.devices.set(device.getInfo().id, device);

    device.on('connected', () => this.emit('device-connected', device));
    device.on('disconnected', () => this.emit('device-disconnected', device));
    device.on('status-updated', (status) => this.emit('device-status-updated', { device, status }));
    device.on('datapoint-changed', (change) => this.emit('device-datapoint-changed', { device, ...change }));
    device.on('error', (error) => this.emit('device-error', { device, error }));
  }

  /**
   * Get device by ID
   */
  getDevice(id: string): TuyaDevice | undefined {
    return this.devices.get(id);
  }

  /**
   * Get all devices
   */
  getAllDevices(): TuyaDevice[] {
    return Array.from(this.devices.values());
  }

  /**
   * Remove device from pool
   */
  removeDevice(id: string): boolean {
    const device = this.devices.get(id);
    if (device) {
      device.disconnect();
      this.devices.delete(id);
      return true;
    }
    return false;
  }

  /**
   * Connect all devices
   */
  async connectAll(): Promise<void> {
    const promises = Array.from(this.devices.values()).map((device) =>
      device.connect().catch((error) => {
        this.emit('device-error', { device, error });
      })
    );
    await Promise.all(promises);
  }

  /**
   * Disconnect all devices
   */
  disconnectAll(): void {
    for (const device of this.devices.values()) {
      device.disconnect();
    }
  }

  /**
   * Get devices by category
   */
  getDevicesByCategory(category: string): TuyaDevice[] {
    return Array.from(this.devices.values()).filter(
      (device) => device.getInfo().category === category
    );
  }
}
