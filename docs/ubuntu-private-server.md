# Ubuntu Private Server Setup Guide (VirtualBox VM)

This guide connects your existing VirtualBox Ubuntu VM (`Cloud-Server`, 2 GB RAM, 2 vCPU) to the Hybrid Cloud Control Plane on Windows.

## 1. Networking Choice (Windows ↔ Ubuntu)

Never use a guessed `172.17.x.x` Docker bridge IP from Windows—that network is internal to Ubuntu. Use one of these two reliable approaches:

### Option A: VirtualBox NAT + Port Forwarding (Recommended, works on any Wi-Fi/campus network)
1. Keep VM Adapter 1 attached to **NAT** (default on `Cloud-Server`).
2. Forward host TCP ports to Ubuntu:
   - `3000 -> 3000` (Deployed Full-Stack Application URL: `http://127.0.0.1:3000`)
   - `5001 -> 5001` (Ubuntu `private-node` telemetry agent: `http://127.0.0.1:5001`)
   - `2222 -> 22` (SSH for Jenkins automated deployments)
   - Via UI: **Hypervisors & AWS** tab → click **Forward App 3000→3000** and **Forward 5001→5001** on `Cloud-Server`, OR
   - Via PowerShell:
     ```powershell
     & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" modifyvm "Cloud-Server" --natpf1 "hybrid-private-app,tcp,127.0.0.1,3000,,3000"
     & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" modifyvm "Cloud-Server" --natpf1 "hybrid-private-node,tcp,127.0.0.1,5001,,5001"
     & "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" modifyvm "Cloud-Server" --natpf1 "ubuntu-ssh,tcp,127.0.0.1,2222,,22"
     ```
     *(If the VM is already running, replace `modifyvm` with `controlvm "Cloud-Server" natpf1 ...`)*
3. Backend `.env`:
   - Native Windows backend: `PRIVATE_CLOUD_URL=http://127.0.0.1:5001` and `PRIVATE_APP_URL=http://127.0.0.1:3000`
   - Docker Compose backend: `PRIVATE_CLOUD_URL=http://host.docker.internal:5001` and `PRIVATE_APP_URL=http://host.docker.internal:3000`

### Option B: VirtualBox Bridged Adapter
1. Set Adapter 1 to **Bridged Adapter** and select your active Wi-Fi/Ethernet adapter.
2. Boot Ubuntu and check its LAN IP (`ip -4 addr`).
3. Set `PRIVATE_CLOUD_URL=http://<UBUNTU_LAN_IP>:5001`.

## 2. Deploy `private-node` Inside Ubuntu

Copy `private-node/` to the Ubuntu VM (or let Jenkins deploy it automatically via the `PRIVATE` pipeline), then run:

```bash
cd ~/hybrid-cloud/private-node
chmod +x setup-ubuntu.sh
ALLOWED_CIDR="10.0.2.0/24" ./setup-ubuntu.sh
```

Or manually with Docker Compose:

```bash
cd ~/hybrid-cloud/private-node
docker compose up -d --build
curl -fsS http://127.0.0.1:5001/health
curl -fsS http://127.0.0.1:5001/api/server-info
```

## 3. Verify Windows → Ubuntu Connectivity

From Windows PowerShell:
```powershell
Invoke-RestMethod http://127.0.0.1:5001/health
Invoke-RestMethod http://127.0.0.1:5001/api/server-info
```

Then open the React Dashboard → **Overview** → click **Verify connection** on Private Cloud.
