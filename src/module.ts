/**
 * Matterbridge Tuya Local Plugin
 *
 * This plugin provides local control of Tuya devices over Matter protocol.
 * It communicates directly with Tuya devices on your local network without
 * requiring cloud connectivity.
 */

import {
  MatterbridgeDynamicPlatform,
  MatterbridgeEndpoint,
  onOffLight,
  onOffOutlet,
  PlatformConfig,
  PlatformMatterbridge,
  dimmableLight,
  temperatureSensor,
} from 'matterbridge';

import { AnsiLogger, LogLevel } from 'matterbridge/logger';
import { TuyaDevice, TuyaDevicePool } from './tuya/device.ts';
import { TuyaDeviceConfig, TuyaProtocolVersion } from './tuya/protocol.ts';
import { discoverTuyaDevices } from './tuya/discovery.ts';
import { getDeviceMapping, guessCategoryFromDeviceId } from './tuya/deviceMapping.ts';

export interface TuyaPluginConfig extends PlatformConfig {
  whiteList?: string[];
  blackList?: string[];
  autoDiscover?: boolean;
  autoDiscoverTimeout?: number;
  debug?: boolean;
  unregisterOnShutdown?: boolean;
  devices?: Record<string, TuyaDeviceConfig>[];
}

/**
 * TemplatePlatform - Matterbridge plugin for local Tuya device control
 */
export class TemplatePlatform extends MatterbridgeDynamicPlatform {
  private devicePool: TuyaDevicePool;
  private tuyaDevices = new Map<string, { device: TuyaDevice; endpoint: MatterbridgeEndpoint }>();
  private config: TuyaPluginConfig;

  constructor(matterbridge: PlatformMatterbridge, log: AnsiLogger, config: PlatformConfig) {
    super(matterbridge, log, config);
    this.config = config as TuyaPluginConfig;
    this.devicePool = new TuyaDevicePool();

    // Handle device pool events
    this.devicePool.on('device-connected', (device: TuyaDevice) => {
      this.log.info(`Device connected: ${device.getInfo().id} (${device.getInfo().name})`);
    });

    this.devicePool.on('device-disconnected', (device: TuyaDevice) => {
      this.log.info(`Device disconnected: ${device.getInfo().id}`);
    });

    this.devicePool.on('device-status-updated', ({ device, status }: any) => {
      if (this.config.debug) {
        this.log.debug(`Status updated for ${device.getInfo().id}:`, status);
      }
      this.updateMatterEndpoint(device);
    });

    this.devicePool.on('device-error', ({ device, error }: any) => {
      this.log.error(`Device error for ${device.getInfo().id}:`, error);
    });
  }

  /**
   * Initialize the platform
   */
  override async onStart(reason?: string): Promise<void> {
    this.log.info(`onStart called with reason: ${reason ?? 'none'}`);

    await this.ready;

    // Load manually configured devices
    if (this.config.devices && Array.isArray(this.config.devices)) {
      for (const deviceConfig of this.config.devices) {
        await this.addDevice(deviceConfig as TuyaDeviceConfig);
      }
    }

    // Connect all devices
    await this.devicePool.connectAll();
  }

  /**
   * Handle configuration changes
   */
  override async onConfigure(): Promise<void> {
    this.log.info('onConfigure called');

    for (const device of this.devicePool.getAllDevices()) {
      const info = device.getInfo();
      this.log.info(`Configured device ${info.id} with name ${info.name}`);
    }
  }

  /**
   * Handle logger level changes
   */
  override async onChangeLoggerLevel(logLevel: LogLevel): Promise<void> {
    this.log.info(`onChangeLoggerLevel called with: ${logLevel}`);
  }

  /**
   * Handle platform shutdown
   */
  override async onShutdown(reason?: string): Promise<void> {
    this.log.info(`onShutdown called with reason: ${reason ?? 'none'}`);

    this.devicePool.disconnectAll();

    if (this.config.unregisterOnShutdown) {
      await this.unregisterAllDevices();
    }
  }

  /**
   * Add a Tuya device
   */
  private async addDevice(config: TuyaDeviceConfig): Promise<void> {
    try {
      const device = new TuyaDevice({
        ...config,
        category: guessCategoryFromDeviceId(config.id),
        name: config.name || `Tuya ${config.id}`,
      });

      this.devicePool.addDevice(device);

      await device.connect();
      await this.createMatterEndpoint(device);
    } catch (error) {
      this.log.error(`Failed to add device ${config.id}:`, error);
    }
  }

