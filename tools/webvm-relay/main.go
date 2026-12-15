// webvm-relay: gives the Debian VM on andreivladescu.github.io a network, through the
// computer it runs on. No install, no admin rights.
//
// The browser can't open raw sockets, so the VM's network card (an emulated NE2000) sends
// its Ethernet frames over a WebSocket to this program. Here they go into a user-space
// TCP/IP stack (gVisor's netstack, via gvisor-tap-vsock, the same thing Podman uses on
// Windows and macOS). It acts as the VM's router at 192.168.127.1: when the VM opens a TCP
// connection, the relay opens the same connection from this computer and only then
// completes the VM's handshake (or answers with a reset), so port scans report what the
// target really said. UDP, DNS and ping are forwarded the same way. It's NAT in user space.
//
// Safety: it listens on 127.0.0.1 only, and it refuses WebSocket connections from web pages
// on other origins (browsers always send the page's origin and pages can't change it), so
// other sites open in the browser can't use it.
package main

import (
	"reflect"
	"unsafe"

	"context"
	"encoding/binary"
	"errors"
	"flag"
	"fmt"
	"gvisor.dev/gvisor/pkg/tcpip/stack"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
	"github.com/containers/gvisor-tap-vsock/pkg/types"
	"github.com/containers/gvisor-tap-vsock/pkg/virtualnetwork"
	"github.com/sirupsen/logrus"
)

const (
	subnet    = "192.168.127.0/24"
	gatewayIP = "192.168.127.1"
	vmIP      = "192.168.127.2"
	hostIP    = "192.168.127.254" // reaches this computer's own 127.0.0.1
	wsPath    = "/webvm"
)

func main() {
	listen := flag.String("listen", "127.0.0.1:8086", "address to listen on (keep it on localhost)")
	site := flag.String("site", "https://andreivladescu.github.io/", "page to open")
	origins := flag.String("origins", "andreivladescu.github.io,localhost:*,127.0.0.1:*", "browser origins allowed to connect (host patterns)")
	noBrowser := flag.Bool("no-browser", false, "don't open the browser")
	flag.BoolVar(&verbose, "v", false, "log every forwarded connection")
	flag.Parse()

	if verbose {
		logrus.SetLevel(logrus.TraceLevel)
	} else {
		// the network stack reports a closed WebSocket as an error; it's just a VM going away
		logrus.SetLevel(logrus.FatalLevel)
	}

	host, _, err := net.SplitHostPort(*listen)
	if err != nil {
		log.Fatal(err)
	}
	if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
		fmt.Fprintln(os.Stderr, "warning: listening on a non-loopback address lets other machines use this relay")
		listensWide = true // then other machines' names are expected in Host
	}

	allowed := strings.Split(*origins, ",")

	var sessions atomic.Int32
	http.HandleFunc(wsPath, func(w http.ResponseWriter, r *http.Request) {
		// DNS rebinding: a page at evil.example can point that name at 127.0.0.1, and its
		// Origin then matches its Host. Only a loopback Host is this computer asking.
		if !loopbackHost(r.Host) && !listensWide {
			http.Error(w, "webvm-relay: wrong host", http.StatusForbidden)
			log.Printf("refused a connection for host %q", r.Host)
			return
		}
		c, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: allowed})
		if err != nil {
			log.Printf("refused a connection: %v", err)
			return
		}
		if r.URL.Query().Has("probe") { // the page checking that a relay is here, before booting
			c.Close(websocket.StatusNormalClosure, "")
			return
		}
		n := sessions.Add(1)
		defer sessions.Add(-1)
		log.Printf("VM connected (from %s); %d active", r.Header.Get("Origin"), n)
		err = serve(r.Context(), c)
		if err == nil || errors.Is(err, io.EOF) || websocket.CloseStatus(err) != -1 || errors.Is(err, context.Canceled) {
			log.Printf("VM disconnected (window closed or reloaded)")
		} else {
			log.Printf("VM disconnected: %v", err)
		}
	})
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			fmt.Fprintln(w, "webvm-relay")
			return
		}
		http.Error(w, "webvm-relay: wrong path", http.StatusNotFound)
	})

	relayURL := fmt.Sprintf("ws://%s%s", *listen, wsPath)
	open := strings.TrimRight(*site, "/") + "/#vm-relay=" + url.QueryEscape(relayURL)
	ln, err := net.Listen("tcp", *listen)
	if err != nil {
		// started twice? then the first one is still serving: just open the page
		if r, herr := (&http.Client{Timeout: 2 * time.Second}).Get("http://" + *listen + "/"); herr == nil {
			b, _ := io.ReadAll(io.LimitReader(r.Body, 64))
			r.Body.Close()
			if strings.TrimSpace(string(b)) == "webvm-relay" {
				fmt.Printf("\n  webvm-relay is already running at %s; opening the site.\n\n", relayURL)
				if !*noBrowser {
					openBrowser(open)
				}
				return
			}
		}
		log.Fatalf("can't listen on %s: %v (another program uses this port; try -listen 127.0.0.1:8087)", *listen, err)
	}

	fmt.Printf(`
  webvm-relay is running. Keep this window open; close it (or Ctrl+C) to stop.

  Relay URL:  %s
  Open:       %s

  The VM gets 192.168.127.2, router and DNS at %s, this computer's localhost at %s.
  Traffic leaves from this computer, so the VM sees the same networks it does.
%s
`, relayURL, open, gatewayIP, hostIP, pingNote())
	if !*noBrowser {
		openBrowser(open)
	}
	srv := &http.Server{ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(srv.Serve(ln))
}

