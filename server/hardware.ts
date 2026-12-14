import fs from 'node:fs';
import os from 'node:os';
import type {
  DeviceType,
  DiscoveryEvidence,
  HardwareDetails,
} from './types.ts';

function readTrimmedIfExists(filePath: string): string | undefined {
  try {
    if (!fs.existsSync(filePath)) return undefined;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/\0/g, '').trim();
    if (!raw || /^(to be filled|default string|not specified|unknown|none|n\/a)$/i.test(raw)) {
      return undefined;
    }
    return raw;
  } catch {
    return undefined;
  }
}

export function formatAppleModelCode(rawCode: string): {
  model: string;
  modelNumber: string;
  deviceType?: DeviceType;
} | null {
  const code = rawCode.trim();
  if (!code) return null;

  if (/^MacBookPro/i.test(code)) {
    return { model: `Apple MacBook Pro (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^MacBookAir/i.test(code)) {
    return { model: `Apple MacBook Air (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^MacBook/i.test(code)) {
    return { model: `Apple MacBook (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^Macmini/i.test(code)) {
    return { model: `Apple Mac mini (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^MacStudio/i.test(code)) {
    return { model: `Apple Mac Studio (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^MacPro/i.test(code)) {
    return { model: `Apple Mac Pro (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^iMac/i.test(code)) {
    return { model: `Apple iMac (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^Mac\d+,\d+/i.test(code)) {
    return { model: `Apple Mac (${code})`, modelNumber: code, deviceType: 'Computer' };
  }
  if (/^iPhone/i.test(code)) {
    return { model: `Apple iPhone (${code})`, modelNumber: code, deviceType: 'Phone' };
  }
  if (/^iPad/i.test(code)) {
    return { model: `Apple iPad (${code})`, modelNumber: code, deviceType: 'Tablet' };
  }
  if (/^AppleTV/i.test(code)) {
    return { model: `Apple TV (${code})`, modelNumber: code, deviceType: 'TV' };
  }
  if (/^AudioAccessory/i.test(code)) {
    return { model: `Apple HomePod (${code})`, modelNumber: code, deviceType: 'IoT' };
  }
  return null;
}

export function inspectLocalHardware(): {
  make?: string;
  hardware: HardwareDetails;
  os: string;
} {
  const cpus = os.cpus();
  const rawCpuModel = cpus[0]?.model?.replace(/\s+/g, ' ').trim();
  const cpuModel = rawCpuModel && !/^unknown$/i.test(rawCpuModel) ? rawCpuModel : undefined;
  const coreCount = cpus.length;
  const cpuLabel = cpuModel
    ? `${cpuModel}${coreCount > 1 ? ` (${coreCount} cores)` : ''}`
    : coreCount > 0
    ? `${coreCount} CPU ${coreCount === 1 ? 'core' : 'cores'}`
    : undefined;
  const memoryGb = Math.max(1, Math.round(os.totalmem() / (1024 ** 3)));
  const arch = os.arch();
  const osStr = `${os.type()} ${os.release()} (${arch})`;

  const dmiVendor = readTrimmedIfExists('/sys/class/dmi/id/sys_vendor');
  const dmiProduct = readTrimmedIfExists('/sys/class/dmi/id/product_name');
  const dmiVersion = readTrimmedIfExists('/sys/class/dmi/id/product_version');
  const dmiBoard = readTrimmedIfExists('/sys/class/dmi/id/board_name');
  const dtModel = readTrimmedIfExists('/proc/device-tree/model');

  const model = dtModel || dmiProduct || (os.platform() === 'darwin' ? 'Apple Mac' : undefined);
  const make =
    dmiVendor ||
    (dtModel?.toLowerCase().includes('raspberry pi')
      ? 'Raspberry Pi Ltd'
      : os.platform() === 'darwin'
      ? 'Apple, Inc.'
      : undefined);

  return {
    make,
    os: osStr,
    hardware: {
      make,
      model,
      modelNumber: dmiVersion,
      cpu: cpuLabel,
      memoryGb,
      architecture: arch,
      board: dmiBoard,
      firmware: `${os.type()} ${os.release()}`,
      detectedVia: [dmiProduct || dtModel ? 'Local DMI / OS' : 'Local Host OS'],
    },
  };
}

export interface HardwareSynthesisInput {
  ouiVendor: string;
  hostname?: string;
  evidence: DiscoveryEvidence[];
  bannerMake?: string;
  bannerModel?: string;
  bannerModelNumber?: string;
  bannerFirmware?: string;
  bannerOs?: string;
  nmapOs?: string;
  snmpDetails?: {
    make?: string;
    model?: string;
    modelNumber?: string;
    serialNumber?: string;
    firmware?: string;
  };
  cameraDetails?: {
    make?: string;
    model?: string;
    modelNumber?: string;
    serialNumber?: string;
    firmware?: string;
  };
  localHardware?: {
    make?: string;
    hardware: HardwareDetails;
    os: string;
  };
}

export function synthesizeHardwareDetails(input: HardwareSynthesisInput): {
  vendor: string;
  os?: string;
  hardware?: HardwareDetails;
  modelTypeHint?: DeviceType;
} {
  const { evidence } = input;
  const getEv = (source: DiscoveryEvidence['source'], key: string): string | undefined =>
    evidence.find(e => e.source === source && e.key === key)?.value;

  const upnpMake = getEv('SSDP', 'upnp_manufacturer');
  const upnpModel = getEv('SSDP', 'upnp_model');
  const upnpModelNum = getEv('SSDP', 'upnp_model_number');
  const upnpSerial = getEv('SSDP', 'upnp_serial');

  const mdnsModelRaw =
    getEv('mDNS', 'txt_model') ||
    getEv('mDNS', 'txt_am') ||
    getEv('mDNS', 'txt_md') ||
    getEv('mDNS', 'txt_ty') ||
    getEv('mDNS', 'txt_product') ||
    getEv('mDNS', 'txt_usb_mdl');
  const mdnsMakeRaw =
    getEv('mDNS', 'txt_make') ||
    getEv('mDNS', 'txt_usb_mfg') ||
    getEv('mDNS', 'txt_mfg');
  const mdnsSerial = getEv('mDNS', 'txt_serial');
  const mdnsOsRaw = getEv('mDNS', 'txt_osxvers') || getEv('mDNS', 'txt_os');

  let mdnsModel = mdnsModelRaw;
  let mdnsModelNum: string | undefined;
  let mdnsMake = mdnsMakeRaw;
  let modelTypeHint: DeviceType | undefined;

  if (mdnsModelRaw) {
    const apple = formatAppleModelCode(mdnsModelRaw);
    if (apple) {
      mdnsModel = apple.model;
      mdnsModelNum = apple.modelNumber;
      mdnsMake = mdnsMake || 'Apple, Inc.';
      modelTypeHint = apple.deviceType;
    }
  }

  // Fallback hostname hardware clues (e.g. "Johns-MacBook-Pro", "iPhone-15", "Galaxy-S24")
  let hostnameModel: string | undefined;
  let hostnameMake: string | undefined;
  const cleanHost = (input.hostname || '').replace(/\.local$/i, '').trim();
  if (cleanHost) {
    const lower = cleanHost.toLowerCase();
    if (lower.includes('macbook-pro') || lower.includes('macbookpro')) {
      hostnameModel = 'Apple MacBook Pro';
      hostnameMake = 'Apple, Inc.';
      modelTypeHint = 'Computer';
    } else if (lower.includes('macbook-air') || lower.includes('macbookair')) {
      hostnameModel = 'Apple MacBook Air';
      hostnameMake = 'Apple, Inc.';
      modelTypeHint = 'Computer';
    } else if (lower.includes('imac')) {
      hostnameModel = 'Apple iMac';
      hostnameMake = 'Apple, Inc.';
      modelTypeHint = 'Computer';
    } else if (lower.includes('mac-mini') || lower.includes('macmini')) {
      hostnameModel = 'Apple Mac mini';
      hostnameMake = 'Apple, Inc.';
      modelTypeHint = 'Computer';
    } else if (lower.includes('iphone')) {
      hostnameModel = 'Apple iPhone';
      hostnameMake = 'Apple, Inc.';
      modelTypeHint = 'Phone';
    } else if (lower.includes('ipad')) {
      hostnameModel = 'Apple iPad';
      hostnameMake = 'Apple, Inc.';
      modelTypeHint = 'Tablet';
    } else if (lower.includes('galaxy-s') || lower.includes('galaxy-z') || lower.includes('galaxy-tab')) {
      hostnameMake = 'Samsung Electronics';
      hostnameModel = cleanHost;
    } else if (lower.includes('pixel-')) {
      hostnameMake = 'Google, LLC';
      hostnameModel = cleanHost;
      modelTypeHint = 'Phone';
    } else if (lower.includes('raspberrypi') || lower === 'rpi') {
      hostnameMake = 'Raspberry Pi Trading Ltd';
      hostnameModel = 'Raspberry Pi';
      modelTypeHint = 'Server';
    }
  }

  const ouiIsGeneric =
    !input.ouiVendor ||
    input.ouiVendor === 'Unknown Vendor' ||
    input.ouiVendor === 'Private / Randomized MAC' ||
    input.ouiVendor === 'This Device';

  const make =
    input.localHardware?.make ||
    input.cameraDetails?.make ||
    upnpMake ||
    input.snmpDetails?.make ||
    mdnsMake ||
    input.bannerMake ||
    (!ouiIsGeneric ? input.ouiVendor : undefined) ||
    hostnameMake;

  const model =
    input.localHardware?.hardware.model ||
    input.cameraDetails?.model ||
    upnpModel ||
    input.snmpDetails?.model ||
    mdnsModel ||
    input.bannerModel ||
    hostnameModel;

  const modelNumber =
    input.localHardware?.hardware.modelNumber ||
    input.cameraDetails?.modelNumber ||
    upnpModelNum ||
    input.snmpDetails?.modelNumber ||
    mdnsModelNum ||
    input.bannerModelNumber;

  const serialNumber =
    input.cameraDetails?.serialNumber ||
    input.snmpDetails?.serialNumber ||
    upnpSerial ||
    mdnsSerial;

  const firmware =
    input.cameraDetails?.firmware ||
    input.localHardware?.hardware.firmware ||
    input.snmpDetails?.firmware ||
    input.bannerFirmware;

  const osText =
    input.localHardware?.os ||
    input.nmapOs ||
    input.bannerOs ||
    (mdnsOsRaw ? `macOS / Darwin (${mdnsOsRaw})` : undefined) ||
    firmware;

  const detectedVia = new Set<string>(input.localHardware?.hardware.detectedVia || []);
  if (!ouiIsGeneric) detectedVia.add('IEEE OUI');
  if (upnpMake || upnpModel || upnpSerial) detectedVia.add('UPnP XML');
  if (input.cameraDetails?.make || input.cameraDetails?.model) detectedVia.add('ONVIF / RTSP');
  if (input.snmpDetails?.make || input.snmpDetails?.model || input.snmpDetails?.serialNumber) {
    detectedVia.add('SNMP MIB');
  }
  if (mdnsMake || mdnsModel || mdnsSerial) detectedVia.add('mDNS TXT');
  if (input.bannerMake || input.bannerModel || input.bannerOs) detectedVia.add('HTTP / TLS / SSH Banner');
  if (input.nmapOs) detectedVia.add('Nmap OS');
  if (!model && hostnameModel) detectedVia.add('Hostname');

  const resolvedVendor =
    make && (ouiIsGeneric || input.ouiVendor === 'This Device')
      ? make
      : input.ouiVendor !== 'Unknown Vendor'
      ? input.ouiVendor
      : make || 'Unknown Vendor';

  const hasHardware = Boolean(
    make ||
      model ||
      modelNumber ||
      serialNumber ||
      firmware ||
      input.localHardware?.hardware.cpu ||
      input.localHardware?.hardware.memoryGb
  );

  return {
    vendor: resolvedVendor,
    os: osText,
    modelTypeHint,
    hardware: hasHardware
      ? {
          ...(input.localHardware?.hardware || {}),
          make,
          model,
          modelNumber,
          serialNumber,
          firmware,
          detectedVia: Array.from(detectedVia),
        }
      : undefined,
  };
}
