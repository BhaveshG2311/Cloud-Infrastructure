# Networking and Least-Privilege Firewall Guide

## Least-Privilege Guardrails Enforced by the Backend
The Express firewall API (`/api/firewall/*`) validates every rule before saving or staging:
- Rejects invalid port numbers/ranges and malformed IPv4 CIDRs.
- **Blocks** `ALLOW 0.0.0.0/0` on administrative ports (`22`, `3389`, `5985`, `5986`).
- Flags `DENY` rules on critical ports (`22`, `3389`, `5000`, `5001`, `5173`, `8080`) as **potentially disruptive**.
- Requires a **Dry-Run preview** followed by explicit `confirm: true` (and `forceConfirmDisruptive: true` for disruptive rules) before staging/applying.

## Ubuntu Private VM (UFW)
```bash
# Allow private-node API only from VirtualBox NAT subnet or Windows LAN IP
sudo ufw allow from 10.0.2.0/24 to any port 5001 proto tcp
# Allow SSH only from NAT gateway / trusted admin IP
sudo ufw allow from 10.0.2.2/32 to any port 22 proto tcp
sudo ufw enable
sudo ufw status numbered
```

## AWS EC2 Security Group
- Restrict SSH (`22/tcp`) strictly to `<YOUR_PUBLIC_IP>/32`.
- Restrict backend health/API (`5000/tcp`) to your trusted IP/subnet or load balancer.
- Use `aws/configure-security-group.sh` (which also refuses `0.0.0.0/0` on ports 22/3389).