// serve bridges one WebSocket (one Ethernet frame per binary message) to a fresh virtual
// network, which speaks QEMU's stream protocol (each frame prefixed with its length).
func serve(ctx context.Context, c *websocket.Conn) error {
	defer c.CloseNow()
	c.SetReadLimit(1 << 16)
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	vn, err := virtualnetwork.New(&types.Configuration{
		MTU:               1500,
		Subnet:            subnet,
		GatewayIP:         gatewayIP,
		DeviceIP:          vmIP,
		HostIP:            hostIP,
		GatewayMacAddress: "5a:94:ef:e4:0c:dd",
		NAT:               map[string]string{hostIP: "127.0.0.1"},
		GatewayVirtualIPs: []string{hostIP},
		DNS: []types.Zone{{
			Name: "relay.internal.",
			Records: []types.Record{
				{Name: "gateway", IP: net.ParseIP(gatewayIP)},
				{Name: "host", IP: net.ParseIP(hostIP)},
			},
		}},
		Protocol:          types.QemuProtocol,
		TCPMaxInFlight:    1024, // port scans open many connections at once
		TCPConnectTimeout: 4,
	})
	if err != nil {
		return err
	}
	defer vn.Close()
	defer closeStack(vn)

	inner, outer := net.Pipe()
	go func() {
		_ = vn.AcceptQemu(ctx, inner)
		cancel()
	}()
	// when either side goes away, unblock the other
	go func() {
		<-ctx.Done()
		inner.Close()
		outer.Close()
		c.CloseNow()
	}()

	// browser -> network
	go func() {
		defer cancel()
		hdr := make([]byte, 4)
		for {
			typ, frame, err := c.Read(ctx)
			if err != nil {
				return
			}
			if typ != websocket.MessageBinary || len(frame) < 14 {
				continue
			}
			if interceptPing(ctx, frame, func(b []byte) { _ = c.Write(ctx, websocket.MessageBinary, b) }) {
				continue
			}
			binary.BigEndian.PutUint32(hdr, uint32(len(frame)))
			if _, err := outer.Write(append(hdr, frame...)); err != nil {
				return
			}
		}
	}()

	// network -> browser
	hdr := make([]byte, 4)
	buf := make([]byte, 1<<16)
	for {
		if _, err := io.ReadFull(outer, hdr); err != nil {
			return err
		}
		n := binary.BigEndian.Uint32(hdr)
		if n > uint32(len(buf)) {
			return fmt.Errorf("frame too large: %d", n)
		}
		if _, err := io.ReadFull(outer, buf[:n]); err != nil {
			return err
		}
		if err := c.Write(ctx, websocket.MessageBinary, buf[:n]); err != nil {
			return err
		}
	}
}

func openBrowser(u string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", u)
	case "darwin":
		cmd = exec.Command("open", u)
	default:
		cmd = exec.Command("xdg-open", u)
	}
	_ = cmd.Start()
}

var verbose bool

func pingNote() string {
	if systemPing {
		return "  Ping goes through this computer's ping program (ICMP sockets need admin rights here).\n"
	}
	return ""
}

// listensWide is set when -listen isn't a loopback address.
var listensWide bool

// loopbackHost reports whether an HTTP Host header names this computer.
func loopbackHost(h string) bool {
	if host, _, err := net.SplitHostPort(h); err == nil {
		h = host
	}
	h = strings.TrimSuffix(strings.Trim(h, "[]"), ".")
	if strings.EqualFold(h, "localhost") {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && ip.IsLoopback()
}

// closeStack shuts down the virtual network's TCP/IP stack. VirtualNetwork.Close only stops
// its port forwarder, so without this every session would keep its stack, DNS and DHCP
// goroutines, and the VM's connections to the outside world, after the window closed.
// The stack is an unexported field (gvisor-tap-vsock v0.9.1); if a later version renames
// it, this does nothing and TestCloseStack fails.
func closeStack(vn *virtualnetwork.VirtualNetwork) bool {
	f := reflect.ValueOf(vn).Elem().FieldByName("stack")
	if !f.IsValid() || f.Type() != reflect.TypeOf((*stack.Stack)(nil)) || f.IsNil() {
		return false
	}
	s := (*stack.Stack)(unsafe.Pointer(f.Pointer()))
	s.Close()
	go s.Wait()
	return true
}
