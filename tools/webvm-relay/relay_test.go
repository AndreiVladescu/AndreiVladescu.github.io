package main

import (
	"testing"

	"github.com/containers/gvisor-tap-vsock/pkg/types"
	"github.com/containers/gvisor-tap-vsock/pkg/virtualnetwork"
)

func TestLoopbackHost(t *testing.T) {
	for h, want := range map[string]bool{
		"127.0.0.1:8086": true, "localhost:8086": true, "LOCALHOST": true, "[::1]:8086": true, "127.1.2.3": true,
		"localhost.:8086": true, "evil.example:8086": false, "192.168.1.5:8086": false, "": false, "0.0.0.0:8086": false,
	} {
		if got := loopbackHost(h); got != want {
			t.Errorf("loopbackHost(%q) = %v, want %v", h, got, want)
		}
	}
}

// closeStack reaches into gvisor-tap-vsock; this fails if an upgrade moves the field.
func TestCloseStack(t *testing.T) {
	vn, err := virtualnetwork.New(&types.Configuration{MTU: 1500, Subnet: subnet, GatewayIP: gatewayIP,
		GatewayMacAddress: "5a:94:ef:e4:0c:dd", Protocol: types.QemuProtocol})
	if err != nil {
		t.Fatal(err)
	}
	defer vn.Close()
	if !closeStack(vn) {
		t.Fatal("closeStack found no stack to close")
	}
}
