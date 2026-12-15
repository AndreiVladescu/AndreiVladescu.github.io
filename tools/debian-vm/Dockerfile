# Debian 12 (i386) for the web desktop's Linux VM (v86, root on 9p).
# Basic tools are installed; pentest tools sit in a local apt repository so
# `apt install nmap` works offline inside the browser.
FROM i386/debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive

# Keep it small: no man pages, docs or translations
RUN printf '%s\n' 'path-exclude /usr/share/doc/*' 'path-include /usr/share/doc/*/copyright' \
      'path-exclude /usr/share/man/*' 'path-exclude /usr/share/info/*' 'path-exclude /usr/share/lintian/*' \
      'path-exclude /usr/share/locale/*' 'path-include /usr/share/locale/locale.alias' \
      > /etc/dpkg/dpkg.cfg.d/01-slim && \
    printf '%s\n' 'APT::Install-Recommends "false";' 'APT::Install-Suggests "false";' > /etc/apt/apt.conf.d/01-norecommends

# Kernel + initramfs that mounts the 9p root
RUN apt-get update && apt-get install -y linux-image-686 initramfs-tools busybox && \
    printf '%s\n' 9p 9pnet 9pnet_virtio virtio virtio_ring virtio_pci >> /etc/initramfs-tools/modules && \
    sed -i 's/^MODULES=.*/MODULES=list/' /etc/initramfs-tools/initramfs.conf && \
    printf '%s\n' '#!/bin/sh' 'case $1 in prereqs) exit 0;; esac' '. /scripts/functions' \
      'mkdir -p ${rootmnt}' \
      'mount -n -t 9p -o trans=virtio,version=9p2000.L,cache=loose,rw host9p ${rootmnt}' \
      > /etc/initramfs-tools/scripts/boot-9p && chmod +x /etc/initramfs-tools/scripts/boot-9p && \
    echo 'BOOT=boot-9p' >> /etc/initramfs-tools/initramfs.conf && \
    update-initramfs -u

# Basic tools
RUN apt-get install -y bash-completion less nano vim-tiny procps psmisc iproute2 iputils-ping \
      netcat-openbsd curl wget ca-certificates xxd bsdextrautils file binutils python3 \
      util-linux tree htop dnsutils whois openssl jq unzip xz-utils patch diffutils nmap openssh-client \
      traceroute mtr-tiny iperf3 iputils-arping telnet tcpdump strace socat lsof tmux minicom picocom

# Pentest tools: downloaded into a local repository, not installed
RUN mkdir -p /var/local/apt-repo && cd /var/local/apt-repo && \
    apt-get install -y --download-only -o Dir::Cache::archives=/var/local/apt-repo \
      ncat ltrace gdb binwalk \
      netcat-traditional git sl cowsay figlet && \
    rm -rf /var/local/apt-repo/partial /var/local/apt-repo/lock && \
    apt-get install -y apt-utils && apt-ftparchive packages . > Packages && \
    gzip -k9 Packages && apt-ftparchive release . > Release && \
    ls /var/local/apt-repo | wc -l && du -sh /var/local/apt-repo

# Offline apt: only the local repository
RUN rm -f /etc/apt/sources.list.d/debian.sources /etc/apt/sources.list && \
    echo 'deb [trusted=yes] file:/var/local/apt-repo ./' > /etc/apt/sources.list.d/local.list && \
    printf '%s\n' '# Debian mirrors (need network, which this browser VM does not have):' \
      '# deb http://deb.debian.org/debian bookworm main' > /etc/apt/sources.list && \
    apt-get update && apt-get clean && rm -rf /var/cache/apt/*.bin

# Trim the kernel modules to what a v86 guest can use (the initramfs already has 9p/virtio)
RUN cd /lib/modules/*/kernel && \
    find . -name '*.ko*' \
      ! -path './fs/9p/*' ! -path './net/9p/*' ! -path './drivers/virtio/*' \
      ! -path './drivers/net/ethernet/8390/*' ! -name 'dummy.ko*' ! -name 'veth.ko*' \
      ! -path './net/netfilter/*' ! -path './net/ipv4/netfilter/*' ! -path './net/ipv6/netfilter/*' ! -name 'x_tables.ko*' \
      ! -name 'nf_*' ! -name 'af_packet*' -delete && \
    find . -type d -empty -delete && depmod -a "$(ls /lib/modules)" && du -sh /lib/modules

COPY rootfs/ /
RUN chmod +x /usr/sbin/webvm-init /usr/local/bin/* /usr/local/share/lab/* && \
    echo workbench > /etc/hostname && \
    printf '127.0.0.1 localhost\n127.0.1.1 workbench\n10.13.37.1 workbench.lab\n10.13.37.20 target.lab\n' > /etc/hosts && \
    passwd -d root && chsh -s /bin/bash root && mkdir -p /root/desktop
# clean-up only: these may fail harmlessly (the steps above must not)
RUN rm -rf /var/lib/apt/lists/*_Packages* 2>/dev/null; apt-get update -qq; \
    rm -rf /usr/lib/udev/hwdb.d /usr/lib/udev/hwdb.bin /usr/share/doc/*/changelog* /var/log/*.log /var/cache/debconf/*-old /usr/share/python3/runtime.d 2>/dev/null; true
