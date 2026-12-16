const OUI_TABLE: Record<string, string> = {
  // Routers & Networking
  'E8:48:B8': 'TP-Link Technologies',
  '50:C7:BF': 'TP-Link Technologies',
  'C0:25:E9': 'TP-Link Technologies',
  'B0:BE:76': 'TP-Link Technologies',
  '14:EB:B6': 'TP-Link Technologies',
  '28:80:88': 'Netgear Inc.',
  'A0:04:60': 'Netgear Inc.',
  'C4:04:15': 'Netgear Inc.',
  '74:83:C2': 'Ubiquiti Inc.',
  'FC:EC:DA': 'Ubiquiti Inc.',
  '24:5A:4C': 'Ubiquiti Inc.',
  'E0:63:DA': 'Ubiquiti Inc.',
  '04:18:D6': 'Ubiquiti Inc.',
  'B4:FB:E4': 'Ubiquiti Inc.',
  '00:1A:70': 'Cisco-Linksys, LLC',
  '00:1E:13': 'Cisco Systems, Inc.',
  '00:24:97': 'Cisco Systems, Inc.',
  '04:D9:F5': 'ASUSTek Computer Inc.',
  'AC:9E:17': 'ASUSTek Computer Inc.',
  '38:D5:47': 'ASUSTek Computer Inc.',
  'B0:6E:BF': 'ASUSTek Computer Inc.',
  '2C:FD:A1': 'ASUSTek Computer Inc.',
  'D4:CA:6D': 'Routerboard.com (MikroTik)',
  '48:8F:5A': 'Routerboard.com (MikroTik)',
  'CC:2D:E0': 'Routerboard.com (MikroTik)',
  '28:16:AD': 'D-Link International',
  'C8:BE:19': 'D-Link International',

  // Apple
  '3C:06:30': 'Apple, Inc.',
  'F0:18:98': 'Apple, Inc.',
  'BC:D1:D3': 'Apple, Inc.',
  'A4:83:E7': 'Apple, Inc.',
  'AC:BC:32': 'Apple, Inc.',
  'F4:5C:89': 'Apple, Inc.',
  '14:7D:DA': 'Apple, Inc.',
  '38:F9:D3': 'Apple, Inc.',
  'DC:A9:04': 'Apple, Inc.',
  '88:66:5A': 'Apple, Inc.',
  '70:56:81': 'Apple, Inc.',

  // Computers & Chipsets
  '70:B5:E8': 'Dell Inc.',
  'F8:B1:56': 'Dell Inc.',
  '18:03:73': 'Dell Inc.',
  'D4:BE:D9': 'Dell Inc.',
  'AC:72:89': 'Lenovo',
  '54:EE:75': 'Lenovo',
  'C8:5B:76': 'Lenovo',
  '98:FA:9B': 'Lenovo',
  '00:1E:67': 'Intel Corporate',
  'A4:C3:F0': 'Intel Corporate',
  '8C:8D:28': 'Intel Corporate',
  '48:51:B7': 'Intel Corporate',
  '7C:7A:91': 'Intel Corporate',
  '00:50:56': 'VMware, Inc.',
  '00:0C:29': 'VMware, Inc.',
  '08:00:27': 'Oracle VirtualBox',
  '00:15:5D': 'Microsoft Corporation (Hyper-V)',
  '28:18:78': 'Microsoft Corporation',
  'C8:3F:26': 'Microsoft Corporation',
  '50:1A:C5': 'Microsoft Corporation',
  '7C:10:C9': 'ASUSTek Computer Inc.',
  '00:E0:4C': 'Realtek Semiconductor Corp.',
  '52:54:00': 'QEMU / KVM Virtual NIC',

  // Phones & Tablets
  '58:24:29': 'Google, LLC',
  '3C:5A:B4': 'Google, LLC',
  'F4:F5:D8': 'Google, LLC',
  'D8:6C:63': 'Google, LLC',
  '24:4B:FE': 'Samsung Electronics',
  '8C:77:12': 'Samsung Electronics',
  'BC:14:85': 'Samsung Electronics',
  '50:01:BB': 'Samsung Electronics',
  'AA:BB:CC': 'Samsung Electronics',
  '64:90:C1': 'Xiaomi Communications',
  '28:6C:07': 'Xiaomi Communications',
  '78:11:DC': 'Xiaomi Communications',
  'F8:A4:5F': 'Xiaomi Communications',
  '9C:2E:A1': 'Xiaomi Communications',

  // TVs, Media, Consoles
  'D4:4B:5E': 'Sony Corporation',
  'AC:9B:0A': 'Sony Interactive Entertainment',
  '00:D9:D1': 'Sony Interactive Entertainment',
  '00:1E:75': 'LG Electronics',
  'A8:23:FE': 'LG Electronics',
  'CC:2D:83': 'LG Electronics',
  'B8:3E:59': 'Roku, Inc.',
  'D8:31:34': 'Roku, Inc.',
  '48:A6:B8': 'Sonos, Inc.',
  '94:9F:3E': 'Sonos, Inc.',
  '5C:AA:FD': 'Sonos, Inc.',
  '78:28:CA': 'Sonos, Inc.',
  '98:B6:E9': 'Nintendo Co., Ltd.',
  '7C:BB:8A': 'Nintendo Co., Ltd.',

  // Printers
  'B4:99:BA': 'HP Inc.',
  '3C:D9:2B': 'HP Inc.',
  '94:57:A5': 'HP Inc.',
  '18:60:24': 'HP Inc.',
  '30:05:5C': 'Brother Industries, Ltd.',
  '00:80:77': 'Brother Industries, Ltd.',
  '00:26:AB': 'Seiko Epson Corporation',
  '64:EB:8C': 'Seiko Epson Corporation',
  '00:1E:8F': 'Canon Inc.',
  'F4:81:39': 'Canon Inc.',

  // Servers, NAS, SBCs
  '00:11:32': 'Synology Inc.',
  '90:09:D0': 'Synology Inc.',
  '24:5E:BE': 'QNAP Systems, Inc.',
  '00:08:9B': 'QNAP Systems, Inc.',
  'B8:27:EB': 'Raspberry Pi Trading Ltd',
  'DC:A6:32': 'Raspberry Pi Trading Ltd',
  'E4:5F:01': 'Raspberry Pi Trading Ltd',
  '2C:CF:67': 'Raspberry Pi Trading Ltd',

  // IoT & Cameras
  '00:17:88': 'Signify Netherlands B.V. (Philips Hue)',
  '44:61:32': 'Ecobee Inc.',
  'EC:71:DB': 'Reolink Innovation',
  '24:0A:C4': 'Espressif Inc.',
  '30:AE:A4': 'Espressif Inc.',
  '7C:9E:BD': 'Espressif Inc.',
  'A4:CF:12': 'Espressif Inc.',
  'B4:E6:2D': 'Espressif Inc.',
  '50:02:91': 'Espressif Inc.',
  '68:C6:3A': 'Espressif Inc.',
  '18:B4:30': 'Nest Labs Inc.',
  '64:16:66': 'Nest Labs Inc.',
  '44:65:0D': 'Amazon Technologies Inc.',
  '68:54:FD': 'Amazon Technologies Inc.',
  'F0:27:2D': 'Amazon Technologies Inc.',
  '2C:AA:8E': 'Wyze Labs Inc.',
  '7C:78:B2': 'Wyze Labs Inc.',
  '34:3E:A4': 'Ring LLC',
  'B4:A3:82': 'Hikvision Digital Technology',
  '00:48:53': 'Hikvision Digital Technology',
  '44:32:C8': 'Hikvision Digital Technology',
  '84:1E:F4': 'Hikvision Digital Technology',
  'BC:32:17': 'Hikvision Digital Technology',
  'CC:7A:4A': 'Hikvision Digital Technology',
  '68:51:7A': 'Hikvision Digital Technology',
  '90:A3:7E': 'Hikvision Digital Technology',
  'E0:4F:43': 'Hikvision Digital Technology',
  '00:1B:44': 'SanDisk Corporation',
  '00:1A:7D': 'Amlogic, Inc.',

  // Additional Modern Routers, Switches, APs & Enterprise Gear
  'F0:9F:C2': 'Ubiquiti Inc.',
  '18:E8:29': 'Ubiquiti Inc.',
  '78:8A:20': 'Ubiquiti Inc.',
  '68:D7:9A': 'Ubiquiti Inc.',
  'D0:21:F9': 'Ubiquiti Inc.',
  '98:DA:C4': 'TP-Link Technologies',
  '54:AF:97': 'TP-Link Technologies',
  'A8:42:A1': 'TP-Link Technologies',
  '3C:84:6A': 'TP-Link Technologies',
  '60:32:B1': 'TP-Link Technologies',
  'B8:69:F4': 'Routerboard.com (MikroTik)',
  '18:FD:74': 'Routerboard.com (MikroTik)',
  '74:4D:28': 'Routerboard.com (MikroTik)',
  '00:0C:42': 'Routerboard.com (MikroTik)',
  '00:1B:17': 'Palo Alto Networks',
  '00:09:0F': 'Fortinet, Inc.',
  '90:6C:AC': 'Fortinet, Inc.',
  '00:24:A8': 'Hewlett Packard Enterprise (Aruba)',
  '20:4C:03': 'Hewlett Packard Enterprise (Aruba)',
  '80:8D:B7': 'Hewlett Packard Enterprise (Aruba)',
  '9C:B6:54': 'Hewlett Packard Enterprise',
  '38:EA:A7': 'Hewlett Packard Enterprise',
  '00:23:69': 'Cisco-Linksys, LLC',
  '68:CA:E4': 'Cisco Systems, Inc.',
  'AC:A3:1E': 'Aruba, a Hewlett Packard Enterprise Co.',
  '00:17:C5': 'SonicWALL',
  'AC:8B:A9': 'SonicWALL',
  'E4:8D:8C': 'Routerboard.com (MikroTik)',
  'C8:D7:19': 'Cisco Systems, Inc.',

  // Additional Apple, PCs, Workstations, Chipsets
  'D0:81:7A': 'Apple, Inc.',
  'F8:FF:C2': 'Apple, Inc.',
  'AC:DE:48': 'Apple, Inc.',
  '00:1C:B3': 'Apple, Inc.',
  '80:E6:50': 'Apple, Inc.',
  '40:CB:C0': 'Apple, Inc.',
  '5C:F9:38': 'Apple, Inc.',
  'F0:D4:F6': 'Dell Inc.',
  'E4:B9:7A': 'Dell Inc.',
  'B0:7B:25': 'Dell Inc.',
  '50:9A:4C': 'Dell Inc.',
  '8C:EC:4B': 'Dell Inc.',
  '28:D2:44': 'Lenovo',
  'E8:6A:64': 'Lenovo',
  '60:45:CB': 'ASUSTek Computer Inc.',
  '04:42:1A': 'ASUSTek Computer Inc.',
  'D8:5E:D3': 'Giga-Byte Technology Co., Ltd.',
  'B4:2E:99': 'Giga-Byte Technology Co., Ltd.',
  '18:C0:4D': 'Giga-Byte Technology Co., Ltd.',
  '00:D8:61': 'Micro-Star Intl Co., Ltd. (MSI)',
  'D8:CB:8A': 'Micro-Star Intl Co., Ltd. (MSI)',
  '00:25:90': 'Super Micro Computer, Inc.',
  'AC:1F:6B': 'Super Micro Computer, Inc.',
  '3C:EC:EF': 'Super Micro Computer, Inc.',
  'D8:43:AE': 'Micro-Star Intl Co., Ltd. (MSI)',
  'B8:AE:ED': 'Intel Corporate',
  '3C:97:0E': 'Intel Corporate',
  'E4:54:E8': 'Dell Inc.',
  '1C:69:7A': 'Intel Corporate',
  '00:13:3B': 'Speed Dragon Multimedia (USB LAN)',
  '00:E0:4D': 'Realtek Semiconductor Corp.',
  '10:7B:44': 'ASUSTek Computer Inc.',

  // Cameras, TVs, Smart Home & Servers
  '28:57:BE': 'Hikvision Digital Technology',
  'C0:56:E3': 'Hikvision Digital Technology',
  '3C:EF:8C': 'Dahua Technology Co., Ltd.',
  'E0:50:8B': 'Dahua Technology Co., Ltd.',
  '00:40:8C': 'Axis Communications AB',
  'AC:CC:8E': 'Axis Communications AB',
  'B8:A4:4F': 'Axis Communications AB',
  '00:11:D9': 'TiVo Corporation',
  'E4:3E:D7': 'Samsung Electronics',
  'FC:A6:67': 'Amazon Technologies Inc.',
  '50:DC:E7': 'Amazon Technologies Inc.',
  '74:C2:46': 'Amazon Technologies Inc.',
  'D4:F5:47': 'Google, LLC',
  'E4:F0:42': 'Google, LLC',
  '2C:F0:5D': 'Micro-Star Intl Co., Ltd. (MSI)',
  '00:1E:06': 'WIBRAIN / ODROID',
  'D8:3A:DD': 'Raspberry Pi Trading Ltd',
};

/**
 * Checks IEEE 802 Locally Administered Address (LAA) bit (bit 1 of first octet).
 */
export function isRandomizedMac(mac: string): boolean {
  const clean = mac.trim().replaceAll('-', ':');
  const firstOctetHex = clean.split(':')[0];
  if (!firstOctetHex) return false;
  const byte = Number.parseInt(firstOctetHex, 16);
  if (Number.isNaN(byte)) return false;
  return (byte & 0x02) !== 0;
}

export function normalizeMac(mac: string): string {
  return mac.trim().toUpperCase().replaceAll('-', ':');
}

export function lookupVendor(mac: string): string {
  const normalized = normalizeMac(mac);
  if (!normalized || normalized === '00:00:00:00:00:00') {
    return 'Unknown Vendor';
  }
  const prefix = normalized.split(':').slice(0, 3).join(':');
  if (OUI_TABLE[prefix]) {
    return OUI_TABLE[prefix];
  }
  if (isRandomizedMac(normalized)) {
    return 'Private / Randomized MAC';
  }
  return 'Unknown Vendor';
}
