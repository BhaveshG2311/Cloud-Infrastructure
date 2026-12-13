# Hypervisor & Multi-Hypervisor Architecture Guide

## Extensible Driver Registry (`backend/src/services/hypervisors/`)
All hypervisors implement a uniform driver contract (`checkAvailability`, `listVms`, and optional lifecycle/network actions):
- **`virtualbox.js` (Implemented & Tested)**: Uses `VBoxManage` (`C:\Program Files\Oracle\VirtualBox\VBoxManage.exe` or `VBoxManage` in `PATH`) to list VMs, read `showvminfo --machinereadable` (state, CPU, RAM, NICs, NAT port forwards), start VMs headless, send ACPI shutdown, and configure NAT port forwarding (`5001 -> 5001`).
- **`hyperv.js` (Probed)**: Uses PowerShell `Get-VM` to detect whether Hyper-V is enabled and accessible on Windows. Reports unavailable if Hyper-V is disabled or lacks Administrator permissions.
- **`vmware.js` (Probed)**: Checks for VMware `vmrun.exe` and lists running `.vmx` VMs if installed. Reports unavailable if VMware Workstation/Player is not installed.

## Multi-Hypervisor Profile
In the dashboard (**Hypervisors & AWS** tab), you can select:
- A **Primary Hypervisor** (`virtualbox`)
- **Multi-Hypervisor Mode** with secondary hypervisors (`hyperv`, `vmware`) passed to the Jenkins `HYPERVISOR` parameter.

Only hypervisors whose CLI/runtime is actually installed and accessible on the host are reported as available—missing hypervisors are never faked.
