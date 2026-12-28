const fs = require('node:fs');

const VM_MARKERS = /vmware|virtualbox|innotek|qemu|kvm|xen|parallels|bochs|bhyve|virtual machine/i;
const DMI_FILES = [
  '/sys/class/dmi/id/product_name',
  '/sys/class/dmi/id/sys_vendor',
  '/sys/class/dmi/id/board_vendor',
];

function isLinuxVirtualMachine() {
  if (process.platform !== 'linux') return false;
  try {
    const text = DMI_FILES.map((file) => {
      try {
        return fs.readFileSync(file, 'utf8');
      } catch {
        return '';
      }
    }).join(' ');
    return VM_MARKERS.test(text);
  } catch {
    return false;
  }
}

/**
 * Configura Electron para máquinas virtuales Linux sin aceleración 3D.
 * Debe llamarse antes de app.whenReady(): si no, Electron lanza un error.
 */
function prepareLinuxVirtualMachine(app) {
  if (!isLinuxVirtualMachine()) return false;
  app.disableHardwareAcceleration();
  if (process.env.WAYLAND_DISPLAY && process.env.DISPLAY) {
    app.commandLine.appendSwitch('ozone-platform', 'x11');
  }
  return true;
}

module.exports = { isLinuxVirtualMachine, prepareLinuxVirtualMachine };