  /**
   * Create Matter endpoint for Tuya device
   */
  private async createMatterEndpoint(tuyaDevice: TuyaDevice): Promise<void> {
    try {
      const info = tuyaDevice.getInfo();
      const mapping = info.category ? getDeviceMapping(info.category) : undefined;

      if (!mapping) {
        this.log.warn(`No Matter mapping for category: ${info.category}`);
        return;
      }

      // Create endpoint based on mapping
      let endpoint: MatterbridgeEndpoint;

      switch (info.category) {
        case 'switch':
        case 'outlet':
          endpoint = new MatterbridgeEndpoint([mapping.matterDefinitions[0]], {
            id: info.id,
          })
            .createDefaultBridgedDeviceBasicInformationClusterServer(
              info.name || 'Tuya Device',
              `SN-${info.id.substring(0, 8)}`,
              0xfff1,
              'Matterbridge',
              mapping.description
            )
            .addRequiredClusterServers();

          // Add On/Off command handlers
          if (endpoint.hasClusterServer('OnOff')) {
            const cluster = endpoint.getClusterServer('OnOff');
            if (cluster) {
              cluster.addCommandHandler('on', () => {
                tuyaDevice.setDatapoint(1, true).catch((e) => this.log.error('Failed to turn on:', e));
              });
              cluster.addCommandHandler('off', () => {
                tuyaDevice.setDatapoint(1, false).catch((e) => this.log.error('Failed to turn off:', e));
              });
            }
          }

          break;

        case 'light':
          endpoint = new MatterbridgeEndpoint([mapping.matterDefinitions[0]], {
            id: info.id,
          })
            .createDefaultBridgedDeviceBasicInformationClusterServer(
              info.name || 'Tuya Light',
              `SN-${info.id.substring(0, 8)}`,
              0xfff1,
              'Matterbridge',
              mapping.description
            )
            .addRequiredClusterServers();

          // Handle light control
          if (endpoint.hasClusterServer('OnOff')) {
            const cluster = endpoint.getClusterServer('OnOff');
            if (cluster) {
              cluster.addCommandHandler('on', () => {
                tuyaDevice.setDatapoint(1, true).catch((e) => this.log.error('Failed to turn on:', e));
              });
              cluster.addCommandHandler('off', () => {
                tuyaDevice.setDatapoint(1, false).catch((e) => this.log.error('Failed to turn off:', e));
              });
            }
          }

          if (endpoint.hasClusterServer('LevelControl')) {
            const cluster = endpoint.getClusterServer('LevelControl');
            if (cluster) {
              cluster.addCommandHandler('moveToLevel', ({ level }: any) => {
                const brightness = Math.round((level / 254) * 255);
                tuyaDevice.setDatapoint(2, brightness).catch((e) => this.log.error('Failed to set level:', e));
              });
            }
          }

          break;

        case 'temperature':
          endpoint = new MatterbridgeEndpoint([mapping.matterDefinitions[0]], {
            id: info.id,
          })
            .createDefaultBridgedDeviceBasicInformationClusterServer(
              info.name || 'Tuya Sensor',
              `SN-${info.id.substring(0, 8)}`,
              0xfff1,
              'Matterbridge',
              mapping.description
            )
            .addRequiredClusterServers();

          break;

        default:
          endpoint = new MatterbridgeEndpoint([mapping.matterDefinitions[0]], {
            id: info.id,
          })
            .createDefaultBridgedDeviceBasicInformationClusterServer(
              info.name || 'Tuya Device',
              `SN-${info.id.substring(0, 8)}`,
              0xfff1,
              'Matterbridge',
              mapping.description
            )
            .addRequiredClusterServers();
      }

      await this.registerDevice(endpoint);
      this.tuyaDevices.set(info.id, { device: tuyaDevice, endpoint });

      this.log.info(
        `Registered Matter device: ${info.name} (${info.id}) - Type: ${mapping.description}`
      );
    } catch (error) {
      this.log.error('Failed to create Matter endpoint:', error);
    }
  }

  /**
   * Update Matter endpoint based on device status changes
   */
  private updateMatterEndpoint(tuyaDevice: TuyaDevice): void {
    const info = tuyaDevice.getInfo();
    const deviceEntry = this.tuyaDevices.get(info.id);

    if (!deviceEntry) {
      return;
    }

    const { endpoint } = deviceEntry;
    const status = tuyaDevice.getStatus();

    try {
      // Update OnOff cluster
      if (endpoint.hasClusterServer('OnOff')) {
        const power = status.dps[1];
        if (power !== undefined) {
          endpoint.updateAttribute('OnOff', 'onOff', Boolean(power));
        }
      }

      // Update LevelControl cluster
      if (endpoint.hasClusterServer('LevelControl')) {
        const brightness = status.dps[2];
        if (brightness !== undefined) {
          const level = Math.round((Number(brightness) / 255) * 254);
          endpoint.updateAttribute('LevelControl', 'currentLevel', level);
        }
      }

      // Update TemperatureMeasurement cluster
      if (endpoint.hasClusterServer('TemperatureMeasurement')) {
        const temp = status.dps[1];
        if (temp !== undefined) {
          endpoint.updateAttribute('TemperatureMeasurement', 'measuredValue', Number(temp));
        }
      }
    } catch (error) {
      this.log.error(`Failed to update endpoint for ${info.id}:`, error);
    }
  }
}

/**
 * Plugin initialization
 */
export default function initializePlugin(
  matterbridge: PlatformMatterbridge,
  log: AnsiLogger,
  config: PlatformConfig
) {
  return new TemplatePlatform(matterbridge, log, config);
}
