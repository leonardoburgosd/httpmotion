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
 * No se cambia la plataforma de ventanas en runtime: el proceso principal ya
 * eligió Wayland y solo los hijos verían X11, lo que deja la ventana transparente.
 */
function prepareLinuxVirtualMachine(app) {
  if (!isLinuxVirtualMachine()) return false;
  app.disableHardwareAcceleration();
  return true;
}

module.exports = { isLinuxVirtualMachine, prepareLinuxVirtualMachine };
