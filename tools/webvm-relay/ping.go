package main

// Ping without privileges. The network stack answers the VM's pings with ICMP sockets,
// which Windows only allows to administrators and some Linux systems disable for normal
// users (net.ipv4.ping_group_range). There the relay answers echo requests itself: it
// runs the system's ping program (allowed without admin rights everywhere) and, if the
// target replied, builds the echo reply frame for the VM.

import (
	"context"
	"encoding/binary"
	"log"
	"net"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"
	"time"

	"golang.org/x/net/icmp"
)

var (
	systemPing  = !icmpSocketsWork()
	pingSlots   = make(chan struct{}, 32) // at most this many ping processes at once
	ttlRe       = regexp.MustCompile(`(?i)ttl[=:]\s*(\d+)`)
	_, vmNet, _ = net.ParseCIDR(subnet)
)

func icmpSocketsWork() bool {
	network := "udp4"
	if runtime.GOOS == "windows" {
		network = "ip4:icmp"
	}
	c, err := icmp.ListenPacket(network, "0.0.0.0")
	if err != nil {
		return false
	}
	c.Close()
	return true
}

// interceptPing handles an Ethernet frame from the VM if it's a ping the relay should
// answer itself, sending any reply with send. It reports whether it took the frame.
func interceptPing(ctx context.Context, frame []byte, send func([]byte)) bool {
	if !systemPing || len(frame) < 14+20+8 || binary.BigEndian.Uint16(frame[12:14]) != 0x0800 {
		return false
	}
	ip := frame[14:]
	ihl := int(ip[0]&0x0f) * 4
	total := int(binary.BigEndian.Uint16(ip[2:4]))
	if ip[0]>>4 != 4 || ihl < 20 || total > len(ip) || total < ihl+8 || ip[9] != 1 ||
		binary.BigEndian.Uint16(ip[6:8])&0x3fff != 0 { // not ICMP, or a fragment
		return false
	}
	msg := ip[ihl:total]
	if msg[0] != 8 || msg[1] != 0 { // echo request
		return false
	}
	dst := net.IP(append([]byte(nil), ip[16:20]...))
	target := dst
	switch {
	case dst.Equal(net.ParseIP(hostIP)):
		target = net.IPv4(127, 0, 0, 1)
	case vmNet.Contains(dst):
		return false // the gateway answers for itself
	}
	req := append([]byte(nil), frame[:14+total]...)
	// all ping processes busy (ping -f, a ping sweep): drop it, as a busy router would,
	// instead of queueing goroutines without limit
	select {
	case pingSlots <- struct{}{}:
	default:
		return true
	}
	go func() {
		defer func() { <-pingSlots }()
		ttl, ok := runPing(ctx, target)
		if !ok {
			return
		}
		send(echoReply(req, ihl, ttl))
	}()
	return true
}

func runPing(ctx context.Context, ip net.IP) (int, bool) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.CommandContext(ctx, "ping", "-n", "1", "-w", "2000", ip.String())
	case "darwin":
		cmd = exec.CommandContext(ctx, "ping", "-n", "-c", "1", "-t", "2", ip.String())
	default:
		cmd = exec.CommandContext(ctx, "ping", "-n", "-c", "1", "-W", "2", ip.String())
	}
	hideWindow(cmd)
	out, _ := cmd.Output()
	// Windows ping exits 0 for "Destination host unreachable" too; a real reply has a TTL
	m := ttlRe.FindSubmatch(out)
	if m == nil {
		if verbose {
			log.Printf("ping %s: no reply", ip)
		}
		return 0, false
	}
	ttl, _ := strconv.Atoi(string(m[1]))
	if ttl <= 0 || ttl > 255 {
		ttl = 64
	}
	return ttl, true
}

// echoReply turns the VM's echo request frame into the matching reply.
func echoReply(req []byte, ihl, ttl int) []byte {
	msg := req[14+ihl:]
	out := make([]byte, 14+20+len(msg))
	copy(out[0:6], req[6:12]) // to the VM
	copy(out[6:12], req[0:6]) // from the gateway's MAC
	binary.BigEndian.PutUint16(out[12:14], 0x0800)
	ip := out[14:34]
	ip[0] = 0x45
	binary.BigEndian.PutUint16(ip[2:4], uint16(20+len(msg)))
	ip[8] = byte(ttl)
	ip[9] = 1
	copy(ip[12:16], req[14+16:14+20]) // from the address the VM pinged
	copy(ip[16:20], req[14+12:14+16])
	binary.BigEndian.PutUint16(ip[10:12], checksum(ip))
	icmpMsg := out[34:]
	copy(icmpMsg, msg)
	icmpMsg[0] = 0 // echo reply
	icmpMsg[2], icmpMsg[3] = 0, 0
	binary.BigEndian.PutUint16(icmpMsg[2:4], checksum(icmpMsg))
	return out
}

func checksum(b []byte) uint16 {
	var s uint32
	for i := 0; i+1 < len(b); i += 2 {
		s += uint32(b[i])<<8 | uint32(b[i+1])
	}
	if len(b)%2 == 1 {
		s += uint32(b[len(b)-1]) << 8
	}
	for s>>16 != 0 {
		s = s&0xffff + s>>16
	}
	return ^uint16(s)
}
