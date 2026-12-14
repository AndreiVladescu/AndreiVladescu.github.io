# webvm-relay

Gives the Debian VM on [andreivladescu.github.io](https://andreivladescu.github.io/) a real network, through the
computer the browser runs on. One self-contained program: no install, no admin rights, nothing to configure.

## Why it exists

A web page can't open raw sockets, so the VM (an x86 PC emulated by [v86](https://github.com/copy/v86) in
WebAssembly) is offline by default. v86 can send its emulated NE2000 card's Ethernet frames over a WebSocket;
this program is the other end of that WebSocket.

```
Debian (in v86) ──Ethernet frames──▶ WebSocket ──▶ webvm-relay ──▶ ordinary sockets on your computer
   eth0 192.168.127.2                  127.0.0.1        user-space TCP/IP stack (gVisor netstack): DHCP-less
                                                        gateway + DNS at .1, NAT to the host's network
```

The relay runs a user-space network stack (gvisor-tap-vsock) for each connected VM. When the VM opens a TCP
connection, the relay first dials the real target from your computer and only then completes the VM's handshake,
or answers with a reset if the target refused. So `nmap -sS` inside the VM gives real open/closed results instead
of "everything open". UDP and ping are forwarded too. Where ICMP sockets need admin rights (Windows, and Linux
systems that restrict `net.ipv4.ping_group_range`), the relay answers the VM's pings by running the system's
`ping` program, which needs none. `192.168.127.254` inside the VM is your computer's `localhost`.

## Use

1. Download the binary for your system from the [latest release](https://github.com/AndreiVladescu/AndreiVladescu.github.io/releases/latest).
2. Run it. It listens at `ws://127.0.0.1:8086/webvm` and opens the site already connected (`-no-browser` to
   skip). Or, in the VM window, press **Network…** → **Connect**. Starting it a second time just opens the site.
3. The VM restarts with `eth0` up: `ping 9.9.9.9`, `curl https://example.com`, `apt update && apt install w3m`,
   or scan your network with `nmap -Pn -sS 192.168.1.0/24`.

Only scan networks you own or are allowed to test.

| Flag | Default | |
| --- | --- | --- |
| `-listen` | `127.0.0.1:8086` | address to listen on; keep it on localhost |
| `-site` | `https://andreivladescu.github.io/` | page to open |
| `-origins` | `andreivladescu.github.io,localhost:*,127.0.0.1:*` | web origins allowed to connect |
| `-no-browser` | | don't open the browser |
| `-v` | | log every connection |

Security: it listens on localhost only and refuses WebSocket connections from web pages on other origins (browsers
always send the page's origin, and pages can't change it), so other sites you visit can't use it. The binaries aren't code-signed: Windows
SmartScreen and macOS Gatekeeper will warn the first time. Chrome may ask for permission to access devices on
your local network.

## Build

Go 1.26+:

```
go build -trimpath -ldflags="-s -w" -o webvm-relay .
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o webvm-relay.exe .
```
